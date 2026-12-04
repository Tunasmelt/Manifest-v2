import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import type { ContentState, Document, Page } from "@manifest/types";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

// FEAT-007 ISS-1 (ADR-008, Phase 8 step 8): publication runs on Postgres through functions/neon/publish.ts,
// the Neon editor's publication commands, and a scheduled-publish Neon Function triggered every minute.

// The editor's loopback test database, shared with FEAT-017 and FEAT-006; the suite rebuilds its schema.
const databaseName = "manifest_feat017_test";
const defaultDatabaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const loopback = ["localhost", "127.0.0.1"];
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const publishModuleUrl = new URL("../../functions/neon/publish.ts", import.meta.url).href;
const minute = 60_000;
// Whole-minute times an hour ahead, so every scheduled time is in the future.
const start = Math.ceil(Date.now() / minute) * minute + 60 * minute;
const at = (offset: number) => new Date(start + offset * minute);

interface Publication {
  contentState: ContentState;
  draftToken: string | null;
  scheduledPublishAt: string | null;
  publishedAt: string | null;
}

type Pool = ReturnType<typeof createEditorPool>;

interface PublishModule {
  transitionDocument(pool: Pool, uid: string, id: string, nextState: ContentState, now?: Date, mood?: string | null): Promise<Publication>;
  scheduleDocumentPublish(pool: Pool, uid: string, id: string, publishAt: string, now?: Date): Promise<Publication>;
  cancelDocumentPublish(pool: Pool, uid: string, id: string, now?: Date): Promise<Publication>;
  publishScheduledDocuments(pool: Pool, now?: Date): Promise<number>;
  createScheduledPublishHandler(pool: Pool): (request: Request) => Promise<Response>;
}

interface Actor {
  uid: string;
  token: string;
}

const authUsers: string[] = [];
let app: App | undefined;
let pool: Pool | undefined;
let handler: ReturnType<typeof createNeonEditorHandler>;
let emulator: URL;
let publishMigration = false;

beforeAll(async () => {
  const databaseUrl = new URL(process.env.MANIFEST_TEST_DATABASE_URL ?? defaultDatabaseUrl);
  if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
      !loopback.includes(databaseUrl.hostname) || databaseUrl.pathname !== `/${databaseName}` ||
      databaseUrl.search || databaseUrl.hash) {
    throw new Error("Neon publish acceptance tests require the dedicated loopback Postgres test database.");
  }
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  if (!authHost) throw new Error("Neon publish acceptance tests require the Firebase Auth emulator.");
  emulator = new URL("http://" + authHost);
  if (!loopback.includes(emulator.hostname) || !emulator.port) {
    throw new Error("Neon publish acceptance tests require a loopback Firebase Auth emulator.");
  }

  app = initializeApp({ projectId: "demo-manifest" }, "feat007-neon-publish-auth");
  const auth = getAuth(app);
  pool = createEditorPool(databaseUrl.toString());
  await pool.query("drop schema if exists manifest_editor cascade");
  for (const filename of ["001-editor.sql", "002-pages.sql", "003-document-list.sql", "004-images.sql"]) {
    const sql = await readFile(new URL(`../../functions/neon/${filename}`, import.meta.url), "utf8");
    await applyEditorMigration(pool, sql);
  }
  let publishSql: string | undefined;
  try {
    publishSql = await readFile(new URL("../../functions/neon/005-publish.sql", import.meta.url), "utf8");
  } catch {
    publishSql = undefined; // Planned; each test asserts it was applied.
  }
  if (publishSql !== undefined) {
    await applyEditorMigration(pool, publishSql);
    publishMigration = true;
  }
  handler = createNeonEditorHandler(pool, (token) => auth.verifyIdToken(token));
});

beforeEach(async () => {
  // Scheduled publication acts on every due draft, so each test starts with no documents.
  await pool!.query("delete from manifest_editor.documents");
});

