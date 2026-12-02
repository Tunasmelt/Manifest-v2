import { readFile } from "node:fs/promises";
import { listAuthorDocuments } from "@manifest/db/documents";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore as AdminFirestore } from "firebase-admin/firestore";
import type { Firestore } from "firebase/firestore";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import {
  inviteCollaborator, listSharedDocuments, revokeCollaborator, type CollaboratorRole,
} from "../../functions/src/collaborators";
import { readDraftByToken, readDraftToken } from "../../functions/src/drafts";
import { transitionDocument } from "../../functions/src/publish";
import type { Document, Page } from "../../packages/types/src/document";

const projectId = "demo-manifest-feat008";
const authorUid = "feat008-author";
const collaboratorUid = "feat008-collaborator";
const username = "feat008_reader";
const timestamp = "2026-01-01T12:00:00.000Z";
const uuid = (index: number) => "00000000-0000-4000-8000-" + String(index).padStart(12, "0");

let environment: RulesTestEnvironment;
let admin: App;
let db: AdminFirestore;

beforeAll(async () => {
  const endpoint = new URL("http://" + (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080"));
  if (!["127.0.0.1", "localhost"].includes(endpoint.hostname) || !endpoint.port) {
    throw new Error("Sharing acceptance tests require a local Firestore emulator.");
  }
  environment = await initializeTestEnvironment({
    projectId,
    firestore: {
      host: endpoint.hostname,
      port: Number(endpoint.port),
      rules: await readFile(new URL("../../firestore.rules", import.meta.url), "utf8"),
    },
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

async function seedDocument(index: number, overrides: Partial<Document> = {}) {
  const id = uuid(index);
  const ref = db.collection("documents").doc(id);
  const document: Document = {
    id, ownerId: authorUid, title: "A document to share", format: "portrait",
    typographyPreset: "journal", contentState: "private", wordCount: 0, pageCount: 2,
    createdAt: timestamp, updatedAt: timestamp, ...overrides,
  };
  const pages: Page[] = [0, 1].map((position) => ({
    id: uuid(100 + index * 10 + (1 - position)),
    documentId: id, position, content: { blocks: [] }, createdAt: timestamp, updatedAt: timestamp,
  }));
  const batch = db.batch();
  batch.set(ref, document);
  for (const page of pages) batch.set(ref.collection("pages").doc(page.id), page);
  await batch.commit();
  return { id, ref, document, pages };
}

async function seedCollaborator() {
  const batch = db.batch();
  batch.set(db.collection("users").doc(collaboratorUid), {
    id: collaboratorUid, username, displayName: "Reader", createdAt: timestamp,
  });
  batch.set(db.collection("usernames").doc(username), { uid: collaboratorUid });
  await batch.commit();
}

async function makeDraft(id: string) {
  const result = await transitionDocument(db, authorUid, id, "draft");
  expect(result).toMatchObject({ contentState: "draft", draftToken: expect.any(String) });
  expect(result.draftToken).toBeTruthy();
  return result.draftToken!;
}

it("[REQ-031.a] first draft generates a secret token that survives later state changes", async () => {
  const { id, ref } = await seedDocument(1, { collaborators: { [collaboratorUid]: "viewer" } });
  const token = await makeDraft(id);
  await expect(readDraftToken(db, authorUid, id)).resolves.toBe(token);
  await expect(readDraftToken(db, collaboratorUid, id)).rejects.toMatchObject({ kind: "forbidden" });

  const collaborator = environment.authenticatedContext(collaboratorUid).firestore();
  const draftSnapshot = await collaborator.doc(ref.path).get({ source: "server" });
  expect(draftSnapshot.get("contentState")).toBe("draft");
  expect(draftSnapshot.get("draftToken")).toBeUndefined();

  await expect(transitionDocument(db, authorUid, id, "public"))
    .resolves.toMatchObject({ contentState: "public", draftToken: token });
  const publicSnapshot = await environment.unauthenticatedContext().firestore()
    .doc(ref.path).get({ source: "server" });
  expect(publicSnapshot.get("contentState")).toBe("public");
  expect(publicSnapshot.get("draftToken")).toBeUndefined();

  await expect(transitionDocument(db, authorUid, id, "draft"))
    .resolves.toMatchObject({ contentState: "draft", draftToken: token });
  await expect(readDraftToken(db, authorUid, id)).resolves.toBe(token);
});

it("[REQ-032.a] a valid draft token returns the ordered pages and a wrong token is forbidden", async () => {
  const { id, pages } = await seedDocument(1);
  const token = await makeDraft(id);

  const reading = readDraftByToken(db, id, token);
  await expect(reading).resolves.toMatchObject({ document: { id, contentState: "draft" }, pages });
  expect((await reading).document).not.toHaveProperty("draftToken");
  await expect(readDraftByToken(db, id, uuid(999))).rejects.toMatchObject({ kind: "forbidden" });
});

it("[REQ-033.a] inviting an existing username stores the selected role in the collaborators map", async () => {
  const { id, ref } = await seedDocument(1);
  await seedCollaborator();
  const roles: CollaboratorRole[] = ["viewer", "commenter", "editor"];

  for (const role of roles) {
    await expect(inviteCollaborator(db, authorUid, id, username, role))
      .resolves.toEqual({ uid: collaboratorUid, username, role });
    expect((await ref.get()).get("collaborators")).toEqual({ [collaboratorUid]: role });
  }
});

it("[REQ-033.b] revocation removes the collaborator from the map and ends their access", async () => {
  const { id, ref } = await seedDocument(1, { collaborators: { [collaboratorUid]: "editor" } });
  const read = () => environment.authenticatedContext(collaboratorUid).firestore()
    .doc(ref.path).get({ source: "server" });
  await expect(read()).resolves.toMatchObject({ exists: true });

  await expect(revokeCollaborator(db, authorUid, id, collaboratorUid)).resolves.toBeUndefined();
  expect((await ref.get()).get("collaborators") ?? {}).not.toHaveProperty(collaboratorUid);
  await expect(read()).rejects.toMatchObject({ code: "permission-denied" });
});

it("[REQ-034.a] the library lists shared documents separately from the collaborator's own documents", async () => {
  const shared = await seedDocument(1);
  const own = await seedDocument(2, { ownerId: collaboratorUid });
  await seedDocument(3, { contentState: "public" });
  await seedCollaborator();
  await expect(inviteCollaborator(db, authorUid, shared.id, username, "viewer"))
    .resolves.toMatchObject({ uid: collaboratorUid });
  const client = environment.authenticatedContext(collaboratorUid).firestore() as unknown as Firestore;

  const owned = await listAuthorDocuments(client, collaboratorUid, { pageSize: 10 });
  expect(owned.items.map(({ id }) => id)).toEqual([own.id]);
  await expect(listSharedDocuments(db, collaboratorUid))
    .resolves.toMatchObject([{ document: { id: shared.id, ownerId: authorUid }, role: "viewer" }]);
  await expect(revokeCollaborator(db, authorUid, shared.id, collaboratorUid)).resolves.toBeUndefined();
  await expect(listSharedDocuments(db, collaboratorUid)).resolves.toEqual([]);
});

it("[EC-1] a matching draft token stops opening the document after it becomes public or private", async () => {
  for (const [index, state] of [[1, "public"], [2, "private"]] as const) {
    const { id } = await seedDocument(index);
    const token = await makeDraft(id);
    await expect(readDraftByToken(db, id, token)).resolves.toMatchObject({ document: { id } });

    await expect(transitionDocument(db, authorUid, id, state)).resolves.toMatchObject({ contentState: state });
    await expect(readDraftByToken(db, id, token)).rejects.toMatchObject({ kind: "forbidden" });
  }
});

it("[EC-2] inviting an unknown username fails with not-found without adding a grant", async () => {
  const { id, ref } = await seedDocument(1);
  await expect(inviteCollaborator(db, authorUid, id, "unknown_reader", "commenter"))
    .rejects.toMatchObject({ kind: "not-found" });
  expect((await ref.get()).get("collaborators") ?? {}).toEqual({});
});
