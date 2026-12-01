import type { Firestore } from "firebase-admin/firestore";
import type { CanvasFormat, Document, Page, TypographyPreset } from "../../packages/types/src/document";

function stub(): never {
  throw new Error("FEAT-005 document operation stub");
}

export async function createDocument(
  _db: Firestore, _uid: string,
  _input: { format: CanvasFormat; typographyPreset: TypographyPreset; title?: string },
): Promise<{ document: Document; page: Page }> { return stub(); }

export async function changeDocumentFormat(
  _db: Firestore, _uid: string, _documentId: string, _format: CanvasFormat,
): Promise<void> { return stub(); }

export async function savePageBlocks(
  _db: Firestore, _uid: string, _documentId: string, _pageId: string, _blocks: unknown,
  _expectedUpdatedAt?: string,
): Promise<Page> { return stub(); }

export async function appendPage(
  _db: Firestore, _uid: string, _documentId: string,
): Promise<Page> { return stub(); }

export async function reorderPages(
  _db: Firestore, _uid: string, _documentId: string, _pageIds: string[],
): Promise<void> { return stub(); }

export async function deletePage(
  _db: Firestore, _uid: string, _documentId: string, _pageId: string,
): Promise<void> { return stub(); }

export async function deleteDocument(
  _db: Firestore, _uid: string, _documentId: string,
): Promise<void> { return stub(); }
