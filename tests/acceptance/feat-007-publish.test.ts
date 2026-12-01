import { readFile } from "node:fs/promises";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import {
  cancelDocumentPublish,
  publishScheduledDocuments,
  transitionDocument,
} from "../../functions/src/publish";
import type { ContentState } from "../../packages/types/src/document";

const projectId = "demo-manifest-feat007";
const ownerId = "feat007-author";
const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 12, minute));
const uuid = (index: number) => "00000000-0000-4000-8000-" + String(index).padStart(12, "0");

let environment: RulesTestEnvironment;
let adminApp: App;
let db: Firestore;

beforeAll(async () => {
  const endpoint = new URL("http://" + (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080"));
  if (!["127.0.0.1", "localhost"].includes(endpoint.hostname) || !endpoint.port) {
    throw new Error("Publication acceptance tests require the local Firestore emulator.");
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
  adminApp = initializeApp({ projectId }, "feat007-admin");
  db = getFirestore(adminApp);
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

async function seedDocument(
  index: number,
  contentState: ContentState,
  publication: { scheduledPublishAt?: string; publishedAt?: string } = {},
) {
  const id = uuid(index);
  const ref = db.collection("documents").doc(id);
  const page = ref.collection("pages").doc(uuid(100 + index));
  const createdAt = at(0).toISOString();
  const batch = db.batch();
  batch.set(ref, {
    id, ownerId, contentState, title: "A document", format: "portrait", typographyPreset: "journal",
    wordCount: 0, pageCount: 1, createdAt, updatedAt: createdAt, ...publication,
  });
  batch.set(page, {
    id: page.id, documentId: id, position: 0, content: { blocks: [] }, createdAt, updatedAt: createdAt,
  });
  await batch.commit();
  return { id, ref, page };
}

it("[REQ-027.a] an author can publish a draft and cannot publish a private document directly", async () => {
  const draft = await seedDocument(1, "draft");
  const privateDocument = await seedDocument(2, "private");

  await expect(transitionDocument(db, ownerId, privateDocument.id, "public", at(1)))
    .rejects.toMatchObject({ name: "DbError", kind: "invalid" });
  expect((await privateDocument.ref.get()).get("contentState")).toBe("private");

  await expect(transitionDocument(db, ownerId, draft.id, "public", at(1)))
    .resolves.toMatchObject({ contentState: "public" });
  expect((await draft.ref.get()).get("contentState")).toBe("public");
});

it("[REQ-027.b] rollback to draft and private removes signed-out access to the document and page", async () => {
  const { id, ref, page } = await seedDocument(1, "public", { publishedAt: at(1).toISOString() });
  const signedOut = environment.unauthenticatedContext().firestore();
  const paths = [ref.path, page.path];
  const read = (path: string) => signedOut.doc(path).get({ source: "server" });

  for (const path of paths) {
    await expect(read(path)).resolves.toMatchObject({ exists: true });
  }

  for (const [state, now] of [["draft", at(2)], ["private", at(3)]] as const) {
    await expect(transitionDocument(db, ownerId, id, state, now))
      .resolves.toMatchObject({ contentState: state });
    expect((await ref.get()).get("contentState")).toBe(state);
    for (const path of paths) {
      await expect(read(path)).rejects.toMatchObject({ code: "permission-denied" });
    }
  }
});

it("[REQ-028.a] the scheduled publish makes drafts due at or before the cutoff public", async () => {
  const due = await seedDocument(1, "draft", { scheduledPublishAt: at(1).toISOString() });
  const atCutoff = await seedDocument(2, "draft", { scheduledPublishAt: at(2).toISOString() });
  const later = await seedDocument(3, "draft", { scheduledPublishAt: at(3).toISOString() });

  await expect(publishScheduledDocuments(db, at(2))).resolves.toBe(2);
  const snapshots = await db.getAll(due.ref, atCutoff.ref, later.ref);
  expect(snapshots.map((snapshot) => [
    snapshot.get("contentState"), snapshot.get("scheduledPublishAt") ?? null,
  ])).toEqual([
    ["public", null],
    ["public", null],
    ["draft", at(3).toISOString()],
  ]);
});

it("[REQ-029.a] cancellation clears the scheduled time and leaves a plain draft", async () => {
  const { id, ref } = await seedDocument(1, "draft", { scheduledPublishAt: at(3).toISOString() });

  await expect(cancelDocumentPublish(db, ownerId, id, at(2)))
    .resolves.toMatchObject({ contentState: "draft", scheduledPublishAt: null });

  const stored = await ref.get();
  expect(stored.get("contentState")).toBe("draft");
  expect(stored.get("scheduledPublishAt") ?? null).toBeNull();
});

it("[REQ-030.a] a document keeps its first published time after rollback and republishing", async () => {
  const { id, ref } = await seedDocument(1, "draft");
  const firstPublishedAt = at(1).toISOString();

  await expect(transitionDocument(db, ownerId, id, "public", at(1)))
    .resolves.toMatchObject({ contentState: "public", publishedAt: firstPublishedAt });
  expect((await ref.get()).get("publishedAt")).toBe(firstPublishedAt);
  await expect(transitionDocument(db, ownerId, id, "draft", at(2)))
    .resolves.toMatchObject({ contentState: "draft", publishedAt: firstPublishedAt });
  expect((await ref.get()).get("publishedAt")).toBe(firstPublishedAt);
  await expect(transitionDocument(db, ownerId, id, "public", at(3)))
    .resolves.toMatchObject({ contentState: "public", publishedAt: firstPublishedAt });
  expect((await ref.get()).get("publishedAt")).toBe(firstPublishedAt);
});

it("[EC-1] rolling a scheduled draft back to private prevents publication when its time passes", async () => {
  const { id, ref } = await seedDocument(1, "draft", { scheduledPublishAt: at(3).toISOString() });

  await expect(transitionDocument(db, ownerId, id, "private", at(2)))
    .resolves.toMatchObject({ contentState: "private", scheduledPublishAt: null });
  await expect(publishScheduledDocuments(db, at(4))).resolves.toBe(0);

  const stored = await ref.get();
  expect(stored.get("contentState")).toBe("private");
  expect(stored.get("scheduledPublishAt") ?? null).toBeNull();
  expect(stored.get("publishedAt") ?? null).toBeNull();
});

it("[EC-2] replaying scheduled publication preserves the first published time", async () => {
  const { ref } = await seedDocument(1, "draft", { scheduledPublishAt: at(1).toISOString() });

  await expect(publishScheduledDocuments(db, at(2))).resolves.toBe(1);
  const first = await ref.get();
  const publishedAt = first.get("publishedAt");
  expect(first.get("contentState")).toBe("public");
  expect(publishedAt).toEqual(expect.any(String));
  expect(Number.isFinite(Date.parse(publishedAt))).toBe(true);

  await expect(publishScheduledDocuments(db, at(3))).resolves.toBe(0);
  const replayed = await ref.get();
  expect(replayed.get("contentState")).toBe("public");
  expect(replayed.get("publishedAt")).toBe(publishedAt);
});
