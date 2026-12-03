import { randomUUID } from "node:crypto";
import type { DocumentSnapshot, Firestore, Transaction } from "firebase-admin/firestore";
import { anchorQuote } from "../../packages/core/src/anchor";
import { DbError } from "../../packages/db/src/errors";
import { DocumentSchema, PageSchema, type Page } from "../../packages/types/src/document";
import {
  HighlightColorSchema, HighlightSchema, readerBlockText,
  type HighlightColor, type HighlightInput, type ReaderHighlight,
} from "../../packages/types/src/highlight";

export type { HighlightInput, ReaderHighlight } from "../../packages/types/src/highlight";

function userId(uid: string | null): string {
  if (typeof uid !== "string" || !uid || uid.includes("/")) {
    throw new DbError("Sign in to save reading activity.", "forbidden");
  }
  return uid;
}

function validId(id: string): string {
  if (!DocumentSchema.shape.id.safeParse(id).success) throw new DbError("Invalid reader document ID.", "invalid");
  return id;
}

function canRead(document: DocumentSnapshot, uid: string): boolean {
  if (!document.exists || document.get("deleting")) return false;
  const role = document.get("collaborators")?.[uid];
  return document.get("contentState") === "public" || document.get("ownerId") === uid
    || role === "viewer" || role === "commenter" || role === "editor";
}

function requireReadable(document: DocumentSnapshot, uid: string) {
  if (!document.exists || document.get("deleting")) throw new DbError("Document not found.", "not-found");
  if (!canRead(document, uid)) throw new DbError("Document unavailable.", "forbidden");
}

function getPage(snapshot: DocumentSnapshot, documentId: string): Page | null {
  const page = PageSchema.safeParse(snapshot.data());
  return page.success && page.data.id === snapshot.id && page.data.documentId === documentId ? page.data : null;
}

function textForBlock(page: Page | undefined | null, id: string): string | null {
  const block = page?.content.blocks.find((item) => item.id === id);
  return block?.type === "text" ? readerBlockText(block.content) : null;
}

async function highlightCount(transaction: Transaction, document: DocumentSnapshot): Promise<number> {
  const count = document.get("highlightCount");
  return typeof count === "number" && Number.isSafeInteger(count) && count >= 0
    ? count : (await transaction.get(document.ref.collection("highlights").count())).data().count;
}

export async function saveHighlight(db: Firestore, uid: string | null, input: HighlightInput): Promise<ReaderHighlight> {
  const reader = userId(uid);
  if (!input || typeof input.quote !== "string" || !input.quote.trim() || input.quote.length > 4096
      || typeof input.blockId !== "string" || !input.blockId || input.blockId.length > 256
      || !Number.isSafeInteger(input.startOffset) || input.startOffset < 0
      || !Number.isSafeInteger(input.endOffset) || input.endOffset - input.startOffset !== input.quote.length
      || !HighlightColorSchema.safeParse(input.color).success) {
    throw new DbError("Select a valid passage and highlight colour.", "invalid");
  }
  const { documentId, pageId, blockId, quote, startOffset, endOffset, color } = input;
  const ref = db.collection("documents").doc(validId(documentId));
  const pageRef = ref.collection("pages").doc(validId(pageId));
  return db.runTransaction(async (transaction) => {
    const document = await transaction.get(ref);
    requireReadable(document, reader);
    const text = textForBlock(getPage(await transaction.get(pageRef), documentId), blockId);
    if (text === null || endOffset > text.length || text.slice(startOffset, endOffset) !== quote) {
      throw new DbError("The selected passage has changed. Reload the page of the document.", "invalid");
    }
    const highlight = {
      id: randomUUID(), userId: reader, documentId, pageId, blockId, quote, startOffset, endOffset, color,
      createdAt: new Date().toISOString(),
    };
    const count = await highlightCount(transaction, document);
    transaction.create(ref.collection("highlights").doc(highlight.id), highlight);
    transaction.update(ref, { highlightCount: count + 1, readerManaged: true });
    return { ...highlight, anchor: { startOffset, endOffset } };
  });
}

export async function listHighlights(db: Firestore, uid: string | null, documentId: string): Promise<ReaderHighlight[]> {
  const reader = userId(uid);
  const ref = db.collection("documents").doc(validId(documentId));
  return db.runTransaction(async (transaction) => {
    requireReadable(await transaction.get(ref), reader);
    const snapshots = await transaction.get(ref.collection("highlights").where("userId", "==", reader));
    const highlights = snapshots.docs.flatMap((snapshot) => {
      const parsed = HighlightSchema.safeParse({ ...snapshot.data(), id: snapshot.id, documentId });
      return parsed.success ? [parsed.data] : [];
    });
    const ids = [...new Set(highlights.filter(({ quote }) => quote).map(({ pageId }) => pageId))];
    const pages = ids.length
      ? await transaction.getAll(...ids.map((id) => ref.collection("pages").doc(id)))
      : [];
    const byId = new Map(pages.map((page) => [page.id, getPage(page, documentId)]));
    return highlights.map((highlight) => {
      const page = byId.get(highlight.pageId);
      const textBlocks = page?.content.blocks.filter((block) => block.type === "text");
      const blockId = highlight.blockId ?? (textBlocks?.length === 1 ? textBlocks[0]?.id : undefined);
      const text = blockId ? textForBlock(page, blockId) : null;
      const anchor = text !== null && highlight.quote ? anchorQuote(text, highlight.quote, {
        startOffset: highlight.startOffset, endOffset: highlight.endOffset,
      }) : null;
      return { ...highlight, ...(blockId && { blockId }), anchor };
    }).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  }, { readOnly: true });
}

