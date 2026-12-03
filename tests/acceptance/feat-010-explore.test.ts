import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { getCollection, listExplore, searchExplore, type ExploreCursor } from "../../functions/src/discovery";
import { updateDocumentMetadata } from "../../functions/src/documents";
import { listFollowingFeed, setFollow } from "../../functions/src/follows";
import { transitionDocument } from "../../functions/src/publish";
import type { Document } from "../../packages/types/src/document";

const projectId = "demo-manifest-feat010";
const authorUid = "feat010-author";
const readerUid = "feat010-reader";
const otherUid = "feat010-other";
const origin = Date.parse("2026-01-01T00:00:00.000Z");
const createdAt = new Date(origin).toISOString();
const id = (number: number) => "00000000-0000-4000-8000-" + String(number).padStart(12, "0");
const publishedAt = (number: number) => new Date(origin + Math.floor(number / 2) * 60_000).toISOString();

let environment: RulesTestEnvironment;
let admin: App;
let db: Firestore;

beforeAll(async () => {
  const endpoint = process.env.FIRESTORE_EMULATOR_HOST && new URL("http://" + process.env.FIRESTORE_EMULATOR_HOST);
  if (!endpoint || !["127.0.0.1", "localhost"].includes(endpoint.hostname) || !endpoint.port) {
    throw new Error("Explore acceptance tests require a local Firestore emulator.");
  }
  environment = await initializeTestEnvironment({
    projectId, firestore: { host: endpoint.hostname, port: Number(endpoint.port) },
  });
  admin = initializeApp({ projectId }, projectId);
  db = getFirestore(admin);
});

afterEach(async () => {
  await environment?.clearFirestore();
});

afterAll(async () => {
  await Promise.all([environment?.cleanup(), admin && deleteApp(admin)]);
});

type Fixture = Document & { mood?: string; searchTokens?: string[]; excerpt?: string };

function document(number: number, overrides: Partial<Fixture> = {}): Fixture {
  return {
    id: id(number), ownerId: authorUid, title: "Piece " + number, format: "portrait",
    typographyPreset: "journal", contentState: "public", wordCount: 450, pageCount: 1,
    readTimeMinutes: 3, publishedAt: publishedAt(number), createdAt, updatedAt: createdAt,
    ...overrides,
  };
}

async function seedDocuments(documents: Fixture[]) {
  for (let offset = 0; offset < documents.length; offset += 200) {
    const batch = db.batch();
    for (const record of documents.slice(offset, offset + 200)) {
      batch.set(db.collection("documents").doc(record.id), record);
    }
    await batch.commit();
  }
}

async function seedUsers() {
  const batch = db.batch();
  for (const [uid, username, displayName] of [
    [authorUid, "grove_writer", "Grove Writer"],
    [readerUid, "valley_reader", "Valley Reader"],
    [otherUid, "ridge_writer", "Ridge Writer"],
  ] as const) {
    batch.set(db.collection("users").doc(uid), { id: uid, username, displayName, createdAt, followerCount: 0, followingCount: 0 });
  }
  await batch.commit();
}

it("[REQ-041.a] Explore reaches the 500th public document in published order without skipping tied documents", async () => {
  await seedDocuments([
    ...Array.from({ length: 500 }, (_, index) => document(index + 1)),
    document(501, { contentState: "private" }),
    document(502, { contentState: "draft" }),
  ]);

  const listed: string[] = [];
  let cursor: ExploreCursor | null = null;
  for (let page = 0; page < 20; page++) {
    const listing = listExplore(db, { pageSize: 25, cursor });
    await expect(listing).resolves.toMatchObject({ items: expect.any(Array) });
    const result = await listing;
    expect(result.items).toHaveLength(25);
    expect(result.items.every(({ contentState }) => contentState === "public")).toBe(true);
    listed.push(...result.items.map(({ id }) => id));
    cursor = result.nextCursor;
    if (!cursor) break;
  }
  expect(listed).toEqual(Array.from({ length: 500 }, (_, index) => id(500 - index)));
  expect(cursor).toBeNull();
});

it("[REQ-041.b] each mood and read-time filter returns the matching public documents", async () => {
  await seedDocuments([
    document(1, { mood: "hopeful", readTimeMinutes: 5 }),
    document(2, { mood: "tender", readTimeMinutes: 6 }),
    document(3, { mood: "hopeful", readTimeMinutes: 15 }),
    document(4, { mood: "tender", readTimeMinutes: 16 }),
    document(5, { contentState: "draft", mood: "hopeful", readTimeMinutes: 5 }),
  ]);

  const visibleIds = async (options: Parameters<typeof listExplore>[1]) => (await listExplore(db, options)).items.map((item) => item.id);
  await expect(visibleIds({ pageSize: 10, mood: "hopeful" })).resolves.toEqual([id(3), id(1)]);
  await expect(visibleIds({ pageSize: 10, readTime: "short" })).resolves.toEqual([id(1)]);
  await expect(visibleIds({ pageSize: 10, readTime: "medium" })).resolves.toEqual([id(3), id(2)]);
  await expect(visibleIds({ pageSize: 10, readTime: "long" })).resolves.toEqual([id(4)]);
});

