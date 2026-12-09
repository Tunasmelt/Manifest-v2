import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { readdir, readFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  applyMigrations,
  createPool,
  DbError,
  pageRows,
  readRow,
  readRows,
  retryNetwork,
  withTransaction,
  writeRow,
  type RowCursor,
} from "@manifest/db/sql";

const databaseName = "manifest_feat002_test";
const defaultDatabaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const loopback = ["localhost", "127.0.0.1"];
const runId = randomBytes(6).toString("hex");
const schema = `feat002_${runId}`;
const tempDirs: string[] = [];
let databaseUrl: string;
let fixture: Pool;

beforeAll(async () => {
  const url = new URL(process.env.MANIFEST_FEAT002_TEST_DATABASE_URL ?? defaultDatabaseUrl);
  if (!["postgres:", "postgresql:"].includes(url.protocol) ||
      !loopback.includes(url.hostname) || url.pathname !== `/${databaseName}` ||
      url.search || url.hash) {
    throw new Error("FEAT-002 acceptance tests require the dedicated loopback Postgres test database.");
  }
  databaseUrl = url.toString();
  fixture = new Pool({ connectionString: databaseUrl, max: 4 });
  await fixture.query(`create schema ${schema}`);
});

afterAll(async () => {
  try {
    if (fixture) {
      await fixture.query(`drop schema if exists ${schema} cascade`);
      const meta = await fixture.query("select to_regclass('manifest_meta.migrations') as reg");
      if (meta.rows[0].reg) {
        await fixture.query("delete from manifest_meta.migrations where name like $1", [`%${runId}%`]);
      }
    }
  } finally {
    await fixture?.end();
    await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })));
  }
});

async function attempt<T>(operation: () => Promise<T> | T): Promise<T | Error> {
  try {
    return await operation();
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
}

async function caught(operation: () => Promise<unknown>): Promise<unknown> {
  try {
    await operation();
  } catch (error) {
    return error;
  }
  throw new Error("Expected the fixture operation to fail.");
}

// A row as the caller sees it after schema validation.
interface Item {
  id: string;
  title: string;
  createdAt: string;
}

const ItemSchema = {
  safeParse(input: unknown): { success: true; data: Item } | { success: false; error: { message: string } } {
    const row = input as { id?: unknown; title?: unknown; created_at?: unknown; createdAt?: unknown } | null;
    const created = row?.created_at ?? row?.createdAt;
    const createdAt = created instanceof Date ? created.toISOString()
      : typeof created === "string" && !Number.isNaN(Date.parse(created)) ? new Date(created).toISOString()
        : undefined;
    if (!row || typeof row.id !== "string" || typeof row.title !== "string" || row.title.length === 0 || !createdAt) {
      return { success: false, error: { message: "Item failed its schema." } };
    }
    return { success: true, data: { id: row.id, title: row.title, createdAt } };
  },
};

async function createItems(name: string): Promise<string> {
  const table = `${schema}.${name}`;
  await fixture.query(`create table ${table} (id uuid primary key, title text not null, created_at timestamptz not null)`);
  return table;
}

async function seed(table: string, items: Item[]): Promise<void> {
  for (const item of items) {
    await fixture.query(`insert into ${table} (id, title, created_at) values ($1, $2, $3)`,
      [item.id, item.title, item.createdAt]);
  }
}

function newestFirst(items: Item[]): Item[] {
  return [...items].sort((a, b) =>
    a.createdAt === b.createdAt ? (a.id < b.id ? 1 : -1) : (a.createdAt < b.createdAt ? 1 : -1));
}

async function allPages(table: string, pageSize: number): Promise<{ items: Item[]; cursor: RowCursor | null }[]> {
  const pages: { items: Item[]; cursor: RowCursor | null }[] = [];
  let cursor: RowCursor | null = null;
  do {
    const page = await pageRows(fixture, ItemSchema, {
      text: `select id::text as id, title, created_at from ${table}`, values: [], pageSize, cursor,
    });
    pages.push({ items: page.items, cursor: page.nextCursor });
    cursor = page.nextCursor;
    if (pages.length > 50) throw new Error("Paging did not end.");
  } while (cursor);
  return pages;
}

async function closedPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

async function refusedConnectionError(): Promise<unknown> {
  const client = new Client({ host: "127.0.0.1", port: await closedPort(), user: "manifest_test", database: databaseName });
  return caught(() => client.connect());
}

async function migrationDir(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), `feat002-${runId}-`));
  tempDirs.push(dir);
  for (const [name, text] of Object.entries(files)) await writeFile(join(dir, name), text, "utf8");
  return dir;
}

