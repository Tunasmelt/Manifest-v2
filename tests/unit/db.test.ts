import { deleteApp } from "firebase/app";
import { collection, doc } from "firebase/firestore";
import { expect, it, vi } from "vitest";
import {
  createFirebaseBrowserClient,
  createFirebaseMobileClient,
  DbError,
  pageRecords,
  retryNetwork,
  writeRecord,
} from "@manifest/db";
import { DocumentSchema, ProfileSchema } from "../../packages/types/src";

it("classifies namespaced Firebase errors and keeps their original code", () => {
  const cause = {
    message: "The emulator timed out",
    code: "firestore/deadline-exceeded",
  };
  expect(DbError.from(cause)).toMatchObject({
    kind: "network",
    message: cause.message,
    code: cause.code,
  });
  expect(DbError.from(new TypeError("Bad input")).kind).toBe("unknown");
});

it("rejects an invalid attempt limit before calling the operation", async () => {
  const operation = vi.fn(async () => "saved");
  await expect(retryNetwork(operation, 0)).rejects.toMatchObject({ kind: "invalid" });
  expect(operation).not.toHaveBeenCalled();
});

it("reuses a configured Firestore client and refuses a conflicting endpoint", async () => {
  const options = {
    config: { projectId: "demo-manifest-feat002-unit" },
    emulator: { host: "127.0.0.1", port: 8080 },
    name: "feat002-unit-emulator",
  };
  const browser = createFirebaseBrowserClient(options);
  try {
    expect(createFirebaseMobileClient(options)).toBe(browser);
    expect(() => createFirebaseBrowserClient({
      ...options,
      emulator: { host: "127.0.0.1", port: 8081 },
    })).toThrow(DbError);
  } finally {
    await deleteApp(browser.app);
  }
});

it("accepts Firebase UIDs in profiles and document ownership", () => {
  const uid = "firebaseAuthUidForDemoWriter";
  expect(ProfileSchema.safeParse({
    id: uid,
    username: "demo_writer",
    displayName: "Demo Writer",
    createdAt: "2026-01-01T00:00:00.000Z",
  }).success).toBe(true);
  expect(DocumentSchema.safeParse({
    id: "00000000-0000-4000-8000-000000000001",
    ownerId: uid,
    title: "Demo document",
    format: "portrait",
    typographyPreset: "novel",
    contentState: "draft",
    wordCount: 0,
    pageCount: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  }).success).toBe(true);
});

it("reports schema errors before attempting to store a record", async () => {
  const firebase = createFirebaseBrowserClient({
    config: { projectId: "demo-manifest-feat002-unit" },
    emulator: { host: "127.0.0.1", port: 8080 },
    name: "feat002-unit-schema",
  });
  try {
    const ref = doc(firebase, "users", "missing-display-name");
    await expect(writeRecord(ref, ProfileSchema, {
      id: "missing-display-name",
      username: "demo_writer",
      createdAt: "2026-01-01T00:00:00.000Z",
    })).rejects.toMatchObject({ kind: "invalid" });
  } finally {
    await deleteApp(firebase.app);
  }
});

it("rejects a nonintegral page size before querying Firestore", async () => {
  const firebase = createFirebaseBrowserClient({
    config: { projectId: "demo-manifest-feat002-unit" },
    emulator: { host: "127.0.0.1", port: 8080 },
    name: "feat002-unit-page",
  });
  try {
    const documents = collection(firebase, "documents");
    await expect(pageRecords(documents, DocumentSchema, { pageSize: 2 - Number.EPSILON }))
      .rejects.toMatchObject({ kind: "invalid" });
  } finally {
    await deleteApp(firebase.app);
  }
});
