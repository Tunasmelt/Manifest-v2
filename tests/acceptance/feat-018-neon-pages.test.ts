import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { CanvasContent, Document, Page } from "@manifest/types";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

const databaseName = "manifest_feat018_test";
const defaultDatabaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const loopback = ["localhost", "127.0.0.1"];
const authUsers: string[] = [];
let app: App | undefined;
let pool: ReturnType<typeof createEditorPool> | undefined;
let handler: ReturnType<typeof createNeonEditorHandler>;
let emulator: URL;
let legacy: { author: Actor; page: Page };

interface Actor {
  uid: string;
  token: string;
}

function textContent(text: string): CanvasContent {
  return { blocks: [{
    type: "text", id: "body", x: 10, y: 10, width: 80, alignment: "left",
    content: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] }),
  }] };
}

async function signIn(): Promise<Actor> {
  const response = await fetch(new URL("/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key", emulator), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: `feat018-${randomUUID()}@example.test`,
      password: "local-emulator-test-only",
      returnSecureToken: true,
    }),
  });
  if (!response.ok) throw new Error(`Firebase Auth emulator signup returned ${response.status}.`);
  const { localId, idToken } = await response.json() as { localId: string; idToken: string };
  authUsers.push(localId);
  return { uid: localId, token: idToken };
}

beforeAll(async () => {
  const databaseUrl = new URL(process.env.MANIFEST_FEAT018_TEST_DATABASE_URL ?? defaultDatabaseUrl);
  if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
      !loopback.includes(databaseUrl.hostname) || databaseUrl.pathname !== `/${databaseName}` ||
      databaseUrl.search || databaseUrl.hash) {
    throw new Error("Neon page acceptance tests require the dedicated loopback Postgres test database.");
  }
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  if (!authHost) throw new Error("Neon page acceptance tests require the Firebase Auth emulator.");
  emulator = new URL("http://" + authHost);
  if (!loopback.includes(emulator.hostname) || !emulator.port) {
    throw new Error("Neon page acceptance tests require a loopback Firebase Auth emulator.");
  }

  app = initializeApp({ projectId: "demo-manifest" }, "feat018-neon-pages-auth");
  const auth = getAuth(app);
  const author = await signIn();
  pool = createEditorPool(databaseUrl.toString());
  const initial = await readFile(new URL("../../functions/neon/001-editor.sql", import.meta.url), "utf8");
  await applyEditorMigration(pool, "drop schema if exists manifest_editor cascade;\n" + initial);
  const documentId = randomUUID();
  const pageId = randomUUID();
  const timestamp = "2026-01-01T00:00:00.000Z";
  const content = textContent("The first page");
  await pool.query("insert into manifest_editor.profiles (id, username, display_name) values ($1, $2, $3)",
    [author.uid, "legacy_writer", "Legacy writer"]);
  await pool.query(
    `insert into manifest_editor.documents
       (id, owner_id, title, format, typography_preset, word_count, read_time_minutes, created_at, updated_at)
     values ($1, $2, 'Legacy document', 'portrait', 'journal', 3, 1, $3, $3)`,
    [documentId, author.uid, timestamp],
  );
  await pool.query("insert into manifest_editor.pages (id, document_id, content, created_at, updated_at) values ($1, $2, $3, $4, $4)",
    [pageId, documentId, JSON.stringify(content), timestamp]);
  legacy = { author, page: { id: pageId, documentId, position: 0, content, createdAt: timestamp, updatedAt: timestamp } };

  const migration = await readFile(new URL("../../functions/neon/002-pages.sql", import.meta.url), "utf8");
  await applyEditorMigration(pool, migration);
  handler = createNeonEditorHandler(pool, (token) => auth.verifyIdToken(token));
});

afterAll(async () => {
  try {
    if (app && authUsers.length) await getAuth(app).deleteUsers(authUsers);
  } finally {
    await Promise.all([app && deleteApp(app), pool?.end()]);
  }
});

function command(body: object, actor?: Actor): Promise<Response> {
  const headers = new Headers({ "content-type": "application/json" });
  if (actor) headers.set("authorization", `Bearer ${actor.token}`);
  return handler(new Request("http://localhost/editor", { method: "POST", headers, body: JSON.stringify(body) }));
}

async function successful<T>(response: Response): Promise<T> {
  const payload = await response.json() as { data: T };
  expect(response.status, JSON.stringify(payload)).toBe(200);
  expect(payload).toHaveProperty("data");
  return payload.data;
}

async function create(author: Actor) {
  return successful<{ document: Document; page: Page }>(
    await command({ kind: "create", format: "portrait", typographyPreset: "journal" }, author),
  );
}

async function open(author: Actor, documentId: string) {
  return successful<{ document: Document; pages: Page[] }>(await command({ kind: "open", documentId }, author));
}

async function append(author: Actor, documentId: string) {
  return successful<Page>(await command({ kind: "append", documentId }, author));
}

async function save(author: Actor, page: Page, content: CanvasContent) {
  return successful<Page>(await command({
    kind: "save", documentId: page.documentId, pageId: page.id, blocks: content.blocks,
    expectedUpdatedAt: page.updatedAt, timeZone: "UTC",
  }, author));
}

it("[REQ-075.a] lets only the author append a blank page to a private document", async () => {
  const author = await signIn();
  const other = await signIn();
  const { document, page } = await create(author);
  const request = { kind: "append", documentId: document.id };

  expect((await command(request)).status).toBe(401);
  const next = await append(author, document.id);
  expect((await command(request, other)).status).toBe(403);
  expect(next.id).not.toBe(page.id);
  expect(next).toMatchObject({ documentId: document.id, position: 1, content: { blocks: [] } });
  const reopened = await open(author, document.id);
  expect(reopened.pages).toEqual([page, next]);
  expect(reopened.document).toMatchObject({ pageCount: 2, wordCount: 0 });
});

it("[REQ-076.a] reopens the migrated first page in order and keeps document totals correct when saving the second page", async () => {
  const { author, page: first } = legacy;
  const before = await open(author, first.documentId);
  expect(before.pages).toEqual([first]);
  expect(before.document).toMatchObject({ pageCount: 1, wordCount: 3 });

  const second = await append(author, first.documentId);
  const content = textContent("word ".repeat(400).trim());
  const saved = await save(author, second, content);
  expect(saved).toMatchObject({ id: second.id, position: 1, content });
  const reopened = await open(author, first.documentId);
  expect(reopened.pages).toEqual([first, saved]);
  expect(reopened.document).toMatchObject({ pageCount: 2, wordCount: 403, readTimeMinutes: 2 });

  const revised = await save(author, saved, textContent("Shorter"));
  const final = await open(author, first.documentId);
  expect(final.pages).toEqual([first, revised]);
  expect(final.document).toMatchObject({ pageCount: 2, wordCount: 4, readTimeMinutes: 1 });
});

it("[EC-1] assigns concurrent appends distinct pages at consecutive positions", async () => {
  const author = await signIn();
  const { document, page } = await create(author);
  const results = await Promise.all([append(author, document.id), append(author, document.id)]);
  const pages = [page, ...results.sort((left, right) => left.position - right.position)];

  expect(pages.map(({ position }) => position)).toEqual([0, 1, 2]);
  expect(new Set(pages.map(({ id }) => id)).size).toBe(3);
  const reopened = await open(author, document.id);
  expect(reopened.pages).toEqual(pages);
  expect(reopened.document).toMatchObject({ pageCount: 3, wordCount: 0 });
});