async function mutateHighlight(
  db: Firestore, uid: string | null, documentId: string, id: string,
  apply: (transaction: Transaction, snapshot: DocumentSnapshot, document: DocumentSnapshot) => void | Promise<void>,
): Promise<void> {
  const reader = userId(uid);
  const document = db.collection("documents").doc(validId(documentId));
  const ref = document.collection("highlights").doc(validId(id));
  await db.runTransaction(async (transaction) => {
    const parent = await transaction.get(document);
    requireReadable(parent, reader);
    const highlight = await transaction.get(ref);
    if (!highlight.exists) throw new DbError("Highlight not found.", "not-found");
    if (highlight.get("userId") !== reader) throw new DbError("Highlight unavailable.", "forbidden");
    await apply(transaction, highlight, parent);
  });
}

export function changeHighlightColor(db: Firestore, uid: string | null, documentId: string, id: string, color: HighlightColor) {
  if (!HighlightColorSchema.safeParse(color).success) throw new DbError("Choose a highlight colour.", "invalid");
  return mutateHighlight(db, uid, documentId, id, (transaction, snapshot) => {
    transaction.update(snapshot.ref, { color });
  });
}

export function removeHighlight(db: Firestore, uid: string | null, documentId: string, id: string) {
  return mutateHighlight(db, uid, documentId, id, async (transaction, snapshot, document) => {
    const count = await highlightCount(transaction, document);
    transaction.delete(snapshot.ref);
    transaction.update(document.ref, { highlightCount: Math.max(0, count - 1), readerManaged: true });
  });
}

function bookmarkRef(db: Firestore, uid: string, documentId: string) {
  return db.collection("users").doc(uid).collection("bookmarks").doc(documentId);
}

export async function setDocumentBookmark(
  db: Firestore, uid: string | null, documentId: string, bookmarked: boolean,
): Promise<{ bookmarked: boolean; bookmarkCount: number }> {
  const reader = userId(uid);
  if (typeof bookmarked !== "boolean") throw new DbError("Choose a bookmark state.", "invalid");
  const ref = db.collection("documents").doc(validId(documentId));
  const bookmark = bookmarkRef(db, reader, documentId);
  return db.runTransaction(async (transaction) => {
    const [document, existing] = await Promise.all([transaction.get(ref), transaction.get(bookmark)]);
    if (bookmarked || !existing.exists) requireReadable(document, reader);
    const count = document.get("bookmarkCount");
    const counted = existing.get("readerCounted") === true;
    let bookmarkCount = Number.isSafeInteger(count) && count >= 0 ? count as number : 0;
    if (bookmarked && !counted) {
      bookmarkCount++;
      transaction.set(bookmark, {
        documentId, readerCounted: true, createdAt: existing.get("createdAt") ?? new Date().toISOString(),
        documentSummary: { id: documentId, title: document.get("title") ?? "", ownerId: document.get("ownerId") },
      });
    } else if (!bookmarked && existing.exists) {
      transaction.delete(bookmark);
      if (counted) bookmarkCount = Math.max(0, bookmarkCount - 1);
    }
    if (document.exists && (bookmarked || counted) && bookmarkCount !== count) {
      transaction.update(ref, { bookmarkCount, readerManaged: true });
    }
    return { bookmarked, bookmarkCount: canRead(document, reader) ? bookmarkCount : 0 };
  });
}

function progressRef(db: Firestore, uid: string, documentId: string) {
  return db.collection("users").doc(uid).collection("progress").doc(documentId);
}

export async function saveReadingProgress(db: Firestore, uid: string | null, documentId: string, pageNumber: number): Promise<void> {
  const reader = userId(uid);
  if (!Number.isSafeInteger(pageNumber) || pageNumber < 1) throw new DbError("Invalid page number.", "invalid");
  const ref = db.collection("documents").doc(validId(documentId));
  await db.runTransaction(async (transaction) => {
    const document = await transaction.get(ref);
    requireReadable(document, reader);
    if (pageNumber > document.get("pageCount")) throw new DbError("Invalid page number.", "invalid");
    transaction.set(progressRef(db, reader, documentId), { pageNumber, updatedAt: new Date().toISOString() });
  });
}

export async function readReadingProgress(db: Firestore, uid: string | null, documentId: string): Promise<number | null> {
  const reader = userId(uid);
  const ref = db.collection("documents").doc(validId(documentId));
  return db.runTransaction(async (transaction) => {
    const document = await transaction.get(ref);
    requireReadable(document, reader);
    const pageNumber = (await transaction.get(progressRef(db, reader, documentId))).get("pageNumber");
    if (!Number.isSafeInteger(pageNumber) || pageNumber < 1) return null;
    const pageCount = document.get("pageCount");
    return Number.isSafeInteger(pageCount) && pageCount > 0 ? Math.min(pageNumber, pageCount) : pageNumber;
  }, { readOnly: true });
}

export async function readReaderState(db: Firestore, uid: string, documentId: string) {
  const [highlights, pageNumber, bookmark] = await Promise.all([
    listHighlights(db, uid, documentId),
    readReadingProgress(db, uid, documentId),
    bookmarkRef(db, userId(uid), validId(documentId)).get(),
  ]);
  return { highlights, pageNumber, bookmarked: bookmark.exists };
}
