// Neon access policy (FEAT-003, ADR-008). Pure: no database, no network.
import type { ContentState, Document } from "../../packages/types/src/document";

export type CollaboratorRole = NonNullable<Document["collaborators"]>[string];

export interface AccessDocument {
  ownerId: string;
  contentState: ContentState;
  collaborators?: Record<string, CollaboratorRole>;
}

export interface DocumentAccess {
  read: boolean;
  comment: boolean;
  write: boolean;
  manage: boolean;
}

export type Decision = { ok: true } | { ok: false; reason: string };

const ALLOW: Decision = { ok: true };
const deny = (reason: string): Decision => ({ ok: false, reason });
const hasOwn = (record: object, key: string) => Object.prototype.hasOwnProperty.call(record, key);
const signedIn = (uid: string | null | undefined): uid is string => typeof uid === "string" && uid.length > 0;

export function documentAccess(document: AccessDocument, uid: string | null): DocumentAccess {
  if (signedIn(uid) && document.ownerId === uid) return { read: true, comment: true, write: true, manage: true };
  const collaborators = document.collaborators ?? {};
  const role = signedIn(uid) && hasOwn(collaborators, uid) ? collaborators[uid] : undefined;
  if (role === "editor") return { read: true, comment: true, write: true, manage: false };
  if (role === "commenter") return { read: true, comment: true, write: false, manage: false };
  if (role === "viewer") return { read: true, comment: false, write: false, manage: false };
  return { read: document.contentState === "public", comment: false, write: false, manage: false };
}

function sameCollaborators(left: AccessDocument["collaborators"], right: AccessDocument["collaborators"]): boolean {
  const a = Object.entries(left ?? {});
  const b = right ?? {};
  return a.length === Object.keys(b).length && a.every(([id, role]) => hasOwn(b, id) && b[id] === role);
}

export function documentChangeAllowed(before: AccessDocument, after: AccessDocument, uid: string | null): Decision {
  const access = documentAccess(before, uid);
  if (!access.write) return deny("You cannot change this document.");
  if (after.ownerId !== before.ownerId) return deny("A document's owner cannot change.");
  const collaboratorsChanged = !sameCollaborators(before.collaborators, after.collaborators);
  const stateChanged = after.contentState !== before.contentState;
  if ((collaboratorsChanged || stateChanged) && !access.manage) {
    return deny("Only the owner can change collaborators or content state.");
  }
  if (before.contentState === "private" && after.contentState === "public") {
    return deny("Move a private document to draft before making it public.");
  }
  return ALLOW;
}

export function ownRecordAccess(recordUserId: string, uid: string | null): Decision {
  return signedIn(uid) && recordUserId === uid ? ALLOW : deny("You can only use your own records.");
}

export function writingSessionChangeAllowed(previous: number, next: number): Decision {
  if (!Number.isSafeInteger(next) || next < 0) return deny("Word count must be a nonnegative integer.");
  return next >= previous ? ALLOW : deny("Word count cannot decrease.");
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);
const UPLOAD_FOLDERS = new Set(["document-images", "avatars"]);

export function storageUploadAllowed(
  file: { path: string; contentType: string; size: number },
  uid: string | null,
): Decision {
  if (!signedIn(uid)) return deny("Sign in to upload.");
  const [folder, owner, name, ...rest] = file.path.split("/");
  if (!UPLOAD_FOLDERS.has(folder) || rest.length > 0 || !name || name === "." || name === "..") {
    return deny("Upload into document-images/{uid}/ or avatars/{uid}/.");
  }
  if (owner !== uid) return deny("You can only upload into your own folder.");
  if (!Number.isSafeInteger(file.size) || file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    return deny("Uploads must be between 1 byte and 10 MiB.");
  }
  if (!IMAGE_TYPES.has(file.contentType)) return deny("Upload a JPEG, PNG, GIF or WebP image.");
  return ALLOW;
}