async function recorded(names: string[]): Promise<{ name: string; checksum: string }[]> {
  const meta = await fixture.query("select to_regclass('manifest_meta.migrations') as reg");
  if (!meta.rows[0].reg) return [];
  const result = await fixture.query(
    "select name, checksum from manifest_meta.migrations where name = any($1) order by name", [names]);
  return result.rows;
}

const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

it("[REQ-006.a] a pool created from the test connection string runs a query and returns its rows", async () => {
  const result = await attempt(async () => {
    const pool = createPool(databaseUrl);
    try {
      const { rows } = await pool.query("select 1 as one, 'two'::text as two union all select 3, 'four' order by one");
      return rows;
    } finally {
      await pool.end();
    }
  });
  expect(result).toEqual([{ one: 1, two: "two" }, { one: 3, two: "four" }]);
});

it("[REQ-006.b] a transaction whose callback throws leaves none of its writes; one that returns keeps all of them", async () => {
  const table = `${schema}.transactions`;
  await fixture.query(`create table ${table} (n int not null)`);

  const failed = await attempt(() => withTransaction(fixture, async (client) => {
    await client.query(`insert into ${table} (n) values (1)`);
    await client.query(`insert into ${table} (n) values (2)`);
    throw new Error("callback failed");
  }));
  expect(failed).toBeInstanceOf(DbError);
  expect((await fixture.query(`select n from ${table}`)).rows).toEqual([]);

  const kept = await attempt(() => withTransaction(fixture, async (client) => {
    await client.query(`insert into ${table} (n) values (3)`);
    await client.query(`insert into ${table} (n) values (4)`);
    return "committed";
  }));
  expect(kept).toBe("committed");
  expect((await fixture.query(`select n from ${table} order by n`)).rows).toEqual([{ n: 3 }, { n: 4 }]);
});

it("[REQ-007.a] unique violation maps to conflict, foreign key and check violations to invalid, serialization failure and deadlock to conflict, insufficient privilege to forbidden, and a refused or dropped connection to network", async () => {
  await fixture.query(`create table ${schema}.parents (id int primary key)`);
  await fixture.query(`create table ${schema}.children (id int primary key,
    parent_id int references ${schema}.parents (id), n int check (n > 0))`);
  await fixture.query(`insert into ${schema}.parents (id) values (1)`);

  const unique = await caught(() => fixture.query(`insert into ${schema}.parents (id) values (1)`));
  const foreignKey = await caught(() =>
    fixture.query(`insert into ${schema}.children (id, parent_id, n) values (1, 99, 1)`));
  const check = await caught(() =>
    fixture.query(`insert into ${schema}.children (id, parent_id, n) values (2, 1, -1)`));
  const raise = (code: string) => caught(() =>
    fixture.query(`do $$ begin raise exception 'simulated %', '${code}' using errcode = '${code}'; end $$`));
  const serialization = await raise("40001");
  const deadlock = await raise("40P01");
  const privilege = await raise("42501");
  const refused = await refusedConnectionError();

  const victim = new Client({ connectionString: databaseUrl });
  victim.on("error", () => undefined);
  await victim.connect();
  const pid = (await victim.query("select pg_backend_pid() as pid")).rows[0].pid;
  await fixture.query("select pg_terminate_backend($1)", [pid]);
  const dropped = await caught(() => victim.query("select 1"));
  await victim.end().catch(() => undefined);

  const kinds = Object.fromEntries(Object.entries({
    unique, foreignKey, check, serialization, deadlock, privilege, refused, dropped,
  }).map(([name, error]) => [name, DbError.from(error).kind]));
  expect(kinds).toEqual({
    unique: "conflict",
    foreignKey: "invalid",
    check: "invalid",
    serialization: "conflict",
    deadlock: "conflict",
    privilege: "forbidden",
    refused: "network",
    dropped: "network",
  });
});

