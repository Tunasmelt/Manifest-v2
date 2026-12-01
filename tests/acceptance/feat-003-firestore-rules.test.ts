import { readFile } from "node:fs/promises";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";

const owner = "owner";
const other = "other";
const viewer = "viewer";
const commenter = "commenter";
const editor = "editor";
const documentPath = "documents/document";
const pagePath = `${documentPath}/pages/page`;

let environment: RulesTestEnvironment | undefined;

beforeAll(async () => {
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080").split(":");
  environment = await initializeTestEnvironment({
    projectId: "demo-manifest-feat003-db",
    firestore: { host, port: Number(port), rules: await readFile("firestore.rules", "utf8") },
  });
});

afterEach(async () => {
  await environment?.clearFirestore();
});

afterAll(async () => {
  await environment?.cleanup();
});

function db(uid?: string) {
  const context = uid
    ? environment!.authenticatedContext(uid)
    : environment!.unauthenticatedContext();
  return context.firestore();
}

async function seed(records: Record<string, Record<string, unknown>>) {
  await environment!.withSecurityRulesDisabled(async (context) => {
    const store = context.firestore();
    const batch = store.batch();
    for (const [path, data] of Object.entries(records)) {
      batch.set(store.doc(path), data);
    }
    await batch.commit();
  });
}

function documentData(
  contentState: "private" | "draft" | "public",
  collaborators: Record<string, string> = {},
  ownerId = owner,
) {
  return { ownerId, contentState, collaborators, title: "Document" };
}

const page = { position: 0, content: { blocks: [] } };
const read = (path: string, uid?: string) => db(uid).doc(path).get({ source: "server" });

async function denied(operation: Promise<unknown>) {
  await expect(operation).rejects.toMatchObject({ code: "permission-denied" });
}

it("[REQ-010.a] anyone can read a profile and only its user can update it", async () => {
  const path = `users/${owner}`;
  await seed({ [path]: { username: "writer", displayName: "Original" } });

  await denied(db(other).doc(path).update({ displayName: "Other" }));
  await denied(db().doc(path).update({ displayName: "Signed out" }));
  await expect(read(path)).resolves.toMatchObject({ exists: true });
  await expect(db(owner).doc(path).update({ displayName: "Updated" })).resolves.toBeUndefined();
  await expect(read(path).then((snapshot) => snapshot.data())).resolves.toMatchObject({
    displayName: "Updated",
  });
});

it("[REQ-010.b] a free username can be claimed once", async () => {
  const path = "usernames/writer";
  await denied(db(other).doc(path).set({ uid: owner }));
  await expect(db(owner).doc(path).set({ uid: owner })).resolves.toBeUndefined();
  await denied(db(other).doc(path).set({ uid: other }));
  await expect(read(path, owner).then((snapshot) => snapshot.data())).resolves.toEqual({ uid: owner });
});

it("[REQ-011.a] signed-out readers can read public documents and pages", async () => {
  const records = Object.fromEntries((["private", "draft", "public"] as const).flatMap((state) => {
    const path = `documents/${state}`;
    return [
      [path, documentData(state)],
      [`${path}/pages/page`, page],
    ];
  }));
  await seed(records);

  for (const state of ["private", "draft"]) {
    await denied(read(`documents/${state}`));
    await denied(read(`documents/${state}/pages/page`));
  }
  await expect(read("documents/public")).resolves.toMatchObject({ exists: true });
  await expect(read("documents/public/pages/page")).resolves.toMatchObject({ exists: true });
});

it("[REQ-011.b] an editor collaborator can edit pages while viewers and commenters can read", async () => {
  await seed({
    [documentPath]: documentData("draft", { [viewer]: "viewer", [commenter]: "commenter", [editor]: "editor" }),
    [pagePath]: page,
  });

  for (const uid of [viewer, commenter]) {
    await denied(db(uid).doc(documentPath).update({ title: "Changed" }));
    await denied(db(uid).doc(pagePath).update({ position: 1 }));
    await expect(read(documentPath, uid)).resolves.toMatchObject({ exists: true });
    await expect(read(pagePath, uid)).resolves.toMatchObject({ exists: true });
  }
  await expect(db(editor).doc(pagePath).update({ position: 1 })).resolves.toBeUndefined();
  await expect(read(pagePath, owner).then((snapshot) => snapshot.get("position"))).resolves.toBe(1);
});

