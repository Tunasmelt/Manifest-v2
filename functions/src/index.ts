import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall, type FunctionsErrorCode } from "firebase-functions/v2/https";
import type { DocumentCommand } from "../../packages/db/src/documents";
import { DbError, type DbErrorKind } from "../../packages/db/src/errors";
import {
  appendPage, createDocument, deleteDocument, deletePage, reorderPages, savePageBlocks, updateDocumentMetadata,
} from "./documents";

export { onAuthUserCreated } from "./auth";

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
      case "save": return await savePageBlocks(db, uid, data.documentId, data.pageId, data.blocks, data.expectedUpdatedAt);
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
