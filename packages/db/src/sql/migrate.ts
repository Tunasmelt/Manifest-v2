import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Pool, PoolClient } from "pg";
import { DbError } from "../errors";

// Fixed advisory lock key so concurrent runners apply migrations one at a time.
const lockKey = 802_096;

export function migrationChecksum(text: string): string {
  return createHash("sha256").update(text.replace(/\r\n/g, "\n"), "utf8").digest("hex");
}

export async function applyMigrations(pool: Pick<Pool, "connect">, directory: string): Promise<string[]> {
  let files: { name: string; text: string; checksum: string }[];
  try {
    const names = (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort();
    files = await Promise.all(names.map(async (name) => {
      const text = await readFile(join(directory, name), "utf8");
      return { name, text, checksum: migrationChecksum(text) };
    }));
  } catch (error) {
    throw DbError.from(error);
  }

  let client: PoolClient;
  try {
    client = await pool.connect();
  } catch (error) {
    throw DbError.from(error);
  }
  let discard = false;
  try {
    await client.query("select pg_advisory_lock($1)", [lockKey]);
    try {
      return await applyLocked(client, files);
    } finally {
      try {
        await client.query("select pg_advisory_unlock($1)", [lockKey]);
      } catch {
        discard = true;
      }
    }
  } catch (error) {
    throw DbError.from(error);
  } finally {
    if (discard) client.release(true);
    else client.release();
  }
}

async function applyLocked(client: PoolClient, files: { name: string; text: string; checksum: string }[]): Promise<string[]> {
  await client.query("create schema if not exists manifest_meta");
  await client.query(`create table if not exists manifest_meta.migrations (
    name text primary key, checksum text not null, applied_at timestamptz not null default now())`);
  const { rows } = await client.query<{ name: string; checksum: string }>(
    "select name, checksum from manifest_meta.migrations");
  const recorded = new Map(rows.map((row) => [row.name, row.checksum]));

  for (const file of files) {
    const checksum = recorded.get(file.name);
    if (checksum !== undefined && checksum !== file.checksum) {
      throw new DbError(`Migration ${file.name} changed after it was applied.`, "invalid");
    }
  }

  const applied: string[] = [];
  for (const file of files) {
    if (recorded.has(file.name)) continue;
    await client.query("begin");
    try {
      await client.query(file.text);
      await client.query("insert into manifest_meta.migrations (name, checksum) values ($1, $2)",
        [file.name, file.checksum]);
      await client.query("commit");
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    }
    applied.push(file.name);
  }
  return applied;
}
