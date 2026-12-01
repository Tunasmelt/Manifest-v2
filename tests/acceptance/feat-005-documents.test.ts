import { readFile } from "node:fs/promises";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { listAuthorDocuments } from "@manifest/db/documents";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import {
  getFirestore,
  type DocumentReference,
  type Firestore as AdminFirestore,
} from "firebase-admin/firestore";
import type { Firestore } from "firebase/firestore";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import {
  changeDocumentFormat,
  createDocument,
  deleteDocument,
  deletePage,
  reorderPages,
  savePageBlocks,
} from "../../functions/src/documents";
import type { CanvasBlock, Document, Page } from "../../packages/types/src/document";

const projectId = "demo-manifest-feat005";
const ownerId = "feat005-author";
const otherId = "feat005-other-author";
const idFor = (index: number) => "00000000-0000-4000-8000-" + String(index).padStart(12, "0");
const time = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString();

let environment: RulesTestEnvironment;
let adminApp: App;
let adminDb: AdminFirestore;

beforeAll(async () => {
  const endpoint = new URL("http://" + (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080"));
  if (!["127.0.0.1", "localhost"].includes(endpoint.hostname) || !endpoint.port) {
    throw new Error("Document acceptance tests require a local Firestore emulator.");
  }
  vi.stubEnv("FIRESTORE_EMULATOR_HOST", endpoint.host);
  environment = await initializeTestEnvironment({
    projectId,
    firestore: {
      host: endpoint.hostname,
      port: Number(endpoint.port),
      rules: await readFile(new URL("../../firestore.rules", import.meta.url), "utf8"),
    },
  });
  adminApp = initializeApp({ projectId }, "feat005-admin");
  adminDb = getFirestore(adminApp);
});

afterEach(async () => {
  await environment?.clearFirestore();
});

afterAll(async () => {
  try {
    if (adminApp) await deleteApp(adminApp);
    await environment?.cleanup();
  } finally {
    vi.unstubAllEnvs();
  }
});

function documentAt(index: number, overrides: Partial<Document> = {}): Document {
  return {
    id: idFor(index),
    ownerId,
    title: "Document " + index,
    format: "portrait",
    typographyPreset: "magazine",
    contentState: "private",
    wordCount: 0,
    pageCount: 1,
    createdAt: time(0),
    updatedAt: time(0),
    ...overrides,
  };
}

function blocksWithWords(count: number): CanvasBlock[] {
  const text = Array.from({ length: count }, () => "word").join(" ");
  return [{
    type: "text",
    id: "body",
    x: 0,
    y: 0,
    width: 300,
    alignment: "left",
    content: JSON.stringify({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    }),
  }];
}

async function seedDocument(
  document: Document,
  pageBlocks: CanvasBlock[][] = Array.from({ length: document.pageCount }, () => []),
) {
  const ref = adminDb.doc("documents/" + document.id);
  const pages = pageBlocks.map((blocks, position): Page => ({
    id: idFor(position + 100),
    documentId: document.id,
    position,
    content: { blocks },
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  }));
  const batch = adminDb.batch();
  batch.set(ref, document);
  for (const page of pages) batch.set(ref.collection("pages").doc(page.id), page);
  await batch.commit();
  return { ref, pages };
}

async function readPages(document: DocumentReference) {
  const result = await document.collection("pages").orderBy("position").get();
  return result.docs.map((page) => ({ ...page.data(), id: page.id, position: page.get("position") }));
}

it("[REQ-019.a] a new private document has the selected format, preset and one empty page", async () => {
  const operation = createDocument(adminDb, ownerId, {
    title: "A new document",
    format: "landscape",
    typographyPreset: "journal",
  });

  await expect(operation).resolves.toMatchObject({
    document: {
      contentState: "private",
      ownerId,
      format: "landscape",
      typographyPreset: "journal",
      pageCount: 1,
    },
    page: { position: 0, content: { blocks: [] } },
  });
  const { document, page } = await operation;
  const ref = adminDb.doc("documents/" + document.id);
  expect((await ref.get()).data()).toMatchObject({
    ownerId,
    format: "landscape",
    typographyPreset: "journal",
    contentState: "private",
    pageCount: 1,
  });
  expect(await readPages(ref)).toMatchObject([{
    id: page.id,
    documentId: document.id,
    position: 0,
    content: { blocks: [] },
  }]);
});

it("[REQ-019.b] a document with a page retains its existing format", async () => {
  const document = documentAt(1);
  const { ref } = await seedDocument(document);
  const operation = changeDocumentFormat(adminDb, ownerId, document.id, "square");

  await expect(operation).rejects.toMatchObject({
    name: "DbError",
    kind: expect.stringMatching(/^(invalid|conflict)$/),
  });
  expect((await ref.get()).get("format")).toBe("portrait");
});

it("[REQ-020.a] saving blocks updates the document's combined word count and preset read time", async () => {
  const document = documentAt(1, { wordCount: 140, pageCount: 2 });
  const { ref, pages } = await seedDocument(document, [blocksWithWords(130), blocksWithWords(10)]);
  const replacement = blocksWithWords(240);
  const operation = savePageBlocks(adminDb, ownerId, document.id, pages[1]!.id, replacement);

  await expect(operation).resolves.toMatchObject({
    id: pages[1]!.id,
    content: { blocks: replacement },
  });
  const storedPages = await readPages(ref);
  expect(storedPages).toMatchObject([
    { id: pages[0]!.id, content: { blocks: blocksWithWords(130) } },
    { id: pages[1]!.id, content: { blocks: replacement } },
  ]);
  // 370 words at the magazine preset's 240 words per minute round to two minutes.
  expect((await ref.get()).data()).toMatchObject({ wordCount: 370, pageCount: 2, readTimeMinutes: 2 });
});

it("[REQ-021.a] reordering 40 pages preserves every page at a distinct position", async () => {
  const document = documentAt(1, { pageCount: 40 });
  const { ref, pages } = await seedDocument(document);
  const ids = pages.map((page) => page.id).reverse();

  await expect(reorderPages(adminDb, ownerId, document.id, ids)).resolves.toBeUndefined();
  expect((await readPages(ref)).map(({ id, position }) => ({ id, position }))).toEqual(
    ids.map((id, position) => ({ id, position })),
  );
});

it("[REQ-021.b] deleting the middle page closes the gap in positions", async () => {
  const document = documentAt(1, { pageCount: 4 });
  const { ref, pages } = await seedDocument(document);

  await expect(deletePage(adminDb, ownerId, document.id, pages[1]!.id)).resolves.toBeUndefined();
  expect((await readPages(ref)).map(({ id, position }) => ({ id, position }))).toEqual(
    [pages[0]!, pages[2]!, pages[3]!].map(({ id }, position) => ({ id, position })),
  );
  expect((await ref.get()).get("pageCount")).toBe(3);
});

it("[REQ-022.a] the author's list pages through only their documents in descending edit order", async () => {
  const olderEdit = documentAt(1, { createdAt: time(2), updatedAt: time(2) });
  const latestLowerId = documentAt(2, { updatedAt: time(3) });
  const latestHigherId = documentAt(3, { createdAt: time(1), updatedAt: time(3) });
  const otherAuthor = documentAt(4, { ownerId: otherId, contentState: "public", updatedAt: time(4) });
  const batch = adminDb.batch();
  for (const document of [olderEdit, latestLowerId, latestHigherId, otherAuthor]) {
    batch.set(adminDb.doc("documents/" + document.id), document);
  }
  await batch.commit();
  const client = environment.authenticatedContext(ownerId).firestore() as unknown as Firestore;

  const firstRequest = listAuthorDocuments(client, ownerId, { pageSize: 1 });
  await expect(firstRequest).resolves.toMatchObject({
    items: [{ id: latestHigherId.id }],
    nextCursor: { updatedAt: latestHigherId.updatedAt, id: latestHigherId.id },
  });
  const { nextCursor } = await firstRequest;
  const remainder = await listAuthorDocuments(client, ownerId, { pageSize: 2, cursor: nextCursor });
  expect(remainder.items.map(({ id }) => id)).toEqual([latestLowerId.id, olderEdit.id]);
  expect(remainder.nextCursor).toBeNull();
});

it("[EC-1] a malformed block fails validation without writing to the page or document", async () => {
  const document = documentAt(1, { wordCount: 5 });
  const { ref, pages } = await seedDocument(document, [blocksWithWords(5)]);
  const page = pages[0]!;
  const pageRef = ref.collection("pages").doc(page.id);
  const originalDocument = (await ref.get()).data();
  const originalPage = (await pageRef.get()).data();
  const invalidBlocks = [{ ...blocksWithWords(1)[0], width: "wide" }];

  await expect(savePageBlocks(adminDb, ownerId, document.id, page.id, invalidBlocks))
    .rejects.toMatchObject({ name: "DbError", kind: "invalid" });
  expect((await pageRef.get()).data()).toEqual(originalPage);
  expect((await ref.get()).data()).toEqual(originalDocument);
});

it("[EC-2] only the owner can recursively remove the document and its child records", async () => {
  const document = documentAt(1);
  const { ref, pages } = await seedDocument(document);
  const unrelated = await seedDocument(documentAt(2, { ownerId: otherId }));
  const childPaths = [
    "pages/" + pages[0]!.id,
    "highlights/highlight",
    "comments/comment",
    "polls/poll",
    "polls/poll/votes/vote",
  ];
  const batch = adminDb.batch();
  for (const path of childPaths.slice(1)) batch.set(adminDb.doc(ref.path + "/" + path), { seeded: true });
  await batch.commit();

  await expect(deleteDocument(adminDb, otherId, document.id))
    .rejects.toMatchObject({ name: "DbError", kind: expect.stringMatching(/^(forbidden|not-found)$/) });
  expect((await ref.get()).exists).toBe(true);
  await expect(deleteDocument(adminDb, ownerId, document.id)).resolves.toBeUndefined();
  const deleted = await adminDb.getAll(ref, ...childPaths.map((path) => adminDb.doc(ref.path + "/" + path)));
  expect(deleted.map((record) => record.exists)).toEqual(Array(deleted.length).fill(false));
  expect((await unrelated.ref.get()).exists).toBe(true);
  expect(await readPages(unrelated.ref)).toHaveLength(1);
});
