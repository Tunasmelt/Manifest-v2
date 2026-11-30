import { readFile } from "node:fs/promises";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";

const owner = "owner";
let environment: RulesTestEnvironment;

beforeAll(async () => {
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080").split(":");
  environment = await initializeTestEnvironment({
    projectId: "demo-manifest-feat003-unit",
    firestore: { host, port: Number(port), rules: await readFile("firestore.rules", "utf8") },
  });
});

afterEach(async () => {
  await environment?.clearFirestore();
});

afterAll(async () => {
  await environment?.cleanup();
});

async function seed(records: Record<string, Record<string, unknown>>) {
  await environment.withSecurityRulesDisabled(async (context) => {
    const store = context.firestore();
    const batch = store.batch();
    for (const [path, data] of Object.entries(records)) {
      batch.set(store.doc(path), data);
    }
    await batch.commit();
  });
}

it("renames a profile and releases its previous reservation in one commit", async () => {
  await seed({
    [`users/${owner}`]: { username: "original", followerCount: 2 },
    "usernames/original": { uid: owner },
  });

  const store = environment.authenticatedContext(owner).firestore();
  const profile = store.doc(`users/${owner}`);
  const original = store.doc("usernames/original");
  const replacement = store.doc("usernames/replacement");

  await expect(profile.update({ username: "replacement" }))
    .rejects.toMatchObject({ code: "permission-denied" });
  await expect(profile.update({ followerCount: 3 }))
    .rejects.toMatchObject({ code: "permission-denied" });
  await expect(original.delete()).rejects.toMatchObject({ code: "permission-denied" });

  const rename = store.batch();
  rename.set(replacement, { uid: owner });
  rename.update(profile, { username: "replacement" });
  rename.delete(original);
  await expect(rename.commit()).resolves.toBeUndefined();
  await expect(profile.get({ source: "server" }).then((snapshot) => snapshot.get("username")))
    .resolves.toBe("replacement");
  await expect(original.get({ source: "server" })).resolves.toMatchObject({ exists: false });
});

it("creates a private document and page together and keeps publishing fields owner-managed", async () => {
  const store = environment.authenticatedContext(owner).firestore();
  const doc = store.doc("documents/document");
  const page = doc.collection("pages").doc("page");
  const editor = environment.authenticatedContext("editor").firestore();
  const editorDoc = editor.doc(doc.path);

  const creation = store.batch();
  creation.set(doc, {
    ownerId: owner,
    title: "Original",
    contentState: "private",
    collaborators: { editor: "editor" },
    pageCount: 1,
    wordCount: 0,
  });
  creation.set(page, { position: 0, content: { blocks: [] } });
  await expect(creation.commit()).resolves.toBeUndefined();

  await expect(doc.update({ contentState: "draft" })).resolves.toBeUndefined();
  await expect(editorDoc.update({ title: "Edited" })).resolves.toBeUndefined();
  await expect(editorDoc.update({ contentState: "public" }))
    .rejects.toMatchObject({ code: "permission-denied" });
  await expect(editorDoc.update({ scheduledPublishAt: "2026-12-01T00:00:00.000Z" }))
    .rejects.toMatchObject({ code: "permission-denied" });
  await expect(editorDoc.update({ "collaborators.editor": "viewer" }))
    .rejects.toMatchObject({ code: "permission-denied" });
  await expect(doc.update({ ownerId: "editor" }))
    .rejects.toMatchObject({ code: "permission-denied" });
  await expect(doc.delete()).rejects.toMatchObject({ code: "permission-denied" });
});

it("validates a writing session count at creation and preserves it until a later save", async () => {
  const store = environment.authenticatedContext(owner).firestore();
  const session = store.doc(`users/${owner}/sessions/2026-11-30`);

  await expect(session.set({ wordCount: -1 })).rejects.toMatchObject({ code: "permission-denied" });
  await expect(session.set({ wordCount: 10 })).resolves.toBeUndefined();
  await expect(session.delete()).rejects.toMatchObject({ code: "permission-denied" });
  await expect(session.set({ wordCount: 3 })).rejects.toMatchObject({ code: "permission-denied" });
  await expect(session.update({ wordCount: 10.5 })).rejects.toMatchObject({ code: "permission-denied" });
  await expect(session.update({ wordCount: 20 })).resolves.toBeUndefined();
});
