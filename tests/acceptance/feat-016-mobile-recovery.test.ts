import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { buildPageContent, readTextDrafts, textDraftStatus, writeTextDrafts, type TextDraft } from "../../apps/mobile/lib/editor-drafts";
import { readEditableDocument, savePageBlocks } from "../../functions/src/documents";
import type { CanvasContent, Document, Page } from "../../packages/types/src/document";

const projectId = "demo-manifest-feat016";
const author = "feat016-author";
const otherAuthor = "feat016-other-author";
const documentId = "00000000-0000-4000-8000-000000000016";
const otherDocumentId = "00000000-0000-4000-8000-000000000017";
const pageId = "00000000-0000-4000-8000-000000000160";
const baseUpdatedAt = "2026-01-01T00:00:00.000Z";

let environment: RulesTestEnvironment;
let app: App;
let db: Firestore;

beforeAll(async () => {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  const endpoint = host && new URL("http://" + host);
  if (!endpoint || !["127.0.0.1", "localhost"].includes(endpoint.hostname) || !endpoint.port) {
    throw new Error("Mobile recovery acceptance tests require a local Firestore emulator.");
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

function deviceStorage(entries: Map<string, string>) {
  return {
    getItem: async (key: string) => entries.get(key) ?? null,
    setItem: async (key: string, value: string) => { entries.set(key, value); },
    removeItem: async (key: string) => { entries.delete(key); },
  };
}

function editorJson(...lines: string[]): string {
  return JSON.stringify({
    type: "doc",
    content: [{
      type: "paragraph",
      content: lines.flatMap((text, index) => [
        ...(index ? [{ type: "hardBreak" }] : []),
        { type: "text", text },
      ]),
    }],
  });
}

function pageContent(...lines: string[]): CanvasContent {
  return { blocks: [
    { type: "text", id: "body", x: 10, y: 15, width: 55, alignment: "center", content: editorJson(...lines) },
    { type: "quote", id: "quote", x: 5, y: 75, width: 90, content: editorJson("Saved quotation"), attribution: "Source" },
  ] };
}

function draft(text: string): TextDraft {
  return { id: pageId, text, baseUpdatedAt };
}

async function seedPage() {
  const document: Document = {
    id: documentId, ownerId: author, title: "Mobile document", format: "portrait", typographyPreset: "journal",
    contentState: "private", wordCount: 2, pageCount: 1, createdAt: baseUpdatedAt, updatedAt: baseUpdatedAt,
  };
  const page: Page = {
    id: pageId, documentId, position: 0, content: pageContent("Original text"),
    createdAt: baseUpdatedAt, updatedAt: baseUpdatedAt,
  };
  const ref = db.collection("documents").doc(documentId);
  await db.batch().set(ref, document).set(ref.collection("pages").doc(pageId), page).commit();
}

async function readPage(): Promise<Page> {
  const { pages } = await readEditableDocument(db, author, documentId);
  expect(pages).toHaveLength(1);
  return pages[0]!;
}

it("[REQ-068.a] restores valid mobile page drafts only for the same account and document", async () => {
  const entries = new Map<string, string>();
  const storage = deviceStorage(entries);
  const original = draft("Retain this page\nacross reopening");
  const otherAccountDraft = draft("Keep the other account's page separate");
  const otherDocumentDraft = draft("Keep the other document separate");

  await writeTextDrafts(storage, author, documentId, [
    original,
    { ...original, id: "invalid-page-id" },
    { ...original, baseUpdatedAt: "not a revision" },
  ]);
  await writeTextDrafts(storage, otherAuthor, documentId, [otherAccountDraft]);
  await writeTextDrafts(storage, author, otherDocumentId, [otherDocumentDraft]);

  const reopened = deviceStorage(entries);
  expect(await readTextDrafts(reopened, author, documentId)).toEqual([original]);
  expect(await readTextDrafts(reopened, otherAuthor, documentId)).toEqual([otherAccountDraft]);
  expect(await readTextDrafts(reopened, author, otherDocumentId)).toEqual([otherDocumentDraft]);
  expect(await readTextDrafts(reopened, otherAuthor, otherDocumentId)).toEqual([]);

  for (const key of entries.keys()) entries.set(key, "{unreadable JSON");
  expect(await readTextDrafts(reopened, author, documentId)).toEqual([]);
});

it("[REQ-069.a] saves restored mobile page text through Firebase and clears its acknowledged draft", async () => {
  await seedPage();
  const entries = new Map<string, string>();
  const original = draft("Recovered first line\nRecovered second line");
  await writeTextDrafts(deviceStorage(entries), author, documentId, [original]);

  const reopened = deviceStorage(entries);
  const recovered = await readTextDrafts(reopened, author, documentId);
  expect(recovered).toEqual([original]);
  const [ready] = recovered;
  const page = await readPage();
  expect(textDraftStatus(ready!, page)).toBe("ready");

  const content = buildPageContent(page.content, ready!.text);
  const saved = await savePageBlocks(db, author, documentId, ready!.id, content.blocks, ready!.baseUpdatedAt);
  expect(saved.updatedAt).not.toBe(baseUpdatedAt);
  expect((await readPage()).content).toEqual(pageContent("Recovered first line", "Recovered second line"));

  await writeTextDrafts(reopened, author, documentId, []);
  expect(await readTextDrafts(deviceStorage(entries), author, documentId)).toEqual([]);
  expect(entries.size).toBe(0);
});

it("[REQ-070.a] retains conflicting mobile page text without overwriting the newer Firebase revision", async () => {
  await seedPage();
  const entries = new Map<string, string>();
  const original = draft("Retain local text for copying");
  await writeTextDrafts(deviceStorage(entries), author, documentId, [original]);
  const newer = await savePageBlocks(db, author, documentId, pageId, pageContent("Newer Firebase text").blocks, baseUpdatedAt);

  const reopened = deviceStorage(entries);
  const recovered = await readTextDrafts(reopened, author, documentId);
  expect(recovered).toEqual([original]);
  const [stale] = recovered;
  expect(textDraftStatus(stale!, newer)).toBe("conflict");
  expect(textDraftStatus(stale!)).toBe("conflict");
  const attempted = buildPageContent(newer.content, stale!.text);
  await expect(savePageBlocks(db, author, documentId, stale!.id, attempted.blocks, stale!.baseUpdatedAt))
    .rejects.toMatchObject({ kind: "conflict" });
  expect(await readPage()).toEqual(newer);
  expect(await readTextDrafts(reopened, author, documentId)).toEqual([original]);
});

it("[EC-1] recognizes previously committed mobile page text when the app reopens before clearing the draft", async () => {
  await seedPage();
  const entries = new Map<string, string>();
  const original = draft("Committed first line\nCommitted second line");
  await writeTextDrafts(deviceStorage(entries), author, documentId, [original]);
  const committed = await savePageBlocks(
    db, author, documentId, pageId, pageContent("Committed first line", "Committed second line").blocks, baseUpdatedAt,
  );

  const recovered = await readTextDrafts(deviceStorage(entries), author, documentId);
  expect(recovered).toEqual([original]);
  const page = await readPage();
  expect(page.updatedAt).toBe(committed.updatedAt);
  expect(page.updatedAt).not.toBe(baseUpdatedAt);
  expect(textDraftStatus(recovered[0]!, page)).toBe("saved");
});
