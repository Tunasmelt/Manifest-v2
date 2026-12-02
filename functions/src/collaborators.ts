import type { Firestore } from "firebase-admin/firestore";
import type { Document } from "../../packages/types/src/document";
import { DbError } from "../../packages/db/src/errors";

export type CollaboratorRole = NonNullable<Document["collaborators"]>[string];

export async function inviteCollaborator(
  _db: Firestore, _authorUid: string, _documentId: string, _username: string, _role: CollaboratorRole,
): Promise<{ uid: string; username: string; role: CollaboratorRole }> {
  throw new DbError("Inviting collaborators is unimplemented.", "unknown");
}

export async function revokeCollaborator(
  _db: Firestore, _authorUid: string, _documentId: string, _collaboratorUid: string,
): Promise<void> {
  throw new DbError("Revoking collaborators is unimplemented.", "unknown");
}

export async function listSharedDocuments(
  _db: Firestore, _uid: string,
): Promise<{ document: Omit<Document, "draftToken">; role: CollaboratorRole }[]> {
  throw new DbError("The shared library is unimplemented.", "unknown");
}
