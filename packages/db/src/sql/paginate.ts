import { DbError } from "../errors";
import { parseRow, queryRows, type Queryable, type RowSchema } from "./rows";

export interface RowCursor {
  createdAt: string;
  id: string;
}

export interface PageOptions {
  text: string;
  values: unknown[];
  pageSize: number;
  cursor?: RowCursor | null;
}

// Cursors carry millisecond ISO times, so ordering and comparison use the same millisecond key.
const createdKey = "date_trunc('milliseconds', page_source.created_at)";
const idKey = `page_source.id::text collate "C"`;

export async function pageRows<T>(
  client: Queryable,
  schema: RowSchema<T>,
  { text, values, pageSize, cursor }: PageOptions,
): Promise<{ items: T[]; nextCursor: RowCursor | null }> {
  if (!Number.isSafeInteger(pageSize) || pageSize < 1) {
    throw new DbError("The page size must be a positive integer.", "invalid");
  }
  const params = [...values];
  let where = "";
  if (cursor) {
    params.push(cursor.createdAt, cursor.id);
    const at = `$${params.length - 1}::timestamptz`;
    const id = `$${params.length}::text collate "C"`;
    where = ` where ${createdKey} < ${at} or (${createdKey} = ${at} and ${idKey} < ${id})`;
  }
  params.push(pageSize + 1);
  const sql = `select page_source.* from (${text}) as page_source${where}` +
    ` order by ${createdKey} desc, ${idKey} desc limit $${params.length}`;

  const rows = await queryRows(client, sql, params) as { id: unknown; created_at: unknown }[];
  const pageRaw = rows.slice(0, pageSize);
  const items = pageRaw.map((row) => parseRow(schema, row));
  const last = pageRaw.at(-1);
  const nextCursor = rows.length > pageSize && last
    ? { createdAt: new Date(last.created_at as string | Date).toISOString(), id: String(last.id) }
    : null;
  return { items, nextCursor };
}
