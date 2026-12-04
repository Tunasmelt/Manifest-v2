import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { CanvasContent, Document, Page } from "@manifest/types";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

const databaseName = "manifest_feat021_test";
const defaultDatabaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const loopback = ["localhost", "127.0.0.1"];
const authUsers: string[] = [];
let app: App | undefined;
let pool: ReturnType<typeof createEditorPool> | undefined;
let handler: ReturnType<typeof createNeonEditorHandler>;
let emulator: URL;

beforeAll(async () => {
  const databaseUrl = new URL(process.env.MANIFEST_FEAT021_TEST_DATABASE_URL ?? defaultDatabaseUrl);
  if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
      !loopback.includes(databaseUrl.hostname) || databaseUrl.pathname !== `/${databaseName}` ||
      databaseUrl.search || databaseUrl.hash) {
    throw new Error("Neon reorder acceptance tests require the dedicated loopback Postgres test database.");
  }
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  if (!authHost) throw new Error("Neon reorder acceptance tests require the Firebase Auth emulator.");
  emulator = new URL("http://" + authHost);
  if (!loopback.includes(emulator.hostname) || !emulator.port) {
    throw new Error("Neon reorder acceptance tests require a loopback Firebase Auth emulator.");
  }

  app = initializeApp({ projectId: "demo-manifest" }, "feat021-neon-reorder-auth");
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

async function signIn(): Promise<string> {
  const response = await fetch(new URL("/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key", emulator), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: `feat021-${randomUUID()}@example.test`,
      password: "local-emulator-test-only",
      returnSecureToken: true,
    }),
  });
  if (!response.ok) throw new Error(`Firebase Auth emulator signup returned ${response.status}.`);
  const { localId, idToken } = await response.json() as { localId: string; idToken: string };
  authUsers.push(localId);
  return idToken;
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

it("[REQ-084.a] lets only the author reorder pages and returns the new order", async () => {
  const author = await signIn();
  const other = await signIn();
  const { document, page: first } = await create(author);
  const second = await append(author, document.id);
  const request = { kind: "reorder", documentId: document.id, pageIds: [second.id, first.id] };

  expect((await command(request)).status).toBe(401);
  const result = await command(request, author).then(successful<{ pages: Page[] }>);
  expect(result.pages).toEqual([{ ...second, position: 0 }, { ...first, position: 1 }]);
  const forbidden = await command({ ...request, pageIds: [first.id, second.id] }, other);
  expect(forbidden.status).toBe(403);
  expect((await open(author, document.id)).pages).toEqual(result.pages);
});

it("[REQ-085.a] reopens reordered pages without changing content, page revisions, or document totals", async () => {
  const author = await signIn();
  const { document, page } = await create(author);
  const first = await save(author, page, "Spring rain falls");
  const second = await save(author, await append(author, document.id), "The flowers open");
  const third = await save(author, await append(author, document.id), "The wind has stopped");
  const before = await open(author, document.id);
  expect(before.document).toMatchObject({ pageCount: 3, wordCount: 10, readTimeMinutes: 1 });

  const request = { kind: "reorder", documentId: document.id, pageIds: [third.id, first.id, second.id] };
  await command(request, author).then(successful<{ pages: Page[] }>);
  const reopened = await open(author, document.id);
  expect(reopened.pages).toEqual([
    { ...third, position: 0 }, { ...first, position: 1 }, { ...second, position: 2 },
  ]);
  expect(Date.parse(reopened.document.updatedAt)).toBeGreaterThan(Date.parse(before.document.updatedAt));
  expect(reopened.document).toEqual({ ...before.document, updatedAt: reopened.document.updatedAt });
  await command(request, author).then(successful<{ pages: Page[] }>);
  expect(await open(author, document.id)).toEqual(reopened);
});

it("[EC-1] rejects a stale order after a page is appended and keeps every position", async () => {
  const author = await signIn();
  const { document, page: first } = await create(author);
  const second = await append(author, document.id);
  const staleRequest = { kind: "reorder", documentId: document.id, pageIds: [second.id, first.id] };
  const third = await append(author, document.id);
  const before = await open(author, document.id);
  expect(before.pages).toEqual([first, second, third]);

  const conflict = await command(staleRequest, author);
  expect(conflict.status).toBe(409);
  expect(await conflict.json()).toMatchObject({ kind: "conflict" });
  expect(await open(author, document.id)).toEqual(before);
});
