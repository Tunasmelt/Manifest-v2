import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { CanvasContent, Document, Page } from "@manifest/types";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

const databaseName = "manifest_feat024_test";
const defaultDatabaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const loopback = ["localhost", "127.0.0.1"];
const authUsers: string[] = [];
let app: App | undefined;
let pool: ReturnType<typeof createEditorPool> | undefined;
let handler: ReturnType<typeof createNeonEditorHandler>;
let emulator: URL;

beforeAll(async () => {
  const databaseUrl = new URL(process.env.MANIFEST_FEAT024_TEST_DATABASE_URL ?? defaultDatabaseUrl);
  if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
      !loopback.includes(databaseUrl.hostname) || databaseUrl.pathname !== `/${databaseName}` ||
      databaseUrl.search || databaseUrl.hash) {
    throw new Error("Neon typography acceptance tests require the dedicated loopback Postgres test database.");
  }
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  if (!authHost) throw new Error("Neon typography acceptance tests require the Firebase Auth emulator.");
  emulator = new URL("http://" + authHost);
  if (!loopback.includes(emulator.hostname) || !emulator.port) {
    throw new Error("Neon typography acceptance tests require a loopback Firebase Auth emulator.");
  }

  app = initializeApp({ projectId: "demo-manifest" }, "feat024-neon-typography-auth");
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
      email: `feat024-${randomUUID()}@example.test`,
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

function typography(documentId: string, typographyPreset: string, token?: string) {
  return command({ kind: "typography", documentId, typographyPreset }, token);
}

async function writingHistory(uid: string) {
  const { rows } = await pool!.query<{ date: string; word_count: number }>(
    "select date::text, word_count from manifest_editor.writing_sessions where user_id = $1 order by date", [uid],
  );
  return rows;
}

it("[REQ-093.a] lets only the signed-in owner change typography and returns the updated document", async () => {
  const { token: owner } = await signIn();
  const { token: other } = await signIn();
  const { document, page } = await create(owner);

  expect((await typography(document.id, "novel")).status).toBe(401);
  expect((await typography(document.id, "novel", other)).status).toBe(403);
  expect(await open(owner, document.id)).toEqual({ document, pages: [page] });

  const updated = await typography(document.id, "novel", owner).then(successful<Document>);
  expect(updated).toMatchObject({ id: document.id, ownerId: document.ownerId, typographyPreset: "novel" });
  expect(Date.parse(updated.updatedAt)).toBeGreaterThan(Date.parse(document.updatedAt));
});

it("[REQ-094.a] reopens with the new typography and read time while keeping pages and writing history unchanged", async () => {
  const { uid, token } = await signIn();
  const { document, page } = await create(token);
  const first = await save(token, page, "first ".repeat(190).trim());
  const second = await save(token, await append(token, document.id), "second ".repeat(190).trim());
  const before = await open(token, document.id);
  const history = await writingHistory(uid);
  expect(before.pages).toEqual([first, second]);
  expect(before.document).toMatchObject({ typographyPreset: "journal", wordCount: 380, readTimeMinutes: 1 });
  expect(history).toEqual([{ date: expect.any(String), word_count: 380 }]);

  const updated = await typography(document.id, "magazine", token).then(successful<Document>);
  const reopened = await open(token, document.id);
  expect(reopened.document).toEqual({
    ...before.document, typographyPreset: "magazine", readTimeMinutes: 2, updatedAt: updated.updatedAt,
  });
  expect(reopened.document).toEqual(updated);
  expect(reopened.pages).toEqual(before.pages);
  expect(await writingHistory(uid)).toEqual(history);
});

it("[EC-1] keeps the revision for the same typography and rejects an invalid preset without changes", async () => {
  const { token } = await signIn();
  const before = await create(token);

  const unchanged = await typography(before.document.id, "journal", token).then(successful<Document>);
  expect(unchanged).toEqual(before.document);
  const invalid = await typography(before.document.id, "invalid", token);
  expect(invalid.status).toBe(400);
  expect(await invalid.json()).toMatchObject({ kind: "invalid" });
  expect(await open(token, before.document.id)).toEqual({ document: before.document, pages: [before.page] });
});
