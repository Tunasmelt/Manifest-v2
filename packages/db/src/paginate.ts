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
  const result = await pageRecordsBy(source, schema, "createdAt", pageSize,
    cursor ? { timestamp: cursor.createdAt, id: cursor.id } : null);
  return {
    items: result.items,
    nextCursor: result.nextCursor ? { createdAt: result.nextCursor.timestamp, id: result.nextCursor.id } : null,
  };
}

interface TimestampCursor {
  timestamp: string;
  id: string;
}

export async function pageRecordsBy<T>(
  source: Query,
  schema: RecordSchema<T>,
  field: "createdAt" | "updatedAt",
  pageSize: number,
  cursor: TimestampCursor | null,
): Promise<{ items: T[]; nextCursor: TimestampCursor | null }> {
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize === Number.MAX_SAFE_INTEGER) {
    throw new DbError("The page size must be a positive integer.", "invalid");
  }
  const snapshot = await retryNetwork(() => {
    const ordered = query(source, orderBy(field, "desc"), orderBy(documentId(), "desc"));
    const after = cursor ? query(ordered, startAfter(cursor.timestamp, cursor.id)) : ordered;
    return getDocsFromServer(query(after, limit(pageSize + 1)));
  });
  const records = snapshot.docs.slice(0, pageSize);
  const items = records.map((record) => parseRecord(schema, record.data()));
  if (snapshot.size <= pageSize) return { items, nextCursor: null };

  const last = records[records.length - 1];
  const timestamp: unknown = last?.get(field);
  if (!last || typeof timestamp !== "string") throw new DbError("The cursor record has an invalid timestamp.", "invalid");
  return { items, nextCursor: { timestamp, id: last.id } };
}
