// FEAT-002 Postgres data layer. Stubs until the feature is built; see docs/features/FEAT-002.md.
import type { Pool, PoolClient, PoolConfig } from "pg";
import type { RecordSchema } from "../client";

export interface PoolOptions {
  max?: number;
  connectionTimeoutMillis?: number;
}

export interface RowCursor {
  createdAt: string;
  id: string;
}

export interface Statement {
  text: string;
  values: unknown[];
}

type Queryable = Pick<PoolClient, "query">;

function notBuilt(): never {
  throw new Error("FEAT-002 is not built yet.");
}

export function createPool(_connectionString: string, _options?: PoolOptions & PoolConfig): Pool {
  return notBuilt();
}

export function withTransaction<T>(_pool: Pool, _run: (client: PoolClient) => Promise<T>): Promise<T> {
  return notBuilt();
}

export function readRow<T>(_client: Queryable, _schema: RecordSchema<T>, _text: string, _values: unknown[]): Promise<T> {
  return notBuilt();
}

export function readRows<T>(_client: Queryable, _schema: RecordSchema<T>, _text: string, _values: unknown[]): Promise<T[]> {
  return notBuilt();
}

export function writeRow<T>(
  _client: Queryable,
  _schema: RecordSchema<T>,
  _input: unknown,
  _statement: (data: T) => Statement,
): Promise<T> {
  return notBuilt();
}

export function pageRows<T>(
  _client: Queryable,
  _schema: RecordSchema<T>,
  _options: { text: string; values: unknown[]; pageSize: number; cursor?: RowCursor | null },
): Promise<{ items: T[]; nextCursor: RowCursor | null }> {
  return notBuilt();
}

export function applyMigrations(_pool: Pool, _directory: string): Promise<string[]> {
  return notBuilt();
}

export { DbError } from "../errors";
export { retryNetwork } from "../retry";
