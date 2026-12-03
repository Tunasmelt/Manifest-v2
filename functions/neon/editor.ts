import type { Pool } from "pg";
import { Pool as PostgresPool } from "pg";

export function createEditorPool(connectionString: string): Pool {
  return new PostgresPool({ connectionString, max: 5 });
}

export async function applyEditorMigration(pool: Pool, sql: string): Promise<void> {
  await pool.query(sql);
}

export function createNeonEditorHandler(
  _pool: Pool,
  _verifyFirebaseToken: (token: string) => Promise<{ uid: string; name?: string }>,
  _webSecret?: string,
): (request: Request) => Promise<Response> {
  return async () => Response.json({ error: "Neon editor preview is unavailable.", kind: "unknown" }, { status: 501 });
}
