import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyMigrations, DbError } from "@manifest/db/sql";

const sha = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
const dirs: string[] = [];
afterEach(async () => { await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))); });

async function dir(files: Record<string, string>): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), "feat002-unit-"));
  dirs.push(path);
  for (const [name, text] of Object.entries(files)) await writeFile(join(path, name), text, "utf8");
  return path;
}

function fakePool(recorded: { name: string; checksum: string }[]) {
  const calls: { text: string; values?: unknown[] }[] = [];
  const client = {
    query: vi.fn(async (text: string, values?: unknown[]) => {
      calls.push({ text, values });
      return { rows: /from manifest_meta\.migrations/.test(text) ? recorded : [] };
    }),
    release: vi.fn(),
  };
  return { pool: { connect: async () => client }, client, calls };
}

describe("applyMigrations", () => {
  it("applies unrecorded .sql files in name order under a lock, recording CRLF-normalised checksums", async () => {
    const path = await dir({ "002-b.sql": "select 2;\r\n", "001-a.sql": "select 1;\n", "notes.txt": "x" });
    const { pool, client, calls } = fakePool([{ name: "001-a.sql", checksum: sha("select 1;\n") }]);
    expect(await applyMigrations(pool as never, path)).toEqual(["002-b.sql"]);
    const texts = calls.map((call) => call.text);
    expect(texts[0]).toMatch(/pg_advisory_lock/);
    expect(texts.at(-1)).toMatch(/pg_advisory_unlock/);
    expect(texts).toContain("select 2;\r\n");
    expect(texts).not.toContain("select 1;\n");
    expect(calls.find((call) => /insert into manifest_meta\.migrations/.test(call.text))?.values)
      .toEqual(["002-b.sql", sha("select 2;\n")]);
    expect(client.release).toHaveBeenCalled();
  });

  it("refuses a changed recorded migration before applying anything", async () => {
    const path = await dir({ "001-a.sql": "select 1 changed;\n", "002-b.sql": "select 2;\n" });
    const { pool, calls } = fakePool([{ name: "001-a.sql", checksum: sha("select 1;\n") }]);
    const error = await applyMigrations(pool as never, path).catch((e) => e);
    expect(error).toBeInstanceOf(DbError);
    expect(error).toMatchObject({ kind: "invalid" });
    expect(calls.map((call) => call.text)).not.toContain("select 2;\n");
    expect(calls.at(-1)?.text).toMatch(/pg_advisory_unlock/);
  });

  it("rolls back a failing migration and throws a DbError", async () => {
    const path = await dir({ "001-a.sql": "boom;\n" });
    const { pool, client, calls } = fakePool([]);
    client.query.mockImplementation(async (text: string, values?: unknown[]) => {
      calls.push({ text, values });
      if (text === "boom;\n") throw Object.assign(new Error("syntax"), { code: "42601" });
      return { rows: [] };
    });
    await expect(applyMigrations(pool as never, path)).rejects.toBeInstanceOf(DbError);
    expect(calls.map((call) => call.text)).toContain("rollback");
  });
});