it("[REQ-011.c] an author can create their own document and cannot assign it to another user", async () => {
  await denied(db(other).doc(documentPath).set(documentData("private")));
  await expect(db(owner).doc(documentPath).set(documentData("private"))).resolves.toBeUndefined();
  await expect(read(documentPath, owner).then((snapshot) => snapshot.get("ownerId"))).resolves.toBe(owner);
});

it("[REQ-012.a] highlights, bookmarks, progress and writing sessions are private to their user", async () => {
  const records = {
    [`${documentPath}/highlights/highlight`]: { userId: owner, quote: "Original" },
    [`users/${owner}/bookmarks/document`]: { documentId: "document" },
    [`users/${owner}/progress/document`]: { position: 0 },
    [`users/${owner}/sessions/2026-01-01`]: { wordCount: 5 },
  };
  const changes = [
    { quote: "Updated" },
    { documentId: "updated" },
    { position: 1 },
    { wordCount: 6 },
  ];
  await seed({ [documentPath]: documentData("public"), ...records });

  for (const path of Object.keys(records)) {
    await denied(read(path, other));
    await denied(db(other).doc(path).delete());
  }
  for (const [index, path] of Object.keys(records).entries()) {
    await denied(db(other).doc(path).update(changes[index]));
    await expect(read(path, owner)).resolves.toMatchObject({ exists: true });
    await expect(db(owner).doc(path).update(changes[index])).resolves.toBeUndefined();
  }
});

it("[REQ-012.b] a user can only increase their own writing session word count", async () => {
  const path = `users/${owner}/sessions/2026-01-01`;
  await seed({ [path]: { wordCount: 10 } });

  await denied(db(other).doc(path).update({ wordCount: 11 }));
  await denied(db(owner).doc(path).update({ wordCount: 5 }));
  await denied(db(owner).doc(path).delete());
  await expect(db(owner).doc(path).update({ wordCount: 15 })).resolves.toBeUndefined();
  await expect(read(path, owner).then((snapshot) => snapshot.get("wordCount"))).resolves.toBe(15);
});

it("[REQ-013.a] a collection is public but clients cannot create, update or delete collections", async () => {
  const path = "collections/curated";
  await seed({ [path]: { title: "Curated collection" } });

  for (const uid of [undefined, owner]) {
    const client = db(uid);
    await denied(client.doc("collections/new").set({ title: "New collection" }));
    await denied(client.doc(path).update({ title: "Updated" }));
    await denied(client.doc(path).delete());
  }
  await expect(read(path)).resolves.toMatchObject({ exists: true });
});

it("[EC-1] a collaborator cannot take ownership or change the collaborators map", async () => {
  await seed({ [documentPath]: documentData("draft", { [editor]: "editor" }) });

  await denied(db(editor).doc(documentPath).update({ ownerId: editor }));
  await denied(db(editor).doc(documentPath).update({ collaborators: { [other]: "editor" } }));
  await expect(db(owner).doc(documentPath).update({
    collaborators: { [editor]: "editor", [other]: "viewer" },
  })).resolves.toBeUndefined();
  await expect(read(documentPath, other)).resolves.toMatchObject({ exists: true });
});

it("[EC-2] removing a collaborator revokes access to the draft and its pages immediately", async () => {
  await seed({
    [documentPath]: documentData("draft", { [viewer]: "viewer" }),
    [pagePath]: page,
  });
  const client = db(viewer);

  await expect(client.doc(documentPath).get({ source: "server" })).resolves.toMatchObject({ exists: true });
  await expect(client.doc(pagePath).get({ source: "server" })).resolves.toMatchObject({ exists: true });
  await expect(db(owner).doc(documentPath).update({ collaborators: {} })).resolves.toBeUndefined();
  await denied(client.doc(documentPath).get({ source: "server" }));
  await denied(client.doc(pagePath).get({ source: "server" }));
});

it("[EC-3] an author can publish through draft but cannot make a private document public directly", async () => {
  await seed({ [documentPath]: documentData("private") });
  const document = db(owner).doc(documentPath);

  await denied(document.update({ contentState: "public" }));
  await expect(document.update({ contentState: "draft" })).resolves.toBeUndefined();
  await expect(document.update({ contentState: "public" })).resolves.toBeUndefined();
  await expect(read(documentPath)).resolves.toMatchObject({ exists: true });
});
