import { getApp, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { HttpsError, onCall, type FunctionsErrorCode } from "firebase-functions/v2/https";
import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { DocumentSchema, type ContentState } from "../../packages/types/src/document";
import type { DocumentCommand } from "../../packages/db/src/documents";
import type { ReaderActivity } from "../../packages/db/src/highlights";
import type { ReaderInteraction } from "../../packages/db/src/interactions";
import { addComment, deleteComment, listComments, listPolls, setPollVote } from "./counters";
import { DbError, type DbErrorKind } from "../../packages/db/src/errors";
import {
  appendPage, createDocument, deleteDocument, deletePage, reorderPages, updateDocumentMetadata,
} from "./documents";

import { listExplore, searchExplore, type ExploreOptions } from "./discovery";
import { listFollowingFeed } from "./follows";
import { refreshAuthorSearch } from "./search";
import { listSharedDocuments } from "./collaborators";
import { readDocumentForReader, readDraftByToken } from "./drafts";
import { uploadAvatar } from "./avatars";
import { publishScheduledDocuments, transitionDocument } from "./publish";
import { changeHighlightColor, readReaderState, removeHighlight, saveHighlight, saveReadingProgress, setDocumentBookmark } from "./reader";
import { MAX_AVATAR_BYTES, savePageWithImageCleanup } from "./uploads";
import { listWritingSessions } from "./sessions";
import { listStudioDocuments } from "./studio";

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
      case "save": return await savePageWithImageCleanup(
        db, storageBucket(), uid, data.documentId, data.pageId, data.blocks, data.expectedUpdatedAt, data.timeZone,
      );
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

export const readerActivity = onCall<ReaderActivity>(async ({ auth, data }) => {
  if (!auth) throw new HttpsError("unauthenticated", "Sign in to save reading activity.");
  if (!data || typeof data !== "object") throw new HttpsError("invalid-argument", "Invalid reader activity.");
  const db = getFirestore(getApps().find(({ name }) => name === "[DEFAULT]") ?? initializeApp());
  try {
    switch (data.kind) {
      case "state": return await readReaderState(db, auth.uid, data.documentId);
      case "highlight": return await saveHighlight(db, auth.uid, data);
      case "colour": await changeHighlightColor(db, auth.uid, data.documentId, data.highlightId, data.color); return null;
      case "remove": await removeHighlight(db, auth.uid, data.documentId, data.highlightId); return null;
      case "bookmark": return await setDocumentBookmark(db, auth.uid, data.documentId, data.bookmarked);
      case "progress": await saveReadingProgress(db, auth.uid, data.documentId, data.pageNumber); return null;
      default: throw new DbError("Invalid reader activity.", "invalid");
    }
  } catch (error) {
    if (error instanceof DbError) throw new HttpsError(errorCodes[error.kind], error.message);
    throw error;
  }
});

export const readerInteractions = onCall<ReaderInteraction>(async ({ auth, data }) => {
  if (!data || typeof data !== "object") throw new HttpsError("invalid-argument", "Invalid reader interaction.");
  const db = getFirestore(getApps().find(({ name }) => name === "[DEFAULT]") ?? initializeApp());
  try {
    if (data.kind === "listComments") return await listComments(db, data.documentId, data.pageId);
    if (data.kind === "listPolls") return await listPolls(db, data.documentId, auth?.uid);
    if (!auth) throw new HttpsError("unauthenticated", "Sign in to comment or vote.");
    switch (data.kind) {
      case "addComment": return await addComment(db, auth.uid, data);
      case "deleteComment": await deleteComment(db, auth.uid, data.documentId, data.commentId); return null;
      case "setPollVote": return await setPollVote(db, auth.uid, data);
      default: throw new DbError("Invalid reader interaction.", "invalid");
    }
  } catch (error) {
    if (error instanceof DbError) throw new HttpsError(errorCodes[error.kind], error.message);
    throw error;
  }
});

export const authorHome = onCall(async ({ auth }) => {
  if (!auth) throw new HttpsError("unauthenticated", "Sign in to view your writing activity.");
  const db = getFirestore(getApps().find(({ name }) => name === "[DEFAULT]") ?? initializeApp());
  const [documents, sessions] = await Promise.all([
    listStudioDocuments(db, auth.uid),
    listWritingSessions(db, auth.uid),
  ]);
  const archiveCutoff = new Date(Date.now() - 7 * 86_400_000).toISOString();
  return {
    sessions,
    counts: { total: documents.length, public: documents.filter(document => document.contentState === "public").length },
    archive: documents.filter(document => document.createdAt < archiveCutoff)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt)).slice(0, 60)
      .map(document => ({
        id: document.id, title: document.title, format: document.format,
        content_state: document.contentState, word_count: document.wordCount, created_at: document.createdAt,
      })),
  };
});

export const discoverDocuments = onCall<{
  kind: "explore" | "search" | "following";
  query?: string;
  options?: ExploreOptions;
}>(async ({ auth, data }) => {
  if (!data || !["explore", "search", "following"].includes(data.kind)) {
    throw new HttpsError("invalid-argument", "Invalid discovery request.");
  }
  if (data.kind === "following" && !auth) throw new HttpsError("unauthenticated", "Sign in to view your feed.");
  const input = data.options;
  const cursor = input?.cursor;
  if (cursor && (!DocumentSchema.shape.publishedAt.safeParse(cursor.publishedAt).success || !cursor.publishedAt ||
      !DocumentSchema.shape.id.safeParse(cursor.id).success)) {
    throw new HttpsError("invalid-argument", "Invalid discovery cursor.");
  }
  const options: ExploreOptions = {
    pageSize: Number.isInteger(input?.pageSize) ? Math.max(1, Math.min(input!.pageSize, 100)) : 24,
    ...(cursor && { cursor }),
    ...(typeof input?.mood === "string" && input.mood.length <= 40 && { mood: input.mood }),
    ...(input?.readTime && ["short", "medium", "long"].includes(input.readTime) && { readTime: input.readTime }),
    ...(typeof input?.ownerId === "string" && input.ownerId.length <= 128 && { ownerId: input.ownerId }),
    ...(input?.format && DocumentSchema.shape.format.safeParse(input.format).success && { format: input.format }),
    ...(input?.publishedAfter && DocumentSchema.shape.publishedAt.safeParse(input.publishedAfter).success &&
      { publishedAfter: input.publishedAfter }),
  };
  const db = getFirestore(getApps().find(({ name }) => name === "[DEFAULT]") ?? initializeApp());
  if (data.kind === "following") return { items: await listFollowingFeed(db, auth!.uid, options.pageSize), nextCursor: null };
  if (data.kind === "search") {
    if (typeof data.query !== "string") throw new HttpsError("invalid-argument", "Invalid search term.");
    return searchExplore(db, data.query.slice(0, 200), options);
  }
  return listExplore(db, options);
});

export const refreshPublicAuthor = onDocumentUpdated("users/{uid}", async (event) => {
  const before = event.data?.before;
  const after = event.data?.after;
  if (!before || !after ||
      ["username", "displayName", "avatarUrl"].every((field) => before.get(field) === after.get(field))) return;
  await refreshAuthorSearch(after.ref.firestore, event.params.uid);
});
