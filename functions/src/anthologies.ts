import type { Firestore } from "firebase-admin/firestore";
import { DbError } from "../../packages/db/src/errors";
import type { ContentState, Document } from "../../packages/types/src/document";

export interface AnthologyEntry {
  documentId: string;
  position: number;
  chapterTitle?: string;
  chapterNote?: string;
}

export interface Anthology {
  id: string;
  ownerId: string;
  title: string;
  tagline?: string;
  coverImageUrl?: string;
  contentState: ContentState;
  createdAt: string;
  updatedAt: string;
  entries: AnthologyEntry[];
}

export type VisibleAnthology = Omit<Anthology, "entries"> & {
  entries: (AnthologyEntry & {
    document: Pick<Document, "id" | "title" | "format" | "wordCount" | "pageCount" | "readTimeMinutes" | "contentState" | "authorSummary" | "coverImageUrl">;
  })[];
};

function pending(): never {
  throw new DbError("Anthologies are pending.", "unknown");
}

export async function createAnthology(_db: Firestore, _uid: string, _input: { title: string; tagline?: string }): Promise<Anthology> { pending(); }
export async function updateAnthology(_db: Firestore, _uid: string, _id: string, _input: { title?: string; tagline?: string | null }): Promise<void> { pending(); }
export async function deleteAnthology(_db: Firestore, _uid: string, _id: string): Promise<void> { pending(); }
export async function setAnthologyState(_db: Firestore, _uid: string, _id: string, _state: ContentState): Promise<void> { pending(); }
export async function addAnthologyEntry(_db: Firestore, _uid: string, _anthologyId: string, _documentId: string, _position?: number): Promise<void> { pending(); }
export async function reorderAnthologyEntries(_db: Firestore, _uid: string, _anthologyId: string, _orderedDocumentIds: string[]): Promise<void> { pending(); }
export async function updateAnthologyEntry(_db: Firestore, _uid: string, _anthologyId: string, _documentId: string, _input: { chapterTitle: string | null; chapterNote: string | null }): Promise<void> { pending(); }
export async function removeAnthologyEntry(_db: Firestore, _uid: string, _anthologyId: string, _documentId: string): Promise<void> { pending(); }
export async function readAnthology(_db: Firestore, _anthologyId: string, _uid?: string): Promise<VisibleAnthology> { pending(); }
