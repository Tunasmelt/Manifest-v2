import { randomUUID } from "node:crypto";
import type { DocumentReference, Firestore, Transaction } from "firebase-admin/firestore";
import { countWords, estimateReadMinutes } from "../../packages/core/src";
import { DbError } from "../../packages/db/src/errors";
import {
  CanvasContentSchema, CanvasFormatSchema, DocumentSchema, PageSchema, TypographyPresetSchema,
  type CanvasContent, type CanvasFormat, type Document, type Page, type TypographyPreset,
} from "../../packages/types/src/document";

import { authorSummary, searchTokens } from "./search";
import { removeDocumentFromAnthologies } from "./anthologies";
import { recordWritingWords, writingDate } from "./sessions";
import { ProfileSchema } from "../../packages/types/src/profile";

type Schema<T> = { safeParse(value: unknown): { success: true; data: T } | { success: false } };
type DocumentRef = DocumentReference;

function validated<T>(schema: Schema<T>, value: unknown, message: string): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new DbError(message, "invalid");
  return result.data;
}

function id(value: unknown): string {
  return validated(DocumentSchema.shape.id, value, "Invalid document or page ID.");
}

function actor(uid: unknown): asserts uid is string {
  if (typeof uid !== "string" || !uid.trim()) throw new DbError("Sign in to edit documents.", "forbidden");
}

function title(value: unknown): string {
  if (value === undefined) return "Untitled";
  const parsed = validated(DocumentSchema.shape.title, value, "Invalid document title.").trim();
  return parsed || "Untitled";
}

function revision(previous?: string): string {
  return new Date(Math.max(Date.now(), previous ? Date.parse(previous) + 1 : 0)).toISOString();
}

function documentRef(db: Firestore, uid: string, documentId: string): DocumentRef {
  actor(uid);
  return db.collection("documents").doc(id(documentId));
}

async function editableDocument(transaction: Transaction, ref: DocumentRef, uid: string): Promise<Document> {
  const snapshot = await transaction.get(ref);
  if (!snapshot.exists) throw new DbError("Document not found.", "not-found");
  if (snapshot.get("ownerId") !== uid && snapshot.get("collaborators")?.[uid] !== "editor") {
    throw new DbError("You cannot edit this document.", "forbidden");
  }
  if (snapshot.get("deleting")) throw new DbError("This document is being deleted.", "conflict");
  return validated(DocumentSchema, snapshot.data(), "Invalid stored document.");
}

async function readPages(transaction: Transaction, ref: DocumentRef): Promise<Page[]> {
  const snapshot = await transaction.get(ref.collection("pages"));
  return snapshot.docs.map((record) => {
    const page = validated(PageSchema, record.data(), "Invalid stored page.");
    if (page.id !== record.id || page.documentId !== ref.id) throw new DbError("Invalid stored page identity.", "invalid");
    return page;
  }).sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
}

function saveDocumentTotals(transaction: Transaction, ref: DocumentRef, document: Document, pages: Page[], updatedAt: string): void {
  const wordCount = pages.reduce((total, page) => total + countWords(page.content.blocks), 0);
  transaction.update(ref, {
    wordCount,
    pageCount: pages.length,
    readTimeMinutes: estimateReadMinutes(wordCount, document.typographyPreset),
    updatedAt,
  });
}

function blankPage(documentId: string, position: number, updatedAt: string): Page {
  return { id: randomUUID(), documentId, position, content: { blocks: [] }, createdAt: updatedAt, updatedAt };
}

