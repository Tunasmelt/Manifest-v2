import type { Query } from "firebase/firestore";
import type { RecordSchema } from "./client";

export interface PageCursor {
  createdAt: string;
  id: string;
}

export async function pageRecords<T extends { createdAt: string }>(
  _source: Query,
  _schema: RecordSchema<T>,
  _options: { pageSize: number; cursor?: PageCursor | null },
): Promise<{ items: T[]; nextCursor: PageCursor | null }> {
  throw new Error("FEAT-002 pagination stub");
}