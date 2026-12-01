import {
  documentId,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  startAfter,
  type Query,
} from "firebase/firestore";
import { parseRecord, type RecordSchema } from "./client";
import { DbError } from "./errors";
import { retryNetwork } from "./retry";

export interface PageCursor {
  createdAt: string;
  id: string;
}

export async function pageRecords<T extends { createdAt: string }>(
  source: Query,
  schema: RecordSchema<T>,
  { pageSize, cursor }: { pageSize: number; cursor?: PageCursor | null },
): Promise<{ items: T[]; nextCursor: PageCursor | null }> {
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize === Number.MAX_SAFE_INTEGER) {
    throw new DbError("The page size must be a positive integer.", "invalid");
  }

  const snapshot = await retryNetwork(() => {
    const ordered = query(source, orderBy("createdAt", "desc"), orderBy(documentId(), "desc"));
    const after = cursor ? query(ordered, startAfter(cursor.createdAt, cursor.id)) : ordered;
    return getDocsFromServer(query(after, limit(pageSize + 1)));
  });

  const records = snapshot.docs.slice(0, pageSize);
  const items = records.map((record) => parseRecord(schema, record.data()));
  if (snapshot.size <= pageSize) return { items, nextCursor: null };

  const last = records[records.length - 1];
  const createdAt: unknown = last.get("createdAt");
  if (typeof createdAt !== "string") {
    throw new DbError("The cursor record has an invalid createdAt value.", "invalid");
  }
  return { items, nextCursor: { createdAt, id: last.id } };
}
