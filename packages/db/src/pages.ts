import { collection, getDocsFromServer, orderBy, query, type Firestore } from "firebase/firestore";
import { PageSchema, type Page } from "@manifest/types";
import { parseRecord } from "./client";
import { retryNetwork } from "./retry";

export async function listDocumentPages(db: Firestore, documentId: string): Promise<Page[]> {
  const source = query(collection(db, "documents", documentId, "pages"), orderBy("position"));
  const snapshot = await retryNetwork(() => getDocsFromServer(source));
  return snapshot.docs.map((record) => parseRecord(PageSchema, record.data()));
}