export async function createDocument(
  db: Firestore, uid: string,
  input: { format: CanvasFormat; typographyPreset: TypographyPreset; title?: string },
): Promise<{ document: Document; page: Page }> {
  actor(uid);
  if (!input || typeof input !== "object") throw new DbError("Invalid document options.", "invalid");
  const format = validated(CanvasFormatSchema, input.format, "Invalid document format.");
  const typographyPreset = validated(TypographyPresetSchema, input.typographyPreset, "Invalid typography preset.");
  const now = revision();
  const document: Document = {
    id: randomUUID(),
    ownerId: uid,
    title: title(input.title),
    format,
    typographyPreset,
    contentState: "private",
    wordCount: 0,
    pageCount: 1,
    readTimeMinutes: 0,
    createdAt: now,
    updatedAt: now,
  };
  const page = blankPage(document.id, 0, now);
  const ref = db.collection("documents").doc(document.id);
  await db.runTransaction(async (transaction) => {
    const profile = ProfileSchema.safeParse((await transaction.get(db.collection("users").doc(uid))).data());
    if (profile.success) {
      const { username, displayName, avatarUrl } = profile.data;
      document.authorSummary = { username, displayName, ...(avatarUrl && { avatarUrl }) };
    } else {
      delete document.authorSummary;
    }
    transaction.create(ref, { ...document, publishingManaged: true });
    transaction.create(ref.collection("pages").doc(page.id), page);
  });
  return { document, page };
}

export async function readEditableDocument(db: Firestore, uid: string, documentId: string): Promise<{ document: Document; pages: Page[] }> {
  const ref = documentRef(db, uid, documentId);
  return db.runTransaction(async (transaction) => {
    const document = await editableDocument(transaction, ref, uid);
    return { document, pages: await readPages(transaction, ref) };
  }, { readOnly: true });
}

export async function updateDocumentMetadata(
  db: Firestore, uid: string, documentId: string,
  input: { title?: string; typographyPreset?: TypographyPreset },
): Promise<void> {
  const ref = documentRef(db, uid, documentId);
  const updates: { title?: string; typographyPreset?: TypographyPreset } = {};
  if (input.title !== undefined) updates.title = title(input.title);
  if (input.typographyPreset !== undefined) {
    updates.typographyPreset = validated(TypographyPresetSchema, input.typographyPreset, "Invalid typography preset.");
  }
  if (!Object.keys(updates).length) throw new DbError("Supply a title or typography preset.", "invalid");
  await db.runTransaction(async (transaction) => {
    const document = await editableDocument(transaction, ref, uid);
    const updateSearch = document.contentState === "public" && updates.title !== undefined;
    const profile = updateSearch ? await transaction.get(db.collection("users").doc(document.ownerId)) : null;
    const summary = (profile && authorSummary(profile)) ?? document.authorSummary;
    transaction.update(ref, {
      ...updates,
      ...(updateSearch && {
        ...(summary && { authorSummary: summary }),
        searchTokens: searchTokens({ ...document, title: updates.title!, authorSummary: summary }),
      }),
      readTimeMinutes: estimateReadMinutes(document.wordCount, updates.typographyPreset ?? document.typographyPreset),
      updatedAt: revision(document.updatedAt),
    });
  });
}

export async function changeDocumentFormat(db: Firestore, uid: string, documentId: string, format: CanvasFormat): Promise<void> {
  const ref = documentRef(db, uid, documentId);
  const validFormat = validated(CanvasFormatSchema, format, "Invalid document format.");
  await db.runTransaction(async (transaction) => {
    const document = await editableDocument(transaction, ref, uid);
    if (document.ownerId !== uid) throw new DbError("Only the author can change the format.", "forbidden");
    if (document.format === validFormat) return;
    const pages = await transaction.get(ref.collection("pages").limit(1));
    if (!pages.empty) throw new DbError("The format is fixed once a document has pages.", "conflict");
    transaction.update(ref, { format: validFormat, updatedAt: revision(document.updatedAt) });
  });
}

export async function savePageBlocks(
  db: Firestore, uid: string, documentId: string, pageId: string, blocks: unknown, expectedUpdatedAt?: string,
  beforeWrite?: (document: Document, original: Page, content: CanvasContent) => Promise<void>,
  writing?: { timeZone?: string; now?: Date },
): Promise<Page> {
  actor(uid);
  const content = validated(CanvasContentSchema, { blocks }, "Invalid page blocks.");
  const validPageId = id(pageId);
  const ref = documentRef(db, uid, documentId);
  if (expectedUpdatedAt !== undefined) validated(PageSchema.shape.updatedAt, expectedUpdatedAt, "Invalid page revision.");
  const date = writingDate(writing?.now ?? new Date(), writing?.timeZone === undefined ? "UTC" : writing.timeZone);
  return db.runTransaction(async (transaction) => {
    const document = await editableDocument(transaction, ref, uid);
    const pages = await readPages(transaction, ref);
    const index = pages.findIndex(({ id }) => id === validPageId);
    const original = pages[index];
    if (!original) throw new DbError("Page not found.", "not-found");
    if (expectedUpdatedAt !== undefined && expectedUpdatedAt !== original.updatedAt) {
      throw new DbError("This page changed since it was loaded.", "conflict");
    }
    await beforeWrite?.(document, original, content);
    const updatedAt = revision(original.updatedAt > document.updatedAt ? original.updatedAt : document.updatedAt);
    const page = { ...original, content, updatedAt };
    pages[index] = page;
    transaction.update(ref.collection("pages").doc(validPageId), { content, updatedAt });
    saveDocumentTotals(transaction, ref, document, pages, updatedAt);
    recordWritingWords(transaction, db, uid, date, countWords(content.blocks) - countWords(original.content.blocks));
    return page;
  });
}

