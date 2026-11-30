import {
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { deleteApp, FirebaseError, initializeApp, type FirebaseApp } from "firebase/app";
import {
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDocFromServer,
  getFirestore,
  setDoc,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import {
  createFirebaseBrowserClient,
  createFirebaseMobileClient,
  createFirebaseServerClient,
  DbError,
  pageRecords,
  readRecord,
  retryNetwork,
  writeRecord,
} from "@manifest/db";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { DocumentSchema, ProfileSchema, type Document } from "../../packages/types/src";

const projectId = "demo-manifest-feat002";
const config = { projectId, apiKey: "demo-key", appId: "demo-manifest-feat002" };
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080").split(":");
const emulator = { host, port: Number(port) };

let environment: RulesTestEnvironment | undefined;
let fixtureApp: FirebaseApp | undefined;
let fixtureDb: Firestore;

beforeAll(async () => {
  environment = await initializeTestEnvironment({
    projectId,
    firestore: {
      ...emulator,
      rules: `rules_version = '2';
        service cloud.firestore {
          match /databases/{database}/documents {
            match /users/{id} { allow read, write: if true; }
            match /documents/{id} { allow read, write: if true; }
          }
        }`,
    },
  });
  fixtureApp = initializeApp(config, "feat002-fixture");
  fixtureDb = getFirestore(fixtureApp);
  connectFirestoreEmulator(fixtureDb, emulator.host, emulator.port);
});

afterEach(async () => {
  await environment?.clearFirestore();
});

afterAll(async () => {
  if (fixtureApp) await deleteApp(fixtureApp);
  await environment?.cleanup();
});

async function attempt<T>(operation: () => Promise<T>): Promise<T | Error> {
  try {
    return await operation();
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
}

const idFor = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
const ownerId = idFor(100);

function documentAt(index: number): Document {
  // Adjacent documents intentionally share timestamps, including across page boundaries.
  const createdAt = new Date(Date.UTC(2026, 0, 1, 0, Math.floor((index - 1) / 4))).toISOString();
  return {
    id: idFor(index),
    ownerId,
    title: `Document ${index}`,
    format: "portrait",
    typographyPreset: "novel",
    contentState: "draft",
    wordCount: 0,
    pageCount: 1,
    createdAt,
    updatedAt: createdAt,
  };
}

async function seedDocuments(count: number): Promise<Document[]> {
  const batch = writeBatch(fixtureDb);
  const items = Array.from({ length: count }, (_, index) => documentAt(count - index));
  for (const item of items) {
    batch.set(doc(fixtureDb, "documents", item.id), item);
  }
  await batch.commit();
  return items;
}

it("[REQ-006.a] browser, server and mobile clients read and write a profile on the emulator", async () => {
  const factories = {
    browser: createFirebaseBrowserClient,
    server: createFirebaseServerClient,
    mobile: createFirebaseMobileClient,
  };
  for (const [platform, createClient] of Object.entries(factories)) {
    const profile = {
      id: ownerId,
      username: "demo_writer",
      displayName: `Demo Writer (${platform})`,
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    const result = await attempt(async () => {
      const client = createClient({ config, emulator, name: `feat002-${platform}` });
      try {
        const ref = doc(client, "users", profile.id);
        await writeRecord(ref, ProfileSchema, profile);
        const stored = await getDocFromServer(doc(fixtureDb, "users", profile.id));
        return { stored: stored.data(), read: await readRecord(ref, ProfileSchema) };
      } finally {
        await deleteApp(client.app);
      }
    });
    expect(result, platform).toEqual({ stored: profile, read: profile });
  }
});

it("[REQ-007.a] classifies the Firestore error codes", () => {
  const codes = ["permission-denied", "not-found", "already-exists", "unavailable"];
  const mapped = codes.map((code) => DbError.from(new FirebaseError(code, code)));
  expect(mapped.every((error) => error instanceof DbError)).toBe(true);
  expect(mapped.map((error) => error.kind)).toEqual([
    "forbidden", "not-found", "conflict", "network",
  ]);
});

it("[REQ-007.b] retries network failures up to the attempt limit", async () => {
  const flaky = vi.fn<() => Promise<string>>()
    .mockRejectedValueOnce(new FirebaseError("unavailable", "Temporary emulator failure"))
    .mockResolvedValueOnce("saved");
  expect(await attempt(() => retryNetwork(flaky, 2))).toBe("saved");
  expect(flaky).toHaveBeenCalledTimes(2);

  const unavailable = new FirebaseError("unavailable", "Emulator unavailable");
  const alwaysUnavailable = vi.fn(async () => { throw unavailable; });
  expect(await attempt(() => retryNetwork(alwaysUnavailable, 2))).toBeInstanceOf(Error);
  expect(alwaysUnavailable).toHaveBeenCalledTimes(2);

  for (const [code, kind] of [
    ["permission-denied", "forbidden"],
    ["not-found", "not-found"],
  ] as const) {
    const terminal = new DbError(code, kind, code);
    const fail = vi.fn(async () => { throw terminal; });
    expect(await attempt(() => retryNetwork(fail, 3))).toBeInstanceOf(Error);
    expect(fail, kind).toHaveBeenCalledTimes(1);
  }
});

it("[REQ-008.a] rejects a document with a missing required field before writing it", async () => {
  const { title: _title, ...invalid } = documentAt(1);
  const ref = doc(fixtureDb, "documents", invalid.id);
  const result = await attempt(() => writeRecord(ref, DocumentSchema, invalid));
  expect((await getDocFromServer(ref)).exists()).toBe(false);
  expect(result).toBeInstanceOf(DbError);
  expect(result).toMatchObject({ kind: "invalid" });
});

it("[REQ-009.a] returns pages of 10, 10 and 5 documents in cursor order", async () => {
  const expected = await seedDocuments(25);
  const source = collection(fixtureDb, "documents");
  const result = await attempt(async () => {
    const first = await pageRecords(source, DocumentSchema, { pageSize: 10 });
    const second = await pageRecords(source, DocumentSchema, { pageSize: 10, cursor: first.nextCursor });
    const third = await pageRecords(source, DocumentSchema, { pageSize: 10, cursor: second.nextCursor });
    return { first, second, third };
  });
  expect(result).toMatchObject({
    first: { items: expected.slice(0, 10), nextCursor: { id: expected[9].id } },
    second: { items: expected.slice(10, 20), nextCursor: { id: expected[19].id } },
    third: { items: expected.slice(20), nextCursor: null },
  });
});

it("[EC-1] reports an invalid stored record as a DbError", async () => {
  const ref = doc(fixtureDb, "users", ownerId);
  await setDoc(ref, { id: ownerId, username: "demo_writer" });
  const result = await attempt(() => readRecord(ref, ProfileSchema));
  expect(result).toBeInstanceOf(DbError);
  expect(result).toMatchObject({ kind: "invalid" });
});

it("[EC-2] continues after a deleted cursor document", async () => {
  const expected = await seedDocuments(4);
  const source = collection(fixtureDb, "documents");
  const result = await attempt(async () => {
    const first = await pageRecords(source, DocumentSchema, { pageSize: 2 });
    await deleteDoc(doc(source, expected[1].id));
    const second = await pageRecords(source, DocumentSchema, { pageSize: 2, cursor: first.nextCursor });
    return { first, second };
  });
  expect(result).toMatchObject({
    first: { items: expected.slice(0, 2), nextCursor: { id: expected[1].id } },
    second: { items: expected.slice(2), nextCursor: null },
  });
});