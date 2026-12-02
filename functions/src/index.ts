import { getApp, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { HttpsError, onCall, type FunctionsErrorCode } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { DocumentSchema, type ContentState } from "../../packages/types/src/document";
import type { DocumentCommand } from "../../packages/db/src/documents";
import { DbError, type DbErrorKind } from "../../packages/db/src/errors";
import {
  appendPage, createDocument, deleteDocument, deletePage, reorderPages, updateDocumentMetadata,
} from "./documents";

import { listSharedDocuments } from "./collaborators";
import { readDocumentForReader, readDraftByToken } from "./drafts";
import { uploadAvatar } from "./avatars";
import { publishScheduledDocuments, transitionDocument } from "./publish";
import { MAX_AVATAR_BYTES, savePageWithImageCleanup } from "./uploads";

export { onAuthUserCreated } from "./auth";

function storageBucket() {
  const app = getApp();
  const projectId = app.options.projectId ?? process.env.GCLOUD_PROJECT;
  const emulated = Boolean(process.env.FIREBASE_STORAGE_EMULATOR_HOST);
  const bucket = process.env.FIREBASE_STORAGE_BUCKET ?? app.options.storageBucket
    ?? (emulated && projectId?.startsWith("demo-") ? projectId + ".appspot.com" : undefined);
  return bucket ? getStorage(app).bucket(bucket) : undefined;
}

const errorCodes: Record<DbErrorKind, FunctionsErrorCode> = {
  "not-found": "not-found",
  forbidden: "permission-denied",
  conflict: "aborted",
  network: "unavailable",
  invalid: "invalid-argument",
  unknown: "internal",
};

export const editDocument = onCall<DocumentCommand>(async ({ auth, data }) => {
  if (!auth) throw new HttpsError("unauthenticated", "Sign in to edit documents.");
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new HttpsError("invalid-argument", "Invalid editor command.");
  }
  const db = getFirestore(getApps().find(({ name }) => name === "[DEFAULT]") ?? initializeApp());
  const uid = auth.uid;
  try {
    switch (data.kind) {
      case "create": return await createDocument(db, uid, data);
      case "metadata": await updateDocumentMetadata(db, uid, data.documentId, data); return null;
      case "save": return await savePageWithImageCleanup(db, storageBucket(), uid, data.documentId, data.pageId, data.blocks, data.expectedUpdatedAt);
      case "append": return await appendPage(db, uid, data.documentId);
      case "reorder": await reorderPages(db, uid, data.documentId, data.pageIds); return null;
      case "deletePage": await deletePage(db, uid, data.documentId, data.pageId); return null;
      case "deleteDocument": await deleteDocument(db, uid, data.documentId); return null;
      default: throw new DbError("Unknown editor command.", "invalid");
    }
  } catch (error) {
    if (error instanceof DbError) throw new HttpsError(errorCodes[error.kind], error.message);
    throw error;
  }
});

export const setProfileAvatar = onCall<{ base64?: unknown }>(async ({ auth, data }) => {
  if (!auth) throw new HttpsError("unauthenticated", "Sign in to upload an avatar.");
  const base64 = data?.base64;
  if (typeof base64 !== "string" || !base64.length || base64.length > Math.ceil(MAX_AVATAR_BYTES / 3) * 4 ||
      base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new HttpsError("invalid-argument", "Choose a valid image of 5 MB or smaller.");
  }
  const db = getFirestore(getApps().find(({ name }) => name === "[DEFAULT]") ?? initializeApp());
  const bucket = storageBucket();
  if (!bucket) throw new HttpsError("unavailable", "Image storage is unavailable.");
  try {
    return await uploadAvatar(db, bucket, auth.uid, Buffer.from(base64, "base64"));
  } catch (error) {
    if (error instanceof DbError) throw new HttpsError(errorCodes[error.kind], error.message);
    throw error;
  }
});

export const changePublication = onCall<{ documentId: string; nextState: ContentState }>(async ({ auth, data }) => {
  if (!auth) throw new HttpsError("unauthenticated", "Sign in to publish.");
  const db = getFirestore(getApps().find(({ name }) => name === "[DEFAULT]") ?? initializeApp());
  try {
    return await transitionDocument(db, auth.uid, data?.documentId, data?.nextState);
  } catch (error) {
    if (error instanceof DbError) throw new HttpsError(errorCodes[error.kind], error.message);
    throw error;
  }
});

export const scheduledPublish = onSchedule("* * * * *", async () => {
  const db = getFirestore(getApps().find(({ name }) => name === "[DEFAULT]") ?? initializeApp());
  await publishScheduledDocuments(db);
});

export const openReaderDocument = onCall<{ documentId: string; token?: string }>(async ({ auth, data }) => {
  if (!DocumentSchema.shape.id.safeParse(data?.documentId).success || (data.token !== undefined && typeof data.token !== "string")) {
    throw new HttpsError("invalid-argument", "Invalid document link.");
  }
  const db = getFirestore(getApps().find(({ name }) => name === "[DEFAULT]") ?? initializeApp());
  try {
    if (data.token === undefined) return await readDocumentForReader(db, data.documentId, auth?.uid);
    if (!(await db.collection("documents").doc(data.documentId).get()).exists) {
      throw new DbError("Document not found.", "not-found");
    }
    return await readDraftByToken(db, data.documentId, data.token);
  } catch (error) {
    if (error instanceof DbError) throw new HttpsError(errorCodes[error.kind], error.message);
    throw error;
  }
});

export const viewSharedDocuments = onCall(async ({ auth }) => {
  if (!auth) throw new HttpsError("unauthenticated", "Sign in to view shared documents.");
  const db = getFirestore(getApps().find(({ name }) => name === "[DEFAULT]") ?? initializeApp());
  return await listSharedDocuments(db, auth.uid);
});
