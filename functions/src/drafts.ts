import type { Firestore } from "firebase-admin/firestore";
import type { Document, Page } from "../../packages/types/src/document";
import { DbError } from "../../packages/db/src/errors";

interface ReaderDocument {
  document: Omit<Document, "draftToken">;
  pages: Page[];
}

export async function readDraftToken(_db: Firestore, _authorUid: string, _documentId: string): Promise<string | null> {
  throw new DbError("Draft token access is unimplemented.", "unknown");
}

export async function readDraftByToken(_db: Firestore, _documentId: string, _token: string): Promise<ReaderDocument> {
  throw new DbError("Draft link access is unimplemented.", "unknown");
}

export async function readDocumentForReader(_db: Firestore, _documentId: string, _uid?: string): Promise<ReaderDocument> {
  throw new DbError("Reader access is unimplemented.", "unknown");
}
