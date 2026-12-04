import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { CanvasContent, Document, Page } from "@manifest/types";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

const databaseName = "manifest_feat023_test";
const defaultDatabaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const loopback = ["localhost", "127.0.0.1"];
const authUsers: string[] = [];
let app: App | undefined;
let pool: ReturnType<typeof createEditorPool> | undefined;
let handler: ReturnType<typeof createNeonEditorHandler>;
let emulator: URL;

beforeAll(async () => {
  const databaseUrl = new URL(process.env.MANIFEST_FEAT023_TEST_DATABASE_URL ?? defaultDatabaseUrl);
  if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
      !loopback.includes(databaseUrl.hostname) || databaseUrl.pathname !== `/${databaseName}` ||
      databaseUrl.search || databaseUrl.hash) {
    throw new Error("Neon document deletion acceptance tests require the dedicated loopback Postgres test database.");
  }
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  if (!authHost) throw new Error("Neon document deletion acceptance tests require the Firebase Auth emulator.");
  emulator = new URL("http://" + authHost);
  if (!loopback.includes(emulator.hostname) || !emulator.port) {
    throw new Error("Neon document deletion acceptance tests require a loopback Firebase Auth emulator.");
  }

  app = initializeApp({ projectId: "demo-manifest" }, "feat023-neon-delete-document-auth");
  const auth = getAuth(app);
  pool = createEditorPool(databaseUrl.toString());
  await pool.query("drop schema if exists manifest_editor cascade");
  for (const filename of ["001-editor.sql", "002-pages.sql", "003-document-list.sql"]) {
    const sql = await readFile(new URL(`../../functions/neon/${filename}`, import.meta.url), "utf8");
    await applyEditorMigration(pool, sql);
  }
  handler = createNeonEditorHandler(pool, (token) => auth.verifyIdToken(token));
});

afterAll(async () => {
  try {
    if (app && authUsers.length) await getAuth(app).deleteUsers(authUsers);
  } finally {
    await Promise.all([app && deleteApp(app), pool?.end()]);
  }
});

async function signIn(): Promise<{ uid: string; token: string }> {
  const response = await fetch(new URL("/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key", emulator), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: `feat023-${randomUUID()}@example.test`,
      password: "local-emulator-test-only",
      returnSecureToken: true,
    }),
  });
  if (!response.ok) throw new Error(`Firebase Auth emulator signup returned ${response.status}.`);
  const { localId, idToken } = await response.json() as { localId: string; idToken: string };
  authUsers.push(localId);
  return { uid: localId, token: idToken };
}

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

function create(token: string) {
  return command({ kind: "create", format: "portrait", typographyPreset: "journal" }, token)
    .then(successful<{ document: Document; page: Page }>);
}

function append(token: string, documentId: string) {
  return command({ kind: "append", documentId }, token).then(successful<Page>);
}

function open(token: string, documentId: string) {
  return command({ kind: "open", documentId }, token).then(successful<{ document: Document; pages: Page[] }>);
}

function save(token: string, page: Page, text: string) {
  const blocks: CanvasContent["blocks"] = [{
    type: "text", id: "body", x: 10, y: 10, width: 80, alignment: "left",
    content: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] }),
  }];
  return command({
    kind: "save", documentId: page.documentId, pageId: page.id, blocks,
    expectedUpdatedAt: page.updatedAt, timeZone: "UTC",
  }, token).then(successful<Page>);
}

function deleteDocument(document: Document, token?: string) {
  return command({
    kind: "deleteDocument", documentId: document.id, expectedUpdatedAt: document.updatedAt,
  }, token);
}

function list(token: string) {
  return command({ kind: "list" }, token).then(successful<{ items: Document[] }>);
}

async function pageCount(documentId: string) {
  const { rows } = await pool!.query<{ pages: number }>(
    "select count(*)::int as pages from manifest_editor.pages where document_id = $1", [documentId],
  );
  return rows[0].pages;
}

async function writingWords(uid: string) {
  const { rows } = await pool!.query<{ words: number }>(
    "select coalesce(sum(word_count), 0)::int as words from manifest_editor.writing_sessions where user_id = $1", [uid],
  );
  return rows[0].words;
}

it("[REQ-090.a] lets only the signed-in owner delete the private document and returns its ID", async () => {
  const { token: owner } = await signIn();
  const { token: other } = await signIn();
  const created = await create(owner);

  expect((await deleteDocument(created.document)).status).toBe(401);
  expect((await deleteDocument(created.document, other)).status).toBe(403);
  expect(await open(owner, created.document.id)).toEqual({ document: created.document, pages: [created.page] });

  const deleted = await deleteDocument(created.document, owner).then(successful<{ id: string }>);
  expect(deleted).toEqual({ id: created.document.id });
});

it("[REQ-091.a] deletes the document and all its pages while keeping another document and writing history", async () => {
  const { uid, token } = await signIn();
  const target = await create(token);
  const other = await create(token);
  await save(token, target.page, "Words recorded before deletion");
  await save(token, await append(token, target.document.id), "Second page");
  const savedOther = await save(token, other.page, "Keep this");
  const before = await open(token, target.document.id);
  const otherBefore = await open(token, other.document.id);
  expect((await list(token)).items.map(({ id }) => id)).toEqual(expect.arrayContaining([target.document.id, other.document.id]));
  expect(await pageCount(target.document.id)).toBe(2);
  expect(await writingWords(uid)).toBe(8);

  await deleteDocument(before.document, token).then(successful<{ id: string }>);

  expect((await list(token)).items).toEqual([otherBefore.document]);
  const missing = await command({ kind: "open", documentId: target.document.id }, token);
  expect(missing.status).toBe(404);
  expect(await pageCount(target.document.id)).toBe(0);
  expect(await open(token, other.document.id)).toEqual({ document: otherBefore.document, pages: [savedOther] });
  expect(await writingWords(uid)).toBe(8);
});

it("[EC-1] rejects an outdated document revision and preserves the saved pages", async () => {
  const { token } = await signIn();
  const created = await create(token);
  const appended = await append(token, created.document.id);
  const saved = await save(token, created.page, "Keep newer writing");
  const before = await open(token, created.document.id);
  expect(before.pages).toEqual([saved, appended]);

  const conflict = await deleteDocument(created.document, token);
  expect(conflict.status).toBe(409);
  expect(await conflict.json()).toMatchObject({ kind: "conflict" });
  expect(await open(token, created.document.id)).toEqual(before);
  expect((await list(token)).items).toEqual([before.document]);
});