afterAll(async () => {
  try {
    if (app && authUsers.length) await getAuth(app).deleteUsers(authUsers);
  } finally {
    await Promise.all([app && deleteApp(app), pool?.end()]);
  }
});

async function publishing(): Promise<PublishModule> {
  expect(publishMigration, "functions/neon/005-publish.sql is applied").toBe(true);
  const module = await import(/* @vite-ignore */ publishModuleUrl).catch(() => undefined) as Partial<PublishModule> | undefined;
  expect(module, "functions/neon/publish.ts loads").toBeDefined();
  for (const name of [
    "transitionDocument", "scheduleDocumentPublish", "cancelDocumentPublish",
    "publishScheduledDocuments", "createScheduledPublishHandler",
  ] as const) {
    expect(typeof module![name], `functions/neon/publish.ts exports ${name}`).toBe("function");
  }
  return module as PublishModule;
}

async function signIn(): Promise<Actor> {
  const response = await fetch(new URL("/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key", emulator), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: `feat007-${randomUUID()}@example.test`,
      password: "local-emulator-test-only",
      returnSecureToken: true,
    }),
  });
  if (!response.ok) throw new Error(`Firebase Auth emulator signup returned ${response.status}.`);
  const { localId, idToken } = await response.json() as { localId: string; idToken: string };
  authUsers.push(localId);
  return { uid: localId, token: idToken };
}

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

async function create(actor: Actor): Promise<Document> {
  const created = await successful<{ document: Document; page: Page }>(
    await command({ kind: "create", format: "portrait", typographyPreset: "journal" }, actor),
  );
  return created.document;
}

async function open(actor: Actor, documentId: string): Promise<Document> {
  const opened = await successful<{ document: Document; pages: Page[] }>(await command({ kind: "open", documentId }, actor));
  return opened.document;
}

const stored = (document: Document) => ({
  contentState: document.contentState,
  scheduledPublishAt: document.scheduledPublishAt ?? null,
  publishedAt: document.publishedAt ?? null,
});

it("[REQ-027.a] an author can publish a draft and cannot publish a private document directly", async () => {
  const { transitionDocument } = await publishing();
  const author = await signIn();
  const other = await signIn();
  const privateDocument = await create(author);
  const draft = await create(author);

  await expect(transitionDocument(pool!, author.uid, privateDocument.id, "public", at(1)))
    .rejects.toMatchObject({ name: "DbError", kind: "invalid" });
  expect((await open(author, privateDocument.id)).contentState).toBe("private");

  await expect(transitionDocument(pool!, author.uid, draft.id, "draft", at(0)))
    .resolves.toMatchObject({ contentState: "draft" });
  await expect(transitionDocument(pool!, other.uid, draft.id, "public", at(1)))
    .rejects.toMatchObject({ name: "DbError", kind: "forbidden" });
  await expect(transitionDocument(pool!, author.uid, draft.id, "public", at(1)))
    .resolves.toMatchObject({ contentState: "public", scheduledPublishAt: null });
  expect((await open(author, draft.id)).contentState).toBe("public");
});

it("[REQ-027.b] rollback to draft and to private through the editor removes a reader's access to the document", async () => {
  await publishing();
  const author = await signIn();
  const reader = await signIn();
  const { id } = await create(author);
  const publication = (nextState: ContentState) => command({ kind: "publication", documentId: id, nextState }, author);

  expect(await successful<Publication>(await publication("draft"))).toMatchObject({ contentState: "draft" });
  expect(await successful<Publication>(await publication("public"))).toMatchObject({ contentState: "public" });
  expect(await open(reader, id)).toMatchObject({ id, contentState: "public" });

  expect(await successful<Publication>(await publication("draft"))).toMatchObject({ contentState: "draft" });
  expect((await command({ kind: "open", documentId: id }, reader)).status).toBe(403);
  expect(await successful<Publication>(await publication("private"))).toMatchObject({ contentState: "private" });
  expect((await command({ kind: "open", documentId: id }, reader)).status).toBe(403);
  expect((await open(author, id)).contentState).toBe("private");
});

