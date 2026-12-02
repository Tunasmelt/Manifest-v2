import { httpsCallable, type Functions } from "firebase/functions";
import type { Document, Page } from "@manifest/types";
import { DbError } from "./errors";

export type CollaboratorRole = NonNullable<Document["collaborators"]>[string];
export type SharedDocument = { document: Omit<Document, "draftToken">; role: CollaboratorRole };
export type ReaderDocument = { document: Omit<Document, "draftToken">; pages: Page[] };

export async function openReaderDocument(functions: Functions, documentId: string, token?: string): Promise<ReaderDocument> {
  try {
    const callable = httpsCallable<{ documentId: string; token?: string }, ReaderDocument>(functions, "openReaderDocument");
    return (await callable({ documentId, ...(token !== undefined && { token }) })).data;
  } catch (error) {
    throw DbError.from(error);
  }
}

export async function fetchSharedDocuments(functions: Functions): Promise<SharedDocument[]> {
  try {
    return (await httpsCallable<void, SharedDocument[]>(functions, "viewSharedDocuments")()).data;
  } catch (error) {
    throw DbError.from(error);
  }
}