it("[REQ-007.b] the retry policy retries network errors up to the attempt limit and never retries conflict, forbidden or invalid", async () => {
  const refused = await refusedConnectionError();
  const flaky = vi.fn<() => Promise<string>>()
    .mockRejectedValueOnce(refused)
    .mockResolvedValueOnce("saved");
  expect(await attempt(() => retryNetwork(flaky, 3))).toBe("saved");
  expect(flaky).toHaveBeenCalledTimes(2);

  const alwaysRefused = vi.fn(async () => { throw refused; });
  const exhausted = await attempt(() => retryNetwork(alwaysRefused, 3));
  expect(exhausted).toMatchObject({ kind: "network" });
  expect(alwaysRefused).toHaveBeenCalledTimes(3);

  await fixture.query(`create table ${schema}.retry_unique (id int primary key)`);
  await fixture.query(`insert into ${schema}.retry_unique (id) values (1)`);
  const terminal = {
    conflict: await caught(() => fixture.query(`insert into ${schema}.retry_unique (id) values (1)`)),
    forbidden: await caught(() =>
      fixture.query("do $$ begin raise exception 'simulated' using errcode = '42501'; end $$")),
    invalid: await caught(() => fixture.query("select 'not a number'::int")),
  };
  for (const [kind, error] of Object.entries(terminal)) {
    const fail = vi.fn(async () => { throw error; });
    const result = await attempt(() => retryNetwork(fail, 3));
    expect(result, kind).toMatchObject({ kind });
    expect(fail, kind).toHaveBeenCalledTimes(1);
  }
});

it("[REQ-008.a] writing a row whose input fails its schema is rejected with kind invalid before any statement reaches Postgres", async () => {
  const table = await createItems("write_items");
  const client = { query: vi.fn((text: string, values?: unknown[]) => fixture.query(text, values)) };
  const statement = vi.fn((data: Item) => ({
    text: `insert into ${table} (id, title, created_at) values ($1, $2, $3) returning id::text as id, title, created_at`,
    values: [data.id, data.title, data.createdAt],
  }));

  const result = await attempt(() => writeRow(client as never, ItemSchema, {
    id: randomUUID(), title: "", createdAt: "2026-01-01T00:00:00.000Z",
  }, statement));

  expect(result).toBeInstanceOf(DbError);
  expect(result).toMatchObject({ kind: "invalid" });
  expect(statement).not.toHaveBeenCalled();
  expect(client.query).not.toHaveBeenCalled();
  expect((await fixture.query(`select count(*)::int as count from ${table}`)).rows[0].count).toBe(0);
});

it("[REQ-008.b] reading a row that fails its schema throws a DbError of kind invalid instead of returning it", async () => {
  const table = await createItems("read_items");
  const id = randomUUID();
  await fixture.query(`insert into ${table} (id, title, created_at) values ($1, '', '2026-01-01T00:00:00Z')`, [id]);
  const text = `select id::text as id, title, created_at from ${table} where id = $1`;

  const one = await attempt(() => readRow(fixture, ItemSchema, text, [id]));
  expect(one).toBeInstanceOf(DbError);
  expect(one).toMatchObject({ kind: "invalid" });

  const many = await attempt(() => readRows(fixture, ItemSchema, text, [id]));
  expect(many).toBeInstanceOf(DbError);
  expect(many).toMatchObject({ kind: "invalid" });
});

