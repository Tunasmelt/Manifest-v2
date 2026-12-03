import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { CanvasContent, Document, Page, Profile } from "@manifest/types";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

const databaseName = "manifest_feat017_test";
const defaultDatabaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const emulatorProject = "demo-manifest";
const loopback = ["localhost", "127.0.0.1"];

let app: App | undefined;
let pool: ReturnType<typeof createEditorPool> | undefined;
let handler: ReturnType<typeof createNeonEditorHandler>;
let emulator: URL;

interface Actor {
  uid: string;
  token: string;
}

interface CreatedDocument {
  document: Document;
  page: Page;
}

interface OpenDocument {
  document: Document;
  pages: Page[];
}

const authUsers: string[] = [];

beforeAll(async () => {
  const databaseUrl = new URL(process.env.MANIFEST_TEST_DATABASE_URL ?? defaultDatabaseUrl);
  if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
      !loopback.includes(databaseUrl.hostname) || databaseUrl.pathname !== `/${databaseName}`) {
    throw new Error("Neon editor acceptance tests require the dedicated loopback Postgres test database.");
  }

  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  if (!authHost) throw new Error("Neon editor acceptance tests require the Firebase Auth emulator.");
  emulator = new URL("http://" + authHost);
  if (!loopback.includes(emulator.hostname) || !emulator.port) {
    throw new Error("Neon editor acceptance tests require a loopback Firebase Auth emulator.");
  }

  pool = createEditorPool(databaseUrl.toString());
  const sql = await readFile(new URL("../../functions/neon/001-editor.sql", import.meta.url), "utf8");
  await applyEditorMigration(pool, sql);
  app = initializeApp({ projectId: emulatorProject }, "feat017-neon-editor-auth");
  const auth = getAuth(app);
  handler = createNeonEditorHandler(pool, (token) => auth.verifyIdToken(token));
});

afterAll(async () => {
  try {
    if (app && authUsers.length) await getAuth(app).deleteUsers(authUsers);
  } finally {
    await Promise.all([app && deleteApp(app), pool?.end()]);
  }
});

async function signIn(): Promise<Actor> {
  const endpoint = new URL("/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key", emulator);
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: `feat017-${randomUUID()}@example.test`,
      password: "local-emulator-test-only",
      returnSecureToken: true,
    }),
  });
  expect(response.ok).toBe(true);
  const { localId, idToken } = await response.json() as { localId: string; idToken: string };
  expect(typeof localId).toBe("string");
  expect(typeof idToken).toBe("string");
  authUsers.push(localId);
  return { uid: localId, token: idToken };
}

function command(body: object, actor?: Actor): Promise<Response> {
  const headers = new Headers({ "content-type": "application/json" });
  if (actor) headers.set("authorization", `Bearer ${actor.token}`);
  return handler(new Request("http://localhost/editor", { method: "POST", headers, body: JSON.stringify(body) }));
}

async function successful<T>(response: Response): Promise<T> {
  expect(response.ok, `Editor API responded with ${response.status}`).toBe(true);
  const payload = await response.json() as { data: T };
  expect(payload).toHaveProperty("data");
  return payload.data;
}

async function create(actor: Actor): Promise<CreatedDocument> {
  return successful(await command({ kind: "create", format: "portrait", typographyPreset: "journal" }, actor));
}

async function open(actor: Actor, documentId: string): Promise<OpenDocument> {
  return successful(await command({ kind: "open", documentId }, actor));
}

function pageContent(text: string): CanvasContent {
  return { blocks: [{
    type: "text", id: "body", x: 10, y: 10, width: 80, alignment: "left",
    content: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] }),
  }] };
}

function saveCommand(page: Page, content: CanvasContent) {
  return {
    kind: "save", documentId: page.documentId, pageId: page.id, blocks: content.blocks,
    expectedUpdatedAt: page.updatedAt, timeZone: "UTC",
  };
}

async function storedTotals(documentId: string) {
  const result = await pool!.query<{ word_count: number; page_count: number }>(
    "select word_count::int, page_count::int from manifest_editor.documents where id = $1", [documentId],
  );
  return result.rows[0];
}

async function writingWords(uid: string): Promise<number> {
  const result = await pool!.query<{ words: number }>(
    "select coalesce(sum(word_count), 0)::int as words from manifest_editor.writing_sessions where user_id = $1", [uid],
  );
  return result.rows[0]!.words;
}

