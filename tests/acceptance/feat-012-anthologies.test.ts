import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import {
  addAnthologyEntry,
  createAnthology,
  deleteAnthology,
  readAnthology,
  reorderAnthologyEntries,
  setAnthologyState,
  updateAnthology,
  updateAnthologyEntry,
} from "../../functions/src/anthologies";
import { deleteDocument } from "../../functions/src/documents";
import type { ContentState, Document } from "../../packages/types/src/document";

const projectId = "demo-manifest-feat012";
const authorUid = "feat012-author";
const otherUid = "feat012-other";
const first = "00000000-0000-4000-8000-000000000121";
const second = "00000000-0000-4000-8000-000000000122";
const draft = "00000000-0000-4000-8000-000000000123";
const unlisted = "00000000-0000-4000-8000-000000000124";
const foreign = "00000000-0000-4000-8000-000000000125";
const createdAt = "2026-01-01T00:00:00.000Z";

let environment: RulesTestEnvironment;
let app: App;
let db: Firestore;

beforeAll(async () => {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  const endpoint = host && new URL("http://" + host);
  if (!endpoint || !["127.0.0.1", "localhost"].includes(endpoint.hostname) || !endpoint.port) {
    throw new Error("Anthology acceptance tests require a local Firestore emulator.");
  }
  environment = await initializeTestEnvironment({
    projectId,
    firestore: { host: endpoint.hostname, port: Number(endpoint.port) },
  });
  app = initializeApp({ projectId }, projectId);
  db = getFirestore(app);
});

beforeEach(async () => {
  const fixtures: [string, string, ContentState, string][] = [
    [first, "By the river", "public", authorUid],
    [second, "Up the hill", "public", authorUid],
    [draft, "Work in progress", "draft", authorUid],
    [unlisted, "Notes for later", "private", authorUid],
    [foreign, "Another author's document", "public", otherUid],
  ];
  const batch = db.batch();
  for (const [id, title, contentState, ownerId] of fixtures) {
    const document: Document = {
      id, title, contentState, ownerId, format: "portrait", typographyPreset: "journal",
      wordCount: 12, pageCount: 1, createdAt, updatedAt: createdAt,
      ...(contentState === "public" ? { publishedAt: createdAt } : {}),
    };
    batch.set(db.collection("documents").doc(id), document);
  }
  await batch.commit();
});

afterEach(async () => {
  await environment?.clearFirestore();
});

afterAll(async () => {
  await Promise.all([environment?.cleanup(), app && deleteApp(app)]);
});

async function createVolume(title = "A volume from the river") {
  const created = createAnthology(db, authorUid, { title });
  await expect(created).resolves.toMatchObject({ title });
  return (await created).id;
}

it("[REQ-053.a] creates a private anthology owned by its creator", async () => {
  const id = await createVolume();
  await expect(readAnthology(db, id, authorUid)).resolves.toMatchObject({
    ownerId: authorUid,
    title: "A volume from the river",
    contentState: "private",
    entries: [],
  });
  await expect(readAnthology(db, id, otherUid)).rejects.toMatchObject({ kind: "not-found" });

  await updateAnthology(db, authorUid, id, { title: "From the river to the hill" });
  await expect(readAnthology(db, id, authorUid)).resolves.toMatchObject({ title: "From the river to the hill" });
  await deleteAnthology(db, authorUid, id);
  await expect(readAnthology(db, id, authorUid)).rejects.toMatchObject({ kind: "not-found" });
});

it("[REQ-054.a] reorders every document once and preserves chapter titles and notes", async () => {
  const id = await createVolume();
  await addAnthologyEntry(db, authorUid, id, first);
  await addAnthologyEntry(db, authorUid, id, second);
  await addAnthologyEntry(db, authorUid, id, draft);
  await updateAnthologyEntry(db, authorUid, id, second, {
    chapterTitle: "The climb", chapterNote: "Start just after sunrise.",
  });

  await reorderAnthologyEntries(db, authorUid, id, [second, draft, first]);
  const volume = await readAnthology(db, id, authorUid);
  expect(volume.entries.map(({ documentId, position }) => ({ documentId, position }))).toEqual([
    { documentId: second, position: 0 },
    { documentId: draft, position: 1 },
    { documentId: first, position: 2 },
  ]);
  expect(volume.entries[0]).toMatchObject({ chapterTitle: "The climb", chapterNote: "Start just after sunrise." });

  await expect(reorderAnthologyEntries(db, authorUid, id, [second, first, first]))
    .rejects.toMatchObject({ kind: "invalid" });
  expect((await readAnthology(db, id, authorUid)).entries).toEqual(volume.entries);
});

it("[REQ-054.b] allows an author to add only their own documents", async () => {
  const id = await createVolume();
  await addAnthologyEntry(db, authorUid, id, first);
  await expect(addAnthologyEntry(db, authorUid, id, foreign)).rejects.toMatchObject({ kind: "forbidden" });
  expect((await readAnthology(db, id, authorUid)).entries.map(({ documentId }) => documentId)).toEqual([first]);
});

it("[REQ-055.a] signed-out readers see a public anthology's public documents in order", async () => {
  const id = await createVolume();
  await addAnthologyEntry(db, authorUid, id, second);
  await addAnthologyEntry(db, authorUid, id, draft);
  await addAnthologyEntry(db, authorUid, id, unlisted);
  await addAnthologyEntry(db, authorUid, id, first);
  await setAnthologyState(db, authorUid, id, "draft");
  await expect(readAnthology(db, id)).rejects.toMatchObject({ kind: "not-found" });
  await setAnthologyState(db, authorUid, id, "public");

  const volume = await readAnthology(db, id);
  expect(volume.contentState).toBe("public");
  expect(volume.entries.map(({ documentId, document }) => ({ documentId, title: document.title }))).toEqual([
    { documentId: second, title: "Up the hill" },
    { documentId: first, title: "By the river" },
  ]);
});

it("[EC-1] deleting a document removes its stored entry from every anthology", async () => {
  const firstVolume = await createVolume("Morning walks");
  const secondVolume = await createVolume("Afternoon walks");
  await addAnthologyEntry(db, authorUid, firstVolume, first);
  await addAnthologyEntry(db, authorUid, firstVolume, second);
  await addAnthologyEntry(db, authorUid, secondVolume, first);

  await deleteDocument(db, authorUid, first);

  const references = [firstVolume, secondVolume].map(id => db.collection("anthologies").doc(id));
  const volumes = await db.getAll(...references);
  expect(volumes.map(volume => volume.get("entries").map(({ documentId }: { documentId: string }) => documentId)))
    .toEqual([[second], []]);
});
