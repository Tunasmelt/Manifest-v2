import type { Firestore } from "firebase/firestore";
import type { Document } from "@manifest/types";

export interface DocumentCursor {
  updatedAt: string;
  id: string;
}

export async function listAuthorDocuments(
  _db: Firestore, _ownerId: string,
  _options: { pageSize: number; cursor?: DocumentCursor | null },
): Promise<{ items: Document[]; nextCursor: DocumentCursor | null }> {
  throw new Error("FEAT-005 list documents stub");
}
