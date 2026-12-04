import type { PoolClient } from "pg";
import { DbError } from "../errors";

export interface RowSchema<T> {
  safeParse(input: unknown):
    | { success: true; data: T }
    | { success: false; error: { message: string } };
}

export interface Statement {
  text: string;
  values: unknown[];
}

export type Queryable = Pick<PoolClient, "query">;

export function parseRow<T>(schema: RowSchema<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new DbError(result.error.message, "invalid");
  return result.data;
}

export async function queryRows(client: Queryable, text: string, values: unknown[]): Promise<unknown[]> {
  try {
    return (await client.query(text, values)).rows;
  } catch (error) {
    throw DbError.from(error);
  }
}

export async function readRows<T>(client: Queryable, schema: RowSchema<T>, text: string, values: unknown[]): Promise<T[]> {
  return (await queryRows(client, text, values)).map((row) => parseRow(schema, row));
}

export async function readRow<T>(client: Queryable, schema: RowSchema<T>, text: string, values: unknown[]): Promise<T> {
  const rows = await queryRows(client, text, values);
  if (rows.length === 0) throw new DbError("The row was not found.", "not-found");
  return parseRow(schema, rows[0]);
}

export async function writeRow<T>(
  client: Queryable,
  schema: RowSchema<T>,
  input: unknown,
  statement: (data: T) => Statement,
): Promise<T> {
  const { text, values } = statement(parseRow(schema, input));
  return readRow(client, schema, text, values);
}
