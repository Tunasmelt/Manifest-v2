import type { Firestore } from "firebase-admin/firestore";
import type { HighlightColor } from "../../packages/types/src/highlight";
import type { HighlightAnchor } from "../../packages/core/src/anchor";
import { DbError } from "../../packages/db/src/errors";

export interface HighlightInput extends HighlightAnchor {
  documentId: string;
  pageId: string;
  blockId: string;
  quote: string;
  color: HighlightColor;
}

export interface ReaderHighlight extends HighlightInput {
  id: string;
  userId: string;
  createdAt: string;
}

function unimplemented(): never {
  throw new DbError("Reader operations are unimplemented.", "unknown");
}

export async function saveHighlight(_db: Firestore, _uid: string | null, _input: HighlightInput): Promise<ReaderHighlight> {
  unimplemented();
}

export async function listHighlights(
  _db: Firestore, _uid: string | null, _documentId: string,
): Promise<(ReaderHighlight & { anchor: HighlightAnchor | null })[]> {
  unimplemented();
}

export async function setDocumentBookmark(
  _db: Firestore, _uid: string | null, _documentId: string, _bookmarked: boolean,
): Promise<{ bookmarked: boolean; bookmarkCount: number }> {
  unimplemented();
}

export async function saveReadingProgress(_db: Firestore, _uid: string | null, _documentId: string, _pageNumber: number): Promise<void> {
  unimplemented();
}

export async function readReadingProgress(_db: Firestore, _uid: string | null, _documentId: string): Promise<number | null> {
  unimplemented();
}
