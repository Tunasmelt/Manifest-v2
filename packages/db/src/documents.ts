import { collection, doc, query, where, type Firestore } from "firebase/firestore";
import { httpsCallable, type Functions } from "firebase/functions";
import { DocumentSchema, type CanvasFormat, type Document, type Page, type TypographyPreset } from "@manifest/types";
import { readRecord } from "./client";
import { DbError } from "./errors";
import { pageRecordsBy } from "./paginate";

export interface DocumentCursor {
  updatedAt: string;
  id: string;
}

export function readDocument(db: Firestore, documentId: string): Promise<Document> {
  return readRecord(doc(db, "documents", documentId), DocumentSchema);
}

export async function listAuthorDocuments(
  db: Firestore,
  ownerId: string,
  { pageSize, cursor }: { pageSize: number; cursor?: DocumentCursor | null },
): Promise<{ items: Document[]; nextCursor: DocumentCursor | null }> {
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize === Number.MAX_SAFE_INTEGER || !ownerId) {
    throw new DbError("Supply an author and a positive page size.", "invalid");
  }
  if (cursor && (!DocumentSchema.shape.id.safeParse(cursor.id).success || !DocumentSchema.shape.updatedAt.safeParse(cursor.updatedAt).success)) {
    throw new DbError("Invalid document cursor.", "invalid");
  }
  const source = query(collection(db, "documents"), where("ownerId", "==", ownerId));
  const result = await pageRecordsBy(source, DocumentSchema, "updatedAt", pageSize,
    cursor ? { timestamp: cursor.updatedAt, id: cursor.id } : null);
  return {
    items: result.items,
    nextCursor: result.nextCursor ? { updatedAt: result.nextCursor.timestamp, id: result.nextCursor.id } : null,
  };
}

export type DocumentCommand =
  | { kind: "create"; format: CanvasFormat; typographyPreset: TypographyPreset; title?: string }
  | { kind: "metadata"; documentId: string; title?: string; typographyPreset?: TypographyPreset }
  | { kind: "save"; documentId: string; pageId: string; blocks: unknown; expectedUpdatedAt?: string; timeZone?: string }
  | { kind: "append"; documentId: string }
  | { kind: "reorder"; documentId: string; pageIds: string[] }
  | { kind: "deletePage"; documentId: string; pageId: string }
  | { kind: "deleteDocument"; documentId: string };

type CommandResults = {
  create: { document: Document; page: Page };
  metadata: null;
  save: Page;
  append: Page;
  reorder: null;
  deletePage: null;
  deleteDocument: null;
};

export async function sendDocumentCommand<C extends DocumentCommand>(
  functions: Functions,
  command: C,
): Promise<CommandResults[C["kind"]]> {
  try {
    const result = await httpsCallable<C, CommandResults[C["kind"]]>(functions, "editDocument")(command);
    return result.data;
  } catch (error) {
    throw DbError.from(error);
  }
}
