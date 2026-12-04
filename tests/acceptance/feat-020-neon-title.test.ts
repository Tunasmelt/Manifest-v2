import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { CanvasContent, Document, Page } from "@manifest/types";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

const databaseName = "manifest_feat020_test";
const defaultDatabaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const loopback = ["localhost", "127.0.0.1"];
const authUsers: string[] = [];
let app: App | undefined;
let pool: ReturnType<typeof createEditorPool> | undefined;
let handler: ReturnType<typeof createNeonEditorHandler>;
let emulator: URL;

beforeAll(async () => {
  const databaseUrl = new URL(process.env.MANIFEST_FEAT020_TEST_DATABASE_URL ?? defaultDatabaseUrl);
  if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
      !loopback.includes(databaseUrl.hostname) || databaseUrl.pathname !== `/${databaseName}` ||
      databaseUrl.search || databaseUrl.hash) {
    throw new Error("Neon title acceptance tests require the dedicated loopback Postgres test database.");
  }
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  if (!authHost) throw new Error("Neon title acceptance tests require the Firebase Auth emulator.");
  emulator = new URL("http://" + authHost);
  if (!loopback.includes(emulator.hostname) || !emulator.port) {
    throw new Error("Neon title acceptance tests require a loopback Firebase Auth emulator.");
  }

  app = initializeApp({ projectId: "demo-manifest" }, "feat020-neon-title-auth");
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
      email: `feat020-${randomUUID()}@example.test`,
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

function open(token: string, documentId: string) {
  return command({ kind: "open", documentId }, token).then(successful<{ document: Document; pages: Page[] }>);
}

function rename(token: string, documentId: string, title: string) {
  return command({ kind: "rename", documentId, title }, token).then(successful<Document>);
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

it("[REQ-081.a] allows only the author to rename a private document and normalises valid titles", async () => {
  const author = await signIn();
  const other = await signIn();
  const { document } = await create(author);
  const documentId = document.id;
  const request = { kind: "rename", documentId, title: "  Morning pages  " };

  expect((await command(request)).status).toBe(401);
  expect(await rename(author, documentId, request.title)).toMatchObject({ id: documentId, title: "Morning pages" });
  expect((await command(request, other)).status).toBe(403);
  for (const body of [{ kind: "rename", documentId }, { kind: "rename", documentId, title: 23 }]) {
    const response = await command(body, author);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ kind: "invalid" });
  }
  expect((await open(author, documentId)).document.title).toBe("Morning pages");
  expect(await rename(author, documentId, " \t ")).toMatchObject({ id: documentId, title: "Untitled" });
});

it("[REQ-082.a] reopens and lists a renamed document without changing its pages or totals", async () => {
  const author = await signIn();
  const { document, page } = await create(author);
  const second = await successful<Page>(await command({ kind: "append", documentId: document.id }, author));
  await save(author, page, "One two three");
  await save(author, second, "Four five");
  const before = await open(author, document.id);
  expect(before.document).toMatchObject({ pageCount: 2, wordCount: 5, readTimeMinutes: 1 });

  const renamed = await rename(author, document.id, "Morning notes");
  expect(Date.parse(renamed.updatedAt)).toBeGreaterThan(Date.parse(before.document.updatedAt));
  const expected = { ...before.document, title: "Morning notes", updatedAt: renamed.updatedAt };
  expect(renamed).toEqual(expected);
  expect(await open(author, document.id)).toEqual({ document: expected, pages: before.pages });
  const listing = await successful<{ items: Document[] }>(await command({ kind: "list" }, author));
  expect(listing.items).toEqual([expected]);
  expect(await rename(author, document.id, "  Morning notes  ")).toEqual(expected);
});

it("[EC-1] preserves the renamed document and its totals during a concurrent page save", async () => {
  const author = await signIn();
  const { document, page } = await create(author);
  const first = await save(author, page, "One two three");
  const second = await successful<Page>(await command({ kind: "append", documentId: document.id }, author));

  const [, saved] = await Promise.all([
    rename(author, document.id, "Afternoon notes"),
    save(author, second, "Four five six seven"),
  ]);
  const reopened = await open(author, document.id);
  expect(reopened.document).toMatchObject({ title: "Afternoon notes", pageCount: 2, wordCount: 7, readTimeMinutes: 1 });
  expect(reopened.pages).toEqual([first, saved]);
});