it("[REQ-009.a] listing 25 rows in pages of 10 returns 10, 10, 5 in descending creation order with no duplicates and a null cursor at the end", async () => {
  const table = await createItems("page_items");
  const items = Array.from({ length: 25 }, (_, index): Item => ({
    id: randomUUID(),
    title: `Item ${index}`,
    createdAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
  }));
  await seed(table, items);
  const expected = newestFirst(items);

  const pages = await attempt(() => allPages(table, 10));
  expect(pages).toEqual([
    { items: expected.slice(0, 10), cursor: { createdAt: expected[9].createdAt, id: expected[9].id } },
    { items: expected.slice(10, 20), cursor: { createdAt: expected[19].createdAt, id: expected[19].id } },
    { items: expected.slice(20), cursor: null },
  ]);
  const ids = (pages as { items: Item[] }[]).flatMap((page) => page.items.map((item) => item.id));
  expect(new Set(ids).size).toBe(25);
});

it("[EC-1] a cursor taken from a row that was deleted still returns the rows after it", async () => {
  const table = await createItems("deleted_cursor_items");
  const items = Array.from({ length: 6 }, (_, index): Item => ({
    id: randomUUID(),
    title: `Item ${index}`,
    createdAt: new Date(Date.UTC(2026, 0, 2, 0, index)).toISOString(),
  }));
  await seed(table, items);
  const expected = newestFirst(items);
  const text = `select id::text as id, title, created_at from ${table}`;

  const result = await attempt(async () => {
    const first = await pageRows(fixture, ItemSchema, { text, values: [], pageSize: 2 });
    await fixture.query(`delete from ${table} where id = $1`, [expected[1].id]);
    const second = await pageRows(fixture, ItemSchema, { text, values: [], pageSize: 2, cursor: first.nextCursor });
    return { first: first.items, cursor: first.nextCursor, second: second.items };
  });
  expect(result).toEqual({
    first: expected.slice(0, 2),
    cursor: { createdAt: expected[1].createdAt, id: expected[1].id },
    second: expected.slice(2, 4),
  });
});

it("[EC-2] rows with the same creation time are ordered by ID and never repeated or skipped across pages", async () => {
  const table = await createItems("tied_items");
  // Groups of four rows share one creation time, so ties straddle page boundaries of three.
  const items = Array.from({ length: 25 }, (_, index): Item => ({
    id: randomUUID(),
    title: `Item ${index}`,
    createdAt: new Date(Date.UTC(2026, 0, 3, 0, Math.floor(index / 4))).toISOString(),
  }));
  await seed(table, items);
  const expected = newestFirst(items);

  const pages = await attempt(() => allPages(table, 3));
  expect(pages).not.toBeInstanceOf(Error);
  const listed = (pages as { items: Item[] }[]).flatMap((page) => page.items);
  expect(listed).toEqual(expected);
  expect(new Set(listed.map((item) => item.id)).size).toBe(25);
  expect((pages as { cursor: RowCursor | null }[]).at(-1)?.cursor).toBeNull();
});

it("[REQ-096.a] applying the same migration directory twice runs each file once and records its name and checksum", async () => {
  const files = {
    [`001-${runId}-create.sql`]: `create table ${schema}.migrated (n int not null);\n`,
    [`002-${runId}-seed.sql`]: `insert into ${schema}.migrated (n) values (1);\n`,
  };
  const names = Object.keys(files);
  const dir = await migrationDir(files);

  const first = await attempt(() => applyMigrations(fixture, dir));
  const second = await attempt(() => applyMigrations(fixture, dir));
  expect({ first, second }).toEqual({ first: names, second: [] });
  expect((await fixture.query(`select n from ${schema}.migrated`)).rows).toEqual([{ n: 1 }]);
  expect(await recorded(names)).toEqual(names.map((name) => ({ name, checksum: sha256(files[name]) })));
});

