import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { savePageBlocks } from "../../functions/src/documents";
import { listWritingSessions } from "../../functions/src/sessions";
import { readDashboard, readStudio } from "../../functions/src/studio";
import { computeStreaks } from "../../packages/core/src/streaks";
import type { CanvasBlock, Document, Page } from "../../packages/types/src/document";

const projectId = "demo-manifest-feat013";
const author = "feat013-author";
const otherAuthor = "feat013-other-author";
const createdAt = "2026-01-01T00:00:00.000Z";
const idFor = (index: number) => "00000000-0000-4000-8000-" + String(index).padStart(12, "0");

let environment: RulesTestEnvironment;
let app: App;
let db: Firestore;

beforeAll(async () => {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  const endpoint = host && new URL("http://" + host);
  if (!endpoint || !["127.0.0.1", "localhost"].includes(endpoint.hostname) || !endpoint.port) {
    throw new Error("Writing and studio acceptance tests require a local Firestore emulator.");
  }
  environment = await initializeTestEnvironment({
    projectId,
    firestore: { host: endpoint.hostname, port: Number(endpoint.port) },
  });
  app = initializeApp({ projectId }, projectId);
  db = getFirestore(app);
});

afterEach(async () => {
  await environment?.clearFirestore();
});

afterAll(async () => {
  await Promise.all([environment?.cleanup(), app && deleteApp(app)]);
});

function documentAt(index: number, overrides: Partial<Document> = {}): Document {
  return {
    id: idFor(index),
    ownerId: author,
    title: "Document " + index,
    format: "portrait",
    typographyPreset: "journal",
    contentState: "private",
    wordCount: 0,
    pageCount: 1,
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
}

function blocks(text: string): CanvasBlock[] {
  return [{
    type: "text",
    id: "body",
    x: 10,
    y: 10,
    width: 80,
    alignment: "left",
    content: JSON.stringify({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    }),
  }];
}

async function seedEditablePage() {
  const document = documentAt(1);
  const page: Page = {
    id: idFor(101),
    documentId: document.id,
    position: 0,
    content: { blocks: [] },
    createdAt,
    updatedAt: createdAt,
  };
  const ref = db.collection("documents").doc(document.id);
  await db.batch().set(ref, document).set(ref.collection("pages").doc(page.id), page).commit();
  return { document, page };
}

it("[REQ-057.a] two saves on one local date accumulate one writing session", async () => {
  const { document, page } = await seedEditablePage();
  const firstSave = await savePageBlocks(
    db, author, document.id, page.id, blocks("pine trail"), page.updatedAt, undefined,
    { timeZone: "Asia/Dubai", now: new Date("2026-01-01T06:00:00Z") },
  );
  const secondSave = await savePageBlocks(
    db, author, document.id, page.id, blocks("pine trail and river"), firstSave.updatedAt, undefined,
    { timeZone: "Asia/Dubai", now: new Date("2026-01-01T14:00:00Z") },
  );
  await expect(listWritingSessions(db, author)).resolves.toEqual([{ date: "2026-01-01", wordCount: 4 }]);

  await savePageBlocks(
    db, author, document.id, page.id, blocks("pine trail and river"), secondSave.updatedAt, undefined,
    { timeZone: "Asia/Dubai", now: new Date("2026-01-01T14:05:00Z") },
  );
  await expect(listWritingSessions(db, author)).resolves.toEqual([{ date: "2026-01-01", wordCount: 4 }]);
});

it("[REQ-058.a] a three-day current streak preserves the longest streak across the gap", () => {
  const sessions = [
    { date: "2026-03-09", wordCount: 10 },
    { date: "2026-03-01", wordCount: 10 },
    { date: "2026-03-02", wordCount: 10 },
    { date: "2026-03-03", wordCount: 10 },
    { date: "2026-03-04", wordCount: 10 },
    { date: "2026-03-07", wordCount: 10 },
    { date: "2026-03-08", wordCount: 10 },
    { date: "2026-03-08", wordCount: 5 },
    { date: "2026-03-10", wordCount: 0 },
  ];
  expect(computeStreaks(sessions, "2026-03-10")).toEqual({ current: 3, longest: 4 });
});

it("[REQ-059.a] the studio groups each author document once with scheduled drafts in their own group", async () => {
  const fixtures = [
    documentAt(1),
    documentAt(2, { contentState: "draft" }),
    documentAt(3, { contentState: "draft", scheduledPublishAt: "2027-01-01T00:00:00.000Z" }),
    documentAt(4, { contentState: "public", publishedAt: createdAt }),
    documentAt(5, { ownerId: otherAuthor }),
    documentAt(6, { updatedAt: "2026-01-02T00:00:00.000Z" }),
    { ...documentAt(7), deleting: true },
  ];
  const batch = db.batch();
  for (const document of fixtures) batch.set(db.collection("documents").doc(document.id), document);
  await batch.commit();

  const groups = readStudio(db, author).then(result =>
    Object.fromEntries(Object.entries(result).map(([state, documents]) => [
      state, documents.map(({ id }) => id),
    ])));
  await expect(groups).resolves.toEqual({
    private: [idFor(6), idFor(1)],
    draft: [idFor(2)],
    scheduled: [idFor(3)],
    public: [idFor(4)],
  });
});

it("[REQ-060.a] dashboard totals sum the author's stored engagement counters", async () => {
  const fixtures = [
    { ...documentAt(1), highlightCount: 5, bookmarkCount: 2, commentCount: 3 },
    { ...documentAt(2, { contentState: "public", publishedAt: createdAt }), highlightCount: 7, bookmarkCount: 11, commentCount: 13 },
    documentAt(3),
    { ...documentAt(4, { ownerId: otherAuthor }), highlightCount: 100, bookmarkCount: 100, commentCount: 100 },
  ];
  const batch = db.batch();
  for (const document of fixtures) batch.set(db.collection("documents").doc(document.id), document);
  await batch.commit();

  const totals = readDashboard(db, author).then(result => result.totals);
  await expect(totals).resolves.toMatchObject({ highlights: 12, bookmarks: 13, comments: 16 });
});

it("[EC-1] a late UTC save counts on the writer's next local date", async () => {
  const { document, page } = await seedEditablePage();
  await savePageBlocks(
    db, author, document.id, page.id, blocks("midnight notes"), page.updatedAt, undefined,
    { timeZone: "Asia/Dubai", now: new Date("2026-01-01T20:15:00Z") },
  );
  await expect(listWritingSessions(db, author)).resolves.toEqual([{ date: "2026-01-02", wordCount: 2 }]);
});

it("[EC-2] an author with no documents gets zero dashboard totals", async () => {
  const document = documentAt(1, { ownerId: otherAuthor, bookmarkCount: 7 });
  await db.collection("documents").doc(document.id).set(document);
  await expect(readDashboard(db, author)).resolves.toMatchObject({
    documents: [],
    totals: { highlights: 0, bookmarks: 0, comments: 0 },
  });
});
