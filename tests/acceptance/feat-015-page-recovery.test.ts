import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { pageDraftStatus, readPageDrafts, writePageDrafts, type PageDraft } from "../../apps/web/lib/editor-drafts";
import { readEditableDocument, savePageBlocks } from "../../functions/src/documents";
import type { CanvasContent, Document, Page } from "../../packages/types/src/document";

const projectId = "demo-manifest-feat015";
const author = "feat015-author";
const otherAccount = "feat015-other-account";
const documentId = "00000000-0000-4000-8000-000000000015";
const otherDocumentId = "00000000-0000-4000-8000-000000000016";
const pageId = "00000000-0000-4000-8000-000000000150";
const baseUpdatedAt = "2026-01-01T00:00:00.000Z";

let environment: RulesTestEnvironment;
let app: App;
let db: Firestore;

beforeAll(async () => {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  const endpoint = host && new URL("http://" + host);
  if (!endpoint || !["127.0.0.1", "localhost"].includes(endpoint.hostname) || !endpoint.port) {
    throw new Error("Page recovery acceptance tests require a local Firestore emulator.");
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

function tabStorage() {
  const entries = new Map<string, string>();
  return {
    entries,
    storage: {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => { entries.set(key, value); },
      removeItem: (key: string) => { entries.delete(key); },
    },
  };
}

function content(text: string): CanvasContent {
  return {
    blocks: [{
      type: "text", id: "body", x: 10, y: 10, width: 80, alignment: "left",
      content: JSON.stringify({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text }] }],
      }),
    }],
  };
}

function edit(text: string): PageDraft {
  return { id: pageId, content: content(text), baseUpdatedAt };
}

async function seedPage() {
  const document: Document = {
    id: documentId, ownerId: author, title: "A private draft", format: "portrait", typographyPreset: "journal",
    contentState: "private", wordCount: 0, pageCount: 1, createdAt: baseUpdatedAt, updatedAt: baseUpdatedAt,
  };
  const page: Page = {
    id: pageId, documentId, position: 0, content: { blocks: [] },
    createdAt: baseUpdatedAt, updatedAt: baseUpdatedAt,
  };
  const ref = db.collection("documents").doc(documentId);
  await db.batch().set(ref, document).set(ref.collection("pages").doc(pageId), page).commit();
}

async function getPage() {
  const { pages } = await readEditableDocument(db, author, documentId);
  expect(pages).toHaveLength(1);
  return pages[0]!;
}

it("[REQ-065.a] restores only the account and document's valid page drafts from the same tab", () => {
  const { storage, entries } = tabStorage();
  const draft = edit("unsent text in this tab");
  const secondAccountDraft = edit("the other account's text");
  const secondDocumentDraft = edit("the other document's text");
  writePageDrafts(storage, author, documentId, [draft, { ...draft, id: "not a page id" }]);
  writePageDrafts(storage, otherAccount, documentId, [secondAccountDraft]);
  writePageDrafts(storage, author, otherDocumentId, [secondDocumentDraft]);

  const reopened = { ...storage };
  expect(readPageDrafts(reopened, author, documentId)).toEqual([draft]);
  expect(readPageDrafts(reopened, otherAccount, documentId)).toEqual([secondAccountDraft]);
  expect(readPageDrafts(reopened, author, otherDocumentId)).toEqual([secondDocumentDraft]);
  expect(readPageDrafts(tabStorage().storage, author, documentId)).toEqual([]);

  writePageDrafts(reopened, author, documentId, []);
  expect(entries.size).toBe(2);
  expect(readPageDrafts(reopened, author, documentId)).toEqual([]);

  for (const key of entries.keys()) entries.set(key, "{invalid json");
  expect(readPageDrafts(reopened, author, otherDocumentId)).toEqual([]);
});

it("[REQ-066.a] replays matching page edits through Firestore and clears the tab draft after saving", async () => {
  await seedPage();
  const { storage, entries } = tabStorage();
  const draft = edit("recover this page text");
  writePageDrafts(storage, author, documentId, [draft]);

  const recovered = readPageDrafts(storage, author, documentId);
  expect(recovered).toEqual([draft]);
  const [ready] = recovered;
  expect(pageDraftStatus(ready!, await getPage())).toBe("ready");
  await savePageBlocks(db, author, documentId, pageId, ready!.content.blocks, ready!.baseUpdatedAt);
  expect((await getPage()).content).toEqual(draft.content);

  writePageDrafts(storage, author, documentId, []);
  expect(readPageDrafts(storage, author, documentId)).toEqual([]);
  expect(entries.size).toBe(0);
});

it("[REQ-066.b] retains a conflicting draft and prevents it overwriting newer Firestore text", async () => {
  await seedPage();
  const { storage } = tabStorage();
  const draft = edit("stale draft still available to copy");
  writePageDrafts(storage, author, documentId, [draft]);
  const newer = await savePageBlocks(db, author, documentId, pageId, content("newer saved text").blocks, baseUpdatedAt);

  expect(readPageDrafts(storage, author, documentId)).toEqual([draft]);
  expect(pageDraftStatus(draft, newer)).toBe("conflict");
  expect(pageDraftStatus(draft)).toBe("conflict");
  await expect(savePageBlocks(db, author, documentId, pageId, draft.content.blocks, draft.baseUpdatedAt))
    .rejects.toMatchObject({ kind: "conflict" });
  expect((await getPage()).content).toEqual(newer.content);
  expect(readPageDrafts(storage, author, documentId)).toEqual([draft]);
});

it("[EC-1] recognizes page content already committed when the save acknowledgement was lost", async () => {
  await seedPage();
  const draft = edit("committed before the tab reloaded");
  const prior = await savePageBlocks(db, author, documentId, pageId, draft.content.blocks, draft.baseUpdatedAt);
  const saved = await getPage();
  expect(saved.updatedAt).toBe(prior.updatedAt);
  expect(saved.updatedAt).not.toBe(draft.baseUpdatedAt);
  expect(pageDraftStatus(draft, saved)).toBe("saved");
});