it("[REQ-096.b] a recorded migration whose file content changed is refused with kind invalid and nothing else is applied", async () => {
  const firstName = `001-${runId}-changed.sql`;
  const secondName = `002-${runId}-after.sql`;
  const original = `create table ${schema}.changed (n int);\n`;
  const dir = await migrationDir({ [firstName]: original });
  expect(await attempt(() => applyMigrations(fixture, dir))).toEqual([firstName]);

  await writeFile(join(dir, firstName), `create table ${schema}.changed (n int, extra text);\n`, "utf8");
  await writeFile(join(dir, secondName), `create table ${schema}.after_changed (n int);\n`, "utf8");
  const result = await attempt(() => applyMigrations(fixture, dir));

  expect(result).toBeInstanceOf(DbError);
  expect(result).toMatchObject({ kind: "invalid" });
  expect((await fixture.query(`select to_regclass('${schema}.after_changed') as reg`)).rows[0].reg).toBeNull();
  expect(await recorded([firstName, secondName])).toEqual([{ name: firstName, checksum: sha256(original) }]);
});

it("[EC-3] two runners applying migrations at once apply each file exactly once", async () => {
  const files = {
    [`001-${runId}-runs.sql`]: `create table ${schema}.runs (n int not null);\ninsert into ${schema}.runs (n) values (1);\n`,
    [`002-${runId}-runs.sql`]: `insert into ${schema}.runs (n) values (2);\n`,
    [`003-${runId}-runs.sql`]: `insert into ${schema}.runs (n) values (3);\n`,
  };
  const names = Object.keys(files);
  const dir = await migrationDir(files);
  const runnerA = new Pool({ connectionString: databaseUrl, max: 2 });
  const runnerB = new Pool({ connectionString: databaseUrl, max: 2 });
  try {
    const results = await Promise.all([
      attempt(() => applyMigrations(runnerA, dir)),
      attempt(() => applyMigrations(runnerB, dir)),
    ]);
    expect(results.every(Array.isArray), String(results)).toBe(true);
    expect((results as string[][]).flat().sort()).toEqual(names);
    expect((await fixture.query(`select n from ${schema}.runs order by n`)).rows).toEqual([{ n: 1 }, { n: 2 }, { n: 3 }]);
    expect(await recorded(names)).toEqual(names.map((name) => ({ name, checksum: sha256(files[name]) })));
  } finally {
    await Promise.all([runnerA.end(), runnerB.end()]);
  }
});

it("[ISS-1] no module under packages/db/src/sql imports firebase, firebase-admin, or a packages/db module outside src/sql other than errors and retry", async () => {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const dbSrc = resolve(repoRoot, "packages/db/src");
  const sqlDir = resolve(dbSrc, "sql");
  const allowedOutside = new Set(
    ["errors", "errors.ts", "errors.js", "retry", "retry.ts", "retry.js"].map((name) => resolve(dbSrc, name)));

  async function tsFiles(dir: string): Promise<string[]> {
    const entries = await readdir(dir, { withFileTypes: true });
    const nested = await Promise.all(entries.map((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return tsFiles(path);
      return Promise.resolve(entry.isFile() && entry.name.endsWith(".ts") ? [path] : []);
    }));
    return nested.flat();
  }

  const patterns = [
    /\b(?:import|export)\s[^;]*?\bfrom\s*["']([^"']+)["']/g,
    /\bimport\s*["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  const files = await tsFiles(sqlDir);
  expect(files.length).toBeGreaterThan(0);

  const offending: string[] = [];
  for (const file of files) {
    const text = await readFile(file, "utf8");
    const specifiers = new Set(patterns.flatMap((pattern) => [...text.matchAll(pattern)].map((match) => match[1])));
    for (const specifier of specifiers) {
      const firebase = /^firebase(?:-admin)?(?:\/|$)/.test(specifier);
      let outside = false;
      if (specifier.startsWith(".")) {
        const target = resolve(dirname(file), specifier);
        const fromSql = relative(sqlDir, target);
        outside = (fromSql.startsWith("..") || isAbsolute(fromSql)) && !allowedOutside.has(target);
      }
      if (firebase || outside) offending.push(`${relative(repoRoot, file).replace(/\\/g, "/")}: ${specifier}`);
    }
  }
  expect(offending).toEqual([]);
});