export async function appendPage(db: Firestore, uid: string, documentId: string): Promise<Page> {
  const ref = documentRef(db, uid, documentId);
  return db.runTransaction(async (transaction) => {
    const document = await editableDocument(transaction, ref, uid);
    const pages = await readPages(transaction, ref);
    const position = (pages.at(-1)?.position ?? -1) + 1;
    const updatedAt = revision(document.updatedAt);
    const page = blankPage(document.id, position, updatedAt);
    transaction.create(ref.collection("pages").doc(page.id), page);
    saveDocumentTotals(transaction, ref, document, [...pages, page], updatedAt);
    return page;
  });
}

export async function reorderPages(db: Firestore, uid: string, documentId: string, pageIds: string[]): Promise<void> {
  actor(uid);
  if (!Array.isArray(pageIds) || pageIds.length === 0 || new Set(pageIds).size !== pageIds.length) {
    throw new DbError("Provide every page exactly once.", "invalid");
  }
  const ids = pageIds.map(id);
  const ref = documentRef(db, uid, documentId);
  await db.runTransaction(async (transaction) => {
    const document = await editableDocument(transaction, ref, uid);
    const pages = await readPages(transaction, ref);
    const byId = new Map(pages.map((page) => [page.id, page]));
    if (ids.length !== pages.length || ids.some((pageId) => !byId.has(pageId))) {
      throw new DbError("The document's page list changed. Reload it and try again.", "conflict");
    }
    ids.forEach((pageId, position) => {
      if (byId.get(pageId)?.position !== position) {
        transaction.update(ref.collection("pages").doc(pageId), { position });
      }
    });
    transaction.update(ref, { updatedAt: revision(document.updatedAt) });
  });
}

export async function deletePage(db: Firestore, uid: string, documentId: string, pageId: string): Promise<void> {
  const ref = documentRef(db, uid, documentId);
  const validPageId = id(pageId);
  await db.runTransaction(async (transaction) => {
    const document = await editableDocument(transaction, ref, uid);
    const pages = await readPages(transaction, ref);
    const remaining = pages.filter(({ id }) => id !== validPageId);
    if (remaining.length === pages.length) throw new DbError("Page not found.", "not-found");
    if (!remaining.length) throw new DbError("A document must keep at least one page.", "conflict");
    transaction.delete(ref.collection("pages").doc(validPageId));
    remaining.forEach((page, position) => {
      if (page.position !== position) transaction.update(ref.collection("pages").doc(page.id), { position });
    });
    saveDocumentTotals(transaction, ref, document, remaining, revision(document.updatedAt));
  });
}

export async function deleteDocument(db: Firestore, uid: string, documentId: string): Promise<void> {
  const ref = documentRef(db, uid, documentId);
  const marker = await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) throw new DbError("Document not found.", "not-found");
    if (snapshot.get("ownerId") !== uid) throw new DbError("Only the author can delete this document.", "forbidden");
    const current = snapshot.get("deleting");
    if (typeof current === "string") return current;
    const marker = randomUUID();
    transaction.update(ref, { deleting: marker });
    return marker;
  });
  await removeDocumentFromAnthologies(db, uid, documentId);
  await Promise.all((await ref.listCollections()).map((collection) => db.recursiveDelete(collection)));
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (snapshot.get("deleting") === marker) transaction.delete(ref);
  });
}