it("[REQ-042.a] publishing writes search tokens and renaming the public document replaces its title tokens", async () => {
  await seedUsers();
  await seedDocuments([document(1, { contentState: "draft", title: "Bramble paths", excerpt: "River stones." })]);
  const ref = db.collection("documents").doc(id(1));
  await expect(transitionDocument(db, authorUid, id(1), "public")).resolves.toMatchObject({ contentState: "public" });

  const published = await ref.get();
  expect(published.get("searchTokens")).toEqual(expect.arrayContaining(["bramble", "paths", "river", "stones", "grove", "writer"]));
  expect(published.get("authorSummary")).toMatchObject({ username: "grove_writer", displayName: "Grove Writer" });

  await expect(updateDocumentMetadata(db, authorUid, id(1), { title: "Copper lantern" })).resolves.toBeUndefined();
  const tokens = (await ref.get()).get("searchTokens");
  expect(tokens).toEqual(expect.arrayContaining(["copper", "lantern", "river", "grove"]));
  expect(tokens).not.toContain("bramble");
  expect(tokens).not.toContain("paths");
});

it("[REQ-043.a] keyword search finds a public title and omits drafts and private matches", async () => {
  await seedDocuments([
    document(1, { title: "Bramble paths", searchTokens: ["bramble", "paths"] }),
    document(2, { title: "Bramble grove", contentState: "private", searchTokens: ["bramble", "grove"] }),
    document(3, { title: "Bramble ridge", contentState: "draft", searchTokens: ["bramble", "ridge"] }),
    document(4, { title: "Copper lantern", searchTokens: ["copper", "lantern"] }),
  ]);
  const results = searchExplore(db, "BRAMBLE", { pageSize: 10 });
  await expect(results).resolves.toMatchObject({ items: [{ id: id(1), title: "Bramble paths" }] });
});

it("[REQ-044.a] following and unfollowing update both counts once", async () => {
  await seedUsers();
  const actor = db.collection("users").doc(readerUid);
  const target = db.collection("users").doc(authorUid);
  const checkCounts = async (count: number) => {
    const [reader, author] = await db.getAll(actor, target);
    expect(reader!.get("followingCount")).toBe(count);
    expect(author!.get("followerCount")).toBe(count);
  };

  const followed = { following: true, followingCount: 1, followerCount: 1 };
  await expect(setFollow(db, readerUid, authorUid, true)).resolves.toEqual(followed);
  await checkCounts(1);
  await expect(setFollow(db, readerUid, authorUid, true)).resolves.toEqual(followed);
  await checkCounts(1);

  await expect(setFollow(db, readerUid, authorUid, false)).resolves.toEqual({
    following: false, followingCount: 0, followerCount: 0,
  });
  await checkCounts(0);
});

it("[REQ-045.a] the following feed lists only public documents by followed authors", async () => {
  await seedUsers();
  await seedDocuments([
    document(1), document(2, { contentState: "draft" }), document(3),
    document(4, { ownerId: otherUid }), document(5, { contentState: "private" }),
  ]);
  await expect(setFollow(db, readerUid, authorUid, true)).resolves.toMatchObject({ following: true });
  await expect(listFollowingFeed(db, readerUid, 10)).resolves.toMatchObject([{ id: id(3) }, { id: id(1) }]);
});

it("[REQ-046.a] a collection preserves editorial order and notes while shelving documents no longer public", async () => {
  await seedDocuments([document(1), document(2), document(3), document(4, { contentState: "draft" })]);
  await db.collection("collections").doc("river-walks").set({
    slug: "river-walks", title: "River walks",
    entries: [
      { documentId: id(1), position: 5, note: "Finish below the bridge." },
      { documentId: id(2), position: 3, note: "Was public when selected." },
      { documentId: id(4), position: 4, note: "Still being edited." },
      { documentId: id(3), position: 1, note: "Start at the river." },
      { documentId: id(999), position: 2, note: "No longer available." },
    ],
  });
  await db.collection("documents").doc(id(2)).update({ contentState: "private" });
  await expect(getCollection(db, "river-walks")).resolves.toMatchObject({
    slug: "river-walks", title: "River walks",
    entries: [
      { document: { id: id(3) }, position: 1, note: "Start at the river." },
      { document: { id: id(1) }, position: 5, note: "Finish below the bridge." },
    ],
  });
});

it("[EC-1] a user cannot follow themselves", async () => {
  await seedUsers();
  await expect(setFollow(db, readerUid, readerUid, true)).rejects.toMatchObject({ kind: "invalid" });
  const reader = await db.collection("users").doc(readerUid).get();
  expect(reader.get("followingCount")).toBe(0);
  expect(reader.get("followerCount")).toBe(0);
});

it("[EC-2] a search with no matching words returns an empty results page", async () => {
  await seedDocuments([document(1, { title: "Bramble paths", searchTokens: ["bramble", "paths"] })]);
  await expect(searchExplore(db, "volcano", { pageSize: 10 })).resolves.toEqual({ items: [], nextCursor: null });
});
