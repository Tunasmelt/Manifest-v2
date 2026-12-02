import { FieldPath, FieldValue, type DocumentSnapshot, type Firestore } from "firebase-admin/firestore";
import { DbError } from "../../packages/db/src/errors";
import { DocumentSchema, type Document } from "../../packages/types/src/document";
import { draftAccessRef, migrateInlineDraftToken, withoutDraftToken } from "./drafts";

export type CollaboratorRole = NonNullable<Document["collaborators"]>[string];

export interface Collaborator {
  uid: string;
  username: string;
  role: CollaboratorRole;
}

const roles = new Set(["viewer", "commenter", "editor"]);

function isRole(value: unknown): value is CollaboratorRole {
  return typeof value === "string" && roles.has(value);
}

function validUid(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 128 && !value.includes("/");
}

function authorDocument(db: Firestore, uid: string, documentId: string) {
  if (!validUid(uid)) throw new DbError("Sign in to manage collaborators.", "forbidden");
  if (!DocumentSchema.shape.id.safeParse(documentId).success) throw new DbError("Document not found.", "not-found");
  return db.collection("documents").doc(documentId);
}

function requireAuthor(document: DocumentSnapshot, authorUid: string) {
  if (!document.exists || document.get("deleting")) throw new DbError("Document not found.", "not-found");
  if (document.get("ownerId") !== authorUid) throw new DbError("Only the author can manage collaborators.", "forbidden");
}

function library(db: Firestore, uid: string) {
  return db.collection("users").doc(uid).collection("sharedDocuments");
}

export async function inviteCollaborator(
  db: Firestore, authorUid: string, documentId: string, username: string, role: CollaboratorRole,
): Promise<Collaborator> {
  const ref = authorDocument(db, authorUid, documentId);
  if (typeof username !== "string" || !isRole(role)) throw new DbError("Choose a username and role.", "invalid");
  const name = username.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,30}$/.test(name)) throw new DbError("Choose a valid username.", "invalid");
  return db.runTransaction(async (transaction) => {
    const document = await transaction.get(ref);
    requireAuthor(document, authorUid);
    const reservation = await transaction.get(db.collection("usernames").doc(name));
    const uid = reservation.get("uid");
    if (!validUid(uid)) throw new DbError("Username not found.", "not-found");
    if (uid === authorUid) throw new DbError("You already own this document.", "invalid");
    const profile = await transaction.get(db.collection("users").doc(uid));
    if (!profile.exists || profile.get("username") !== name) throw new DbError("Username not found.", "not-found");
    if (document.get("draftToken") !== undefined) {
      const access = await transaction.get(draftAccessRef(ref));
      migrateInlineDraftToken(transaction, document, access);
    }
    transaction.update(ref, new FieldPath("collaborators", uid), role, "sharingManaged", true);
    transaction.set(library(db, uid).doc(documentId), { documentId });
    return { uid, username: name, role };
  });
}

export async function revokeCollaborator(
  db: Firestore, authorUid: string, documentId: string, collaboratorUid: string,
): Promise<void> {
  const ref = authorDocument(db, authorUid, documentId);
  if (!validUid(collaboratorUid)) throw new DbError("Invalid collaborator.", "invalid");
  await db.runTransaction(async (transaction) => {
    requireAuthor(await transaction.get(ref), authorUid);
    transaction.update(ref, new FieldPath("collaborators", collaboratorUid), FieldValue.delete(), "sharingManaged", true);
    transaction.delete(library(db, collaboratorUid).doc(documentId));
  });
}

export async function listCollaborators(db: Firestore, authorUid: string, documentId: string): Promise<Collaborator[]> {
  const ref = authorDocument(db, authorUid, documentId);
  return db.runTransaction(async (transaction) => {
    const document = await transaction.get(ref);
    requireAuthor(document, authorUid);
    const grants = Object.entries(document.get("collaborators") ?? {})
      .filter((entry): entry is [string, CollaboratorRole] => validUid(entry[0]) && isRole(entry[1]));
    if (!grants.length) return [];
    const profiles = await transaction.getAll(...grants.map(([uid]) => db.collection("users").doc(uid)));
    return grants.map(([uid, role], index) => ({ uid, role, username: profiles[index]?.get("username") ?? uid }));
  }, { readOnly: true });
}

export async function listSharedDocuments(
  db: Firestore, uid: string,
): Promise<{ document: Omit<Document, "draftToken">; role: CollaboratorRole }[]> {
  if (!validUid(uid)) throw new DbError("Sign in to view shared documents.", "forbidden");
  return db.runTransaction(async (transaction) => {
    const pointers = await transaction.get(library(db, uid));
    const refs = pointers.docs.flatMap(({ id }) => DocumentSchema.shape.id.safeParse(id).success
      ? [db.collection("documents").doc(id)] : []);
    if (!refs.length) return [];
    const snapshots = await transaction.getAll(...refs);
    return snapshots.flatMap((snapshot) => {
      const parsed = DocumentSchema.safeParse(snapshot.data());
      if (!parsed.success || parsed.data.id !== snapshot.id || parsed.data.ownerId === uid || snapshot.get("deleting")) return [];
      const role = Object.hasOwn(parsed.data.collaborators ?? {}, uid) ? parsed.data.collaborators?.[uid] : undefined;
      return isRole(role) ? [{ document: withoutDraftToken(parsed.data), role }] : [];
    }).sort((a, b) => b.document.updatedAt.localeCompare(a.document.updatedAt) || a.document.id.localeCompare(b.document.id));
  }, { readOnly: true });
}