it("[REQ-071.a] initializes the same Postgres profile twice for a verified Firebase user", async () => {
  const actor = await signIn();
  const first = await successful<Profile>(await command({ kind: "profile" }, actor));
  const second = await successful<Profile>(await command({ kind: "profile" }, actor));

  expect(first.id).toBe(actor.uid);
  expect(second).toEqual(first);
  const result = await pool!.query<{ count: number }>(
    "select count(*)::int as count from manifest_editor.profiles where id = $1", [actor.uid],
  );
  expect(result.rows[0]!.count).toBe(1);
});

it("[REQ-072.a] lets only the author reopen and save their private document", async () => {
  const author = await signIn();
  const { document, page } = await create(author);
  const other = await signIn();
  const openRequest = { kind: "open", documentId: document.id };
  const saveRequest = saveCommand(page, pageContent("Only the author can save"));

  expect(document).toMatchObject({ ownerId: author.uid, contentState: "private", pageCount: 1, wordCount: 0 });
  expect(page).toMatchObject({ documentId: document.id, position: 0, content: { blocks: [] } });
  expect(await open(author, document.id)).toEqual({ document, pages: [page] });
  expect((await command(openRequest)).status).toBe(401);
  expect((await command(saveRequest)).status).toBe(401);
  expect((await command(openRequest, other)).status).toBe(403);
  expect((await command(saveRequest, other)).status).toBe(403);
  expect(await open(author, document.id)).toEqual({ document, pages: [page] });
});

it("[REQ-073.a] saves matching page content, document totals and writing activity", async () => {
  const author = await signIn();
  const { document, page } = await create(author);
  const content = pageContent("Three words here");

  const saved = await successful<Page>(await command(saveCommand(page, content), author));
  expect(saved).toMatchObject({ id: page.id, documentId: document.id, content });
  expect(Date.parse(saved.updatedAt)).toBeGreaterThan(Date.parse(page.updatedAt));
  const reopened = await open(author, document.id);
  expect(reopened.pages).toEqual([saved]);
  expect(reopened.document).toMatchObject({ wordCount: 3, pageCount: 1 });
  expect(await storedTotals(document.id)).toEqual({ word_count: 3, page_count: 1 });
  expect(await writingWords(author.uid)).toBe(3);
});

it("[REQ-073.b] preserves exactly one winner when concurrent saves use the same revision", async () => {
  const author = await signIn();
  const { document, page } = await create(author);
  const edits = [
    { content: pageContent("First version"), words: 2 },
    { content: pageContent("A different version wins"), words: 4 },
  ];
  const outcomes = await Promise.all(edits.map(async (edit) => ({
    ...edit, response: await command(saveCommand(page, edit.content), author),
  })));

  const [winner] = outcomes.filter(({ response }) => response.ok);
  const [loser] = outcomes.filter(({ response }) => !response.ok);
  expect(outcomes.filter(({ response }) => response.ok)).toHaveLength(1);
  expect(loser!.response.status).toBe(409);
  expect(await loser!.response.json()).toMatchObject({ kind: "conflict" });
  const saved = await successful<Page>(winner!.response);
  expect(saved.content).toEqual(winner!.content);
  const reopened = await open(author, document.id);
  expect(reopened.pages).toEqual([saved]);
  expect(await storedTotals(document.id)).toEqual({ word_count: winner!.words, page_count: 1 });
  expect(await writingWords(author.uid)).toBe(winner!.words);
});

it("[EC-1] reopens the committed page and leaves statistics unchanged after a stale retry", async () => {
  const author = await signIn();
  const { document, page } = await create(author);
  const content = pageContent("This save already committed");
  const request = saveCommand(page, content);

  const acknowledgement = await command(request, author);
  expect(acknowledgement.ok).toBe(true);
  await acknowledgement.body?.cancel();

  const reopened = await open(author, document.id);
  expect(reopened.pages[0]).toMatchObject({ id: page.id, content });
  expect(reopened.pages[0]!.updatedAt).not.toBe(page.updatedAt);
  const retry = await command(request, author);
  expect(retry.status).toBe(409);
  expect(await retry.json()).toMatchObject({ kind: "conflict" });
  expect(await open(author, document.id)).toEqual(reopened);
  expect(await storedTotals(document.id)).toEqual({ word_count: 4, page_count: 1 });
  expect(await writingWords(author.uid)).toBe(4);
});