it("[REQ-028.a] [ISS-1] the scheduled publish makes drafts due at or before its time public and leaves later drafts", async () => {
  const { scheduleDocumentPublish, publishScheduledDocuments } = await publishing();
  const author = await signIn();
  const documents = [await create(author), await create(author), await create(author)];
  for (const [index, document] of documents.entries()) {
    await expect(scheduleDocumentPublish(pool!, author.uid, document.id, at(index + 1).toISOString(), at(0)))
      .resolves.toMatchObject({ contentState: "draft", scheduledPublishAt: at(index + 1).toISOString() });
  }

  await expect(publishScheduledDocuments(pool!, at(2))).resolves.toBe(2);
  const reopened = await Promise.all(documents.map((document) => open(author, document.id)));
  expect(reopened.map((document) => [document.contentState, document.scheduledPublishAt ?? null])).toEqual([
    ["public", null],
    ["public", null],
    ["draft", at(3).toISOString()],
  ]);
});

it("[ISS-1] the publish Neon Function publishes due drafts on every request and runs every minute", async () => {
  const { scheduleDocumentPublish, createScheduledPublishHandler } = await publishing();
  const author = await signIn();
  const { id } = await create(author);
  const now = Date.now();
  await scheduleDocumentPublish(pool!, author.uid, id, new Date(now - minute).toISOString(), new Date(now - 2 * minute));
  const scheduled = createScheduledPublishHandler(pool!);

  const first = await scheduled(new Request("http://localhost/publish", { method: "POST" }));
  expect(first.status).toBe(200);
  expect(await first.json()).toEqual({ data: { published: 1 } });
  expect((await open(author, id)).contentState).toBe("public");
  const again = await scheduled(new Request("http://localhost/publish"));
  expect(await again.json()).toEqual({ data: { published: 0 } });

  const config = await readFile(resolve(repoRoot, "neon.ts"), "utf8");
  expect(config).toMatch(/["']?publish["']?\s*:/);
  expect(config).toContain("* * * * *");
  await expect(readFile(resolve(repoRoot, "functions/neon/publish-entry.ts"), "utf8")).resolves.toMatch(/createScheduledPublishHandler/);
});

it("[REQ-029.a] cancelling a scheduled publish through the editor clears the time and keeps a draft", async () => {
  const { publishScheduledDocuments } = await publishing();
  const author = await signIn();
  const { id } = await create(author);
  const publishAt = new Date(Date.now() + 60 * minute).toISOString();

  expect(await successful<Publication>(await command({ kind: "schedulePublish", documentId: id, publishAt }, author)))
    .toMatchObject({ contentState: "draft", scheduledPublishAt: publishAt });
  expect(await successful<Publication>(await command({ kind: "cancelSchedule", documentId: id }, author)))
    .toMatchObject({ contentState: "draft", scheduledPublishAt: null });
  expect(stored(await open(author, id))).toEqual({ contentState: "draft", scheduledPublishAt: null, publishedAt: null });

  await expect(publishScheduledDocuments(pool!, new Date(Date.now() + 120 * minute))).resolves.toBe(0);
  expect((await open(author, id)).contentState).toBe("draft");
});

it("[REQ-030.a] a document keeps its first published time after rollback and republishing", async () => {
  const { transitionDocument } = await publishing();
  const author = await signIn();
  const { id } = await create(author);
  const firstPublishedAt = at(1).toISOString();

  await transitionDocument(pool!, author.uid, id, "draft", at(0));
  await expect(transitionDocument(pool!, author.uid, id, "public", at(1)))
    .resolves.toMatchObject({ contentState: "public", publishedAt: firstPublishedAt });
  await expect(transitionDocument(pool!, author.uid, id, "draft", at(2)))
    .resolves.toMatchObject({ contentState: "draft", publishedAt: firstPublishedAt });
  await expect(transitionDocument(pool!, author.uid, id, "public", at(3)))
    .resolves.toMatchObject({ contentState: "public", publishedAt: firstPublishedAt });
  expect(stored(await open(author, id))).toEqual({ contentState: "public", scheduledPublishAt: null, publishedAt: firstPublishedAt });
});

it("[EC-1] rolling a scheduled draft back to private prevents publication when its time passes", async () => {
  const { scheduleDocumentPublish, transitionDocument, publishScheduledDocuments } = await publishing();
  const author = await signIn();
  const { id } = await create(author);

  await scheduleDocumentPublish(pool!, author.uid, id, at(3).toISOString(), at(1));
  await expect(transitionDocument(pool!, author.uid, id, "private", at(2)))
    .resolves.toMatchObject({ contentState: "private", scheduledPublishAt: null });
  await expect(publishScheduledDocuments(pool!, at(4))).resolves.toBe(0);
  expect(stored(await open(author, id))).toEqual({ contentState: "private", scheduledPublishAt: null, publishedAt: null });
});

it("[EC-2] running the scheduled publish again keeps the first published time", async () => {
  const { scheduleDocumentPublish, publishScheduledDocuments } = await publishing();
  const author = await signIn();
  const { id } = await create(author);

  await scheduleDocumentPublish(pool!, author.uid, id, at(1).toISOString(), at(0));
  await expect(publishScheduledDocuments(pool!, at(2))).resolves.toBe(1);
  const first = await open(author, id);
  expect(first.contentState).toBe("public");
  expect(Number.isFinite(Date.parse(first.publishedAt ?? ""))).toBe(true);

  await expect(publishScheduledDocuments(pool!, at(3))).resolves.toBe(0);
  const replayed = await open(author, id);
  expect(replayed.contentState).toBe("public");
  expect(replayed.publishedAt).toBe(first.publishedAt);
});

it("[ISS-1] the Neon publish modules and the web publish actions import no Firebase module", async () => {
  const files = [
    "functions/neon/publish.ts",
    "functions/neon/publish-entry.ts",
    "apps/web/lib/actions/publish.ts",
    "apps/web/app/api/documents/[id]/state/route.ts",
  ];
  const patterns = [
    /\b(?:import|export)\s[^;]*?\bfrom\s*["']([^"']+)["']/g,
    /\bimport\s*["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  const show = (file: string) => relative(repoRoot, file).replace(/\\/g, "/");
  const forbiddenPackage = (specifier: string) => /^(?:@firebase\/|firebase(?:-admin|-functions)?(?:\/|$))/.test(specifier);
  const forbiddenModules = ["apps/web/lib/server/firebase"].map((path) => resolve(repoRoot, path));
  const functionsSrc = resolve(repoRoot, "functions/src");
  const isForbiddenTarget = (target: string) =>
    forbiddenModules.some((module) => target === module || target.startsWith(module + ".") ||
      target === resolve(module, "index") || target.startsWith(resolve(module, "index") + ".")) ||
    target === functionsSrc || !relative(functionsSrc, target).startsWith("..");
  const targetOf = (file: string, specifier: string) => {
    if (specifier.startsWith(".")) return resolve(dirname(file), specifier);
    if (specifier.startsWith("@/")) return resolve(repoRoot, "apps/web", specifier.slice(2));
    return undefined;
  };

  const missing: string[] = [];
  const offending: string[] = [];
  for (const path of files) {
    const file = resolve(repoRoot, path);
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch {
      missing.push(path);
      continue;
    }
    const specifiers = [...new Set(patterns.flatMap((pattern) => [...text.matchAll(pattern)].map((match) => match[1]!)))];
    for (const specifier of specifiers) {
      const target = targetOf(file, specifier);
      if (forbiddenPackage(specifier) || (target !== undefined && isForbiddenTarget(target))) {
        offending.push(`${show(file)}: ${specifier}`);
      }
    }
  }
  expect({ missing, offending }).toEqual({ missing: [], offending: [] });
});
