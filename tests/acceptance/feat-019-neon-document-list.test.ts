import { localAuth } from "../support/local-auth";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Document } from "@manifest/types";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

type Cursor = Pick<Document, "id" | "updatedAt">;
type DocumentList = { items: Document[]; nextCursor: Cursor | null };

const databaseName = "manifest_feat019_test";
const defaultDatabaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const loopback = ["localhost", "127.0.0.1"];
let auth: Awaited<ReturnType<typeof localAuth>>;
let pool: ReturnType<typeof createEditorPool> | undefined;
let handler: ReturnType<typeof createNeonEditorHandler>;

async function signIn() {
  const actor = await auth.signIn();
  return actor;
}

beforeAll(async () => {
  const databaseUrl = new URL(process.env.MANIFEST_FEAT019_TEST_DATABASE_URL ?? defaultDatabaseUrl);
  if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
      !loopback.includes(databaseUrl.hostname) || databaseUrl.pathname !== `/${databaseName}` ||
      databaseUrl.search || databaseUrl.hash) {
    throw new Error("Neon document list acceptance tests require the dedicated loopback Postgres test database.");
  }

  auth = await localAuth();
  pool = createEditorPool(databaseUrl.toString());
  await pool.query("drop schema if exists manifest_editor cascade");
  for (const filename of ["001-editor.sql", "002-pages.sql", "003-document-list.sql"]) {
    const sql = await readFile(new URL(`../../functions/neon/${filename}`, import.meta.url), "utf8");
    await applyEditorMigration(pool, sql);
  }
  handler = createNeonEditorHandler(pool, auth.verify);
});

afterAll(async () => {
  await Promise.all([auth?.close(), pool?.end()]);
});

function command(body: object, token?: string): Promise<Response> {
  const headers = new Headers({ "content-type": "application/json" });
  if (token) headers.set("authorization", `Bearer ${token}`);
  return handler(new Request("http://localhost/editor", { method: "POST", headers, body: JSON.stringify(body) }));
}

async function successful<T>(response: Response): Promise<T> {
  const payload = await response.json() as { data: T };
  expect(response.status, JSON.stringify(payload)).toBe(200);
  expect(payload).toHaveProperty("data");
  return payload.data;
}

async function createDocuments(token: string, count: number): Promise<Document[]> {
  const documents: Document[] = [];
  for (let index = 0; index < count; index++) {
    const { document } = await successful<{ document: Document }>(
      await command({ kind: "create", format: "portrait", typographyPreset: "journal" }, token),
    );
    documents.push(document);
  }
  return documents;
}

async function updateFixtureTimes(documents: Document[], updatedAt: string[]) {
  if (!pool) throw new Error("The loopback Postgres test database is unavailable.");
  await pool.query(
    `update manifest_editor.documents as document
     set updated_at = fixture.updated_at
     from unnest($1::uuid[], $2::timestamptz[]) as fixture(id, updated_at)
     where document.id = fixture.id`,
    [documents.map(({ id }) => id), updatedAt],
  );
}

async function list(token: string, cursor?: Cursor): Promise<DocumentList> {
  return successful<DocumentList>(await command({ kind: "list", cursor }, token));
}

it("[REQ-078.a] lists only the signed-in author's private documents with current page totals", async () => {
  const author = await signIn();
  const other = await signIn();
  const [document] = await createDocuments(author.token, 1);
  const [otherDocument] = await createDocuments(other.token, 1);
  expect((await command({ kind: "list" })).status).toBe(401);
  await successful(await command({ kind: "append", documentId: document.id }, author.token));

  const mine = await list(author.token);
  expect(mine.items).toEqual([expect.objectContaining({
    id: document.id, ownerId: author.uid, title: document.title, contentState: "private", pageCount: 2,
  })]);
  expect(mine.nextCursor).toBeNull();
  expect((await list(other.token)).items).toEqual([expect.objectContaining({
    id: otherDocument.id, ownerId: other.uid, pageCount: 1,
  })]);
});

it("[REQ-079.a] lists 20 documents ordered by latest update and continues at the cursor", async () => {
  const { token } = await signIn();
  const documents = await createDocuments(token, 23);
  const baseTime = Math.max(...documents.map(({ createdAt }) => Date.parse(createdAt)));
  const updatedAt = documents.map((_, index) => new Date(baseTime + (documents.length - index) * 1000).toISOString());
  await updateFixtureTimes(documents, updatedAt);

  const first = await list(token);
  expect(first.items.map(({ id }) => id)).toEqual(documents.slice(0, 20).map(({ id }) => id));
  expect(first.nextCursor).toEqual({ id: documents[19].id, updatedAt: updatedAt[19] });
  const next = await list(token, first.nextCursor!);
  expect(next.items.map(({ id }) => id)).toEqual(documents.slice(20).map(({ id }) => id));
  expect(next.nextCursor).toBeNull();

  const invalid = await command({ kind: "list", cursor: { id: documents[19].id, updatedAt: "invalid" } }, token);
  expect(invalid.status).toBe(400);
  expect(await invalid.json()).toMatchObject({ kind: "invalid" });
});

it("[EC-1] lists documents with the same update time once across the cursor boundary", async () => {
  const { token } = await signIn();
  const documents = await createDocuments(token, 22);
  const updatedAt = new Date(Math.max(...documents.map(({ createdAt }) => Date.parse(createdAt))) + 1000).toISOString();
  await updateFixtureTimes(documents, documents.map(() => updatedAt));

  const ids = documents.map(({ id }) => id).sort().reverse();
  const first = await list(token);
  expect(first.items.map(({ id }) => id)).toEqual(ids.slice(0, 20));
  expect(first.nextCursor).toEqual({ id: ids[19], updatedAt });
  const next = await list(token, first.nextCursor!);
  expect(next.items.map(({ id }) => id)).toEqual(ids.slice(20));
  expect(next.nextCursor).toBeNull();
});
