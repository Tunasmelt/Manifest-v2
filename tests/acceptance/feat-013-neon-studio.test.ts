import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from "jose";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { ContentState, Document, Page } from "@manifest/types";
import { createTokenVerifier } from "../../functions/neon/auth";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

// FEAT-013 ISS-1 (ADR-008, Phase 8 step 14): writing sessions, the studio, the dashboard and the
// author home are read from Postgres through functions/neon/studio.ts and the POST /editor commands
// studio, dashboard, sessions and home. No new migration.
// The Firebase checks in feat-013-sessions-studio.test.ts stay until FEAT-025.

// The editor's loopback test database, shared with FEAT-017, FEAT-006 to FEAT-012; the suite rebuilds its schemas.
const databaseName = "manifest_feat017_test";
const defaultDatabaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const loopback = ["localhost", "127.0.0.1"];
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const kid = "feat013-run-key";
const day = 86_400_000;

interface Actor {
  uid: string;
  token: string;
}

interface WritingSession {
  date: string;
  wordCount: number;
}

interface StudioDocument extends Document {
  draftToken?: string | null;
  highlightCount: number;
  bookmarkCount: number;
  commentCount: number;
  pollVoteCount: number;
}

interface Studio {
  private: StudioDocument[];
  draft: StudioDocument[];
  scheduled: StudioDocument[];
  public: StudioDocument[];
}

interface Dashboard {
  documents: StudioDocument[];
  totals: { highlights: number; bookmarks: number; comments: number };
}

interface ArchiveDocument {
  id: string;
  title: string;
  format: string;
  content_state: ContentState;
  word_count: number;
  created_at: string;
}

interface AuthorHome {
  sessions: WritingSession[];
  counts: { total: number; public: number };
  archive: ArchiveDocument[];
}

interface Written {
  documentId: string;
  pageId: string;
  blockId: string;
}

type Pool = ReturnType<typeof createEditorPool>;

let jwksServer: Server | undefined;
let issuer: string;
let signingKey: CryptoKey;
let pool: Pool | undefined;
let handler: (request: Request) => Promise<Response>;

beforeAll(async () => {
  const databaseUrl = new URL(process.env.MANIFEST_TEST_DATABASE_URL ?? defaultDatabaseUrl);
  if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
      !loopback.includes(databaseUrl.hostname) || databaseUrl.pathname !== `/${databaseName}` ||
      databaseUrl.search || databaseUrl.hash) {
    throw new Error("Neon studio acceptance tests require the dedicated loopback Postgres test database.");
  }

  const pair = await generateKeyPair("EdDSA", { extractable: true });
  signingKey = pair.privateKey;
  const publicJwk = { ...(await exportJWK(pair.publicKey)), kid, alg: "EdDSA", use: "sig" };
  jwksServer = createServer((request, response) => {
    if (request.url === "/.well-known/jwks.json") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ keys: [publicJwk] }));
      return;
    }
    response.writeHead(404);
    response.end();
  });
  await new Promise<void>((done) => jwksServer!.listen(0, "127.0.0.1", done));
  issuer = `http://127.0.0.1:${(jwksServer.address() as AddressInfo).port}`;
  const verify = createTokenVerifier({ jwksUrl: `${issuer}/.well-known/jwks.json`, issuer });

  pool = createEditorPool(databaseUrl.toString());
  await pool.query("drop schema if exists manifest_editor cascade");
  await pool.query("drop schema if exists manifest cascade");
  for (const filename of ["0001-profiles.sql", "0002-avatars.sql"]) {
    const sql = await readFile(new URL(`../../functions/neon/migrations/${filename}`, import.meta.url), "utf8");
    await applyEditorMigration(pool, sql);
  }
  for (const filename of [
    "001-editor.sql", "002-pages.sql", "003-document-list.sql", "004-images.sql", "005-publish.sql",
    "006-collaborators.sql", "007-reader.sql", "008-discovery.sql", "009-interactions.sql", "010-anthologies.sql",
  ]) {
    const sql = await readFile(new URL(`../../functions/neon/${filename}`, import.meta.url), "utf8");
    await applyEditorMigration(pool, sql);
  }
  handler = createNeonEditorHandler(pool, verify);
}, 120_000);

afterAll(async () => {
  await Promise.all([
    pool?.end(),
    jwksServer && new Promise<void>((done) => jwksServer!.close(() => done())),
  ]);
});

const word = (letter = "w") => letter + randomBytes(10).toString("hex");

async function signIn(): Promise<Actor> {
  const uid = randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "EdDSA", kid })
    .setIssuer(issuer)
    .setSubject(uid)
    .setIssuedAt(now - 5)
    .setExpirationTime(now + 600)
    .sign(signingKey);
  return { uid, token };
}

// A signed-in user with a manifest.profiles row, which reader activity and comments reference.
async function person(displayName = "River Writer"): Promise<Actor> {
  const actor = await signIn();
  await pool!.query(
    "insert into manifest.profiles (id, username, display_name) values ($1, $2, $3)",
    [actor.uid, word("u"), displayName],
  );
  return actor;
}

function command(body: object, actor?: Actor | "invalid"): Promise<Response> {
  const headers = new Headers({ "content-type": "application/json" });
  if (actor === "invalid") headers.set("authorization", "Bearer not-a-session");
  else if (actor) headers.set("authorization", `Bearer ${actor.token}`);
  return handler(new Request("http://localhost/editor", { method: "POST", headers, body: JSON.stringify(body) }));
}

function interact(body: object, actor: Actor): Promise<Response> {
  const headers = new Headers({ "content-type": "application/json", authorization: `Bearer ${actor.token}` });
  return handler(new Request("http://localhost/editor/interact", { method: "POST", headers, body: JSON.stringify(body) }));
}

async function successful<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => ({})) as { data: T };
  expect(response.status, JSON.stringify(payload)).toBe(200);
  expect(payload).toHaveProperty("data");
  return payload.data;
}

async function failed(response: Response, status: number, kind: string, label?: string) {
  const payload = await response.json().catch(() => ({})) as { kind?: string };
  expect({ status: response.status, kind: payload.kind }, label).toEqual({ status, kind });
}

// The Gregorian date of an instant in an IANA time zone, as YYYY-MM-DD.
function localDate(timeZone: string, at = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(at);
  const part = (type: string) => parts.find((entry) => entry.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

const paragraph = (blockId: string, text: string) => ({
  type: "text", id: blockId, x: 24, y: 32, width: 320, alignment: "left",
  content: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] }),
});

async function create(owner: Actor): Promise<{ document: Document; page: Page }> {
  return successful<{ document: Document; page: Page }>(
    await command({ kind: "create", format: "portrait", typographyPreset: "journal" }, owner));
}

async function save(owner: Actor, page: Page, blockId: string, text: string, timeZone?: string): Promise<Page> {
  return successful<Page>(await command({
    kind: "save", documentId: page.documentId, pageId: page.id, expectedUpdatedAt: page.updatedAt,
    ...(timeZone !== undefined && { timeZone }), blocks: [paragraph(blockId, text)],
  }, owner));
}

const publication = async (actor: Actor, documentId: string, nextState: ContentState) =>
  successful<unknown>(await command({ kind: "publication", documentId, nextState }, actor));

// An author's titled one-page document with one sentence, in the given state, through the editor's commands.
async function authored(owner: Actor, title: string, state: ContentState = "public"): Promise<Written> {
  const created = await create(owner);
  const blockId = randomUUID();
  await save(owner, created.page, blockId, "We stopped to watch the river.", "UTC");
  await successful<unknown>(await command({ kind: "rename", documentId: created.document.id, title }, owner));
  if (state !== "private") await publication(owner, created.document.id, "draft");
  if (state === "public") await publication(owner, created.document.id, "public");
  return { documentId: created.document.id, pageId: created.page.id, blockId };
}

const sessions = async (actor: Actor) => successful<WritingSession[]>(await command({ kind: "sessions" }, actor));
const studio = async (actor: Actor) => successful<Studio>(await command({ kind: "studio" }, actor));
const dashboard = async (actor: Actor) => successful<Dashboard>(await command({ kind: "dashboard" }, actor));
const home = async (actor: Actor) => successful<AuthorHome>(await command({ kind: "home" }, actor));

const ids = (documents: { id: string }[]) => documents.map(({ id }) => id);

async function highlight(reader: Actor, at: Written) {
  await successful<unknown>(await command({
    kind: "highlight", documentId: at.documentId, pageId: at.pageId, blockId: at.blockId,
    quote: "watch the river", startOffset: 14, endOffset: 29, color: "green",
  }, reader));
}

async function bookmark(reader: Actor, at: Written) {
  await successful<unknown>(await command({ kind: "bookmark", documentId: at.documentId, bookmarked: true }, reader));
}

async function comment(reader: Actor, at: Written) {
  await successful<unknown>(await interact({ kind: "addComment", ...at, body: "The last sentence stayed with me." }, reader));
}

it("[REQ-057.a] two saves on the same local date add up into one writing session", async () => {
  const writer = await person();
  const zone = "Asia/Dubai";
  const today = localDate(zone);
  const { page } = await create(writer);
  const blockId = randomUUID();

  const first = await save(writer, page, blockId, "pine trail", zone);
  const second = await save(writer, first, blockId, "pine trail and river", zone);
  expect(await sessions(writer)).toEqual([{ date: today, wordCount: 4 }]);

  // A save that adds no words leaves the session as it was.
  await save(writer, second, blockId, "pine trail and river", zone);
  expect(await sessions(writer)).toEqual([{ date: today, wordCount: 4 }]);
  // Another writer's session is not returned.
  expect(await sessions(await person())).toEqual([]);
});

it("[EC-1] a save near midnight counts on the writer's local date, not the UTC date", async () => {
  // UTC+14 and UTC-12 are 26 hours apart, so at any instant one of them is on a different date from UTC.
  const utcToday = localDate("UTC");
  const zone = ["Pacific/Kiritimati", "Etc/GMT+12"].find((candidate) => localDate(candidate) !== utcToday)!;
  const expected = localDate(zone);
  expect(expected).not.toBe(utcToday);

  const writer = await person();
  const { page } = await create(writer);
  await save(writer, page, randomUUID(), "midnight notes", zone);
  expect(await sessions(writer)).toEqual([{ date: expected, wordCount: 2 }]);
});

it("[REQ-059.a] the studio returns private, draft, scheduled and public groups with no document in two groups", async () => {
  const owner = await person();
  const older = await authored(owner, "Notes for later", "private");
  const newer = await authored(owner, "Morning pages", "private");
  const draft = await authored(owner, "Work in progress", "draft");
  const scheduled = await authored(owner, "Out on Friday", "draft");
  const publishAt = new Date(Date.now() + 7 * day).toISOString();
  await successful<unknown>(await command({ kind: "schedulePublish", documentId: scheduled.documentId, publishAt }, owner));
  const published = await authored(owner, "By the river", "public");
  // Renaming the older private document makes it the most recently updated.
  await successful<unknown>(await command({ kind: "rename", documentId: older.documentId, title: "Notes, revised" }, owner));
  await authored(await person(), "Another author's document", "private");

  const groups = await studio(owner);
  expect({
    private: ids(groups.private), draft: ids(groups.draft), scheduled: ids(groups.scheduled), public: ids(groups.public),
  }).toEqual({
    private: [older.documentId, newer.documentId],
    draft: [draft.documentId],
    scheduled: [scheduled.documentId],
    public: [published.documentId],
  });
  expect(groups.scheduled[0]).toMatchObject({ contentState: "draft", scheduledPublishAt: publishAt });
  expect(groups.draft[0]!.draftToken, "a draft carries its draft link token").toEqual(expect.any(String));
  const all = [...groups.private, ...groups.draft, ...groups.scheduled, ...groups.public].map(({ id }) => id);
  expect(new Set(all).size, "no document in two groups").toBe(all.length);
});

it("[REQ-060.a] dashboard totals equal the summed highlight, bookmark and comment counts across the author's documents", async () => {
  const owner = await person();
  const first = await authored(owner, "By the river");
  const second = await authored(owner, "Up the hill");
  const quiet = await authored(owner, "Notes for later", "private");
  const readers = [await person("Reader One"), await person("Reader Two"), await person("Reader Three")];

  // First: 2 highlights, 1 bookmark, 3 comments. Second: 1 highlight, 2 bookmarks, 1 comment.
  await highlight(readers[0]!, first);
  await highlight(readers[1]!, first);
  await bookmark(readers[0]!, first);
  for (const reader of readers) await comment(reader, first);
  await highlight(readers[2]!, second);
  await bookmark(readers[1]!, second);
  await bookmark(readers[2]!, second);
  await comment(readers[0]!, second);

  // Another author's activity is excluded.
  const other = await person();
  const elsewhere = await authored(other, "Another author's document");
  await highlight(readers[0]!, elsewhere);
  await bookmark(readers[0]!, elsewhere);
  await comment(readers[0]!, elsewhere);

  const { documents, totals } = await dashboard(owner);
  expect(totals).toEqual({ highlights: 3, bookmarks: 3, comments: 4 });
  expect(new Set(ids(documents))).toEqual(new Set([first.documentId, second.documentId, quiet.documentId]));
  const counts = Object.fromEntries(documents.map((document) => [document.id, {
    highlightCount: document.highlightCount, bookmarkCount: document.bookmarkCount, commentCount: document.commentCount,
  }]));
  expect(counts).toEqual({
    [first.documentId]: { highlightCount: 2, bookmarkCount: 1, commentCount: 3 },
    [second.documentId]: { highlightCount: 1, bookmarkCount: 2, commentCount: 1 },
    [quiet.documentId]: { highlightCount: 0, bookmarkCount: 0, commentCount: 0 },
  });
});

it("[EC-2] an author with no documents gets zero totals and empty groups, not an error", async () => {
  const other = await person();
  const elsewhere = await authored(other, "Another author's document");
  await bookmark(await person(), elsewhere);
  const newcomer = await person();

  expect(await dashboard(newcomer)).toEqual({ documents: [], totals: { highlights: 0, bookmarks: 0, comments: 0 } });
  expect(await studio(newcomer)).toEqual({ private: [], draft: [], scheduled: [], public: [] });
  expect(await home(newcomer)).toEqual({ sessions: [], counts: { total: 0, public: 0 }, archive: [] });
});

it("[ISS-1] the home command returns the author's sessions, counts and archive of documents older than 7 days, newest first", async () => {
  const owner = await person();
  const recent = await authored(owner, "This week", "draft");
  const tenDays = await authored(owner, "Ten days ago", "public");
  const twentyDays = await authored(owner, "Twenty days ago", "private");
  const backdated = new Map([
    [tenDays.documentId, new Date(Date.now() - 10 * day).toISOString()],
    [twentyDays.documentId, new Date(Date.now() - 20 * day).toISOString()],
  ]);
  for (const [id, createdAt] of backdated) {
    await pool!.query("update manifest_editor.documents set created_at = $1 where id = $2", [createdAt, id]);
  }
  const other = await person();
  const foreign = await authored(other, "Another author's document", "public");
  await pool!.query("update manifest_editor.documents set created_at = $1 where id = $2",
    [new Date(Date.now() - 30 * day).toISOString(), foreign.documentId]);

  const data = await home(owner);
  expect(data.counts).toEqual({ total: 3, public: 1 });
  expect(data.sessions).toEqual([{ date: localDate("UTC"), wordCount: 18 }]);
  expect(data.sessions).toEqual(await sessions(owner));
  expect(data.archive.map(({ created_at, ...rest }) => ({ ...rest, created_at: new Date(created_at).toISOString() })))
    .toEqual([
      { id: tenDays.documentId, title: "Ten days ago", format: "portrait", content_state: "public", word_count: 6,
        created_at: backdated.get(tenDays.documentId) },
      { id: twentyDays.documentId, title: "Twenty days ago", format: "portrait", content_state: "private", word_count: 6,
        created_at: backdated.get(twentyDays.documentId) },
    ]);
  expect(ids(data.archive)).not.toContain(recent.documentId);

  // The archive keeps at most 60 documents, the newest first.
  const prolific = await person();
  const made: string[] = [];
  for (let index = 0; index < 61; index += 1) made.push((await create(prolific)).document.id);
  for (const [index, id] of made.entries()) {
    await pool!.query("update manifest_editor.documents set created_at = $1 where id = $2",
      [new Date(Date.now() - (8 + index) * day).toISOString(), id]);
  }
  const capped = await home(prolific);
  expect(capped.counts).toEqual({ total: 61, public: 0 });
  expect(ids(capped.archive)).toEqual(made.slice(0, 60));
});

it("[ISS-1] the studio, dashboard, sessions and home commands need a session and answer the signed-in caller", async () => {
  const owner = await person();
  await authored(owner, "By the river");
  for (const kind of ["studio", "dashboard", "sessions", "home"]) {
    for (const session of [undefined, "invalid"] as const) {
      await failed(await command({ kind }, session), 401, "forbidden", `${kind}, ${session ?? "no session"}`);
    }
    const payload = await successful<unknown>(await command({ kind }, owner));
    expect(payload, kind).not.toBeNull();
  }
});

// Imports a studio or home client file must not make for the figures it now gets from Neon.
it("[ISS-1] the web studio and dashboard pages and the mobile home and profile use the Neon editor clients and no Firebase or functions/src", async () => {
  const webNeon = "apps/web/lib/server/neon-editor";
  const mobileNeon = "apps/mobile/lib/neon-editor";
  const firebaseModules = ["apps/web/lib/server/firebase", "apps/mobile/lib/firebase", "functions/src"];
  const files: { path: string; app: "web" | "mobile"; neon: string; kinds: string[] }[] = [
    { path: "apps/web/app/(app)/studio/page.tsx", app: "web", neon: webNeon, kinds: ["studio"] },
    { path: "apps/web/app/(app)/dashboard/page.tsx", app: "web", neon: webNeon, kinds: ["dashboard", "sessions"] },
    { path: "apps/mobile/app/(tabs)/home/index.tsx", app: "mobile", neon: mobileNeon, kinds: ["home", "open"] },
    { path: "apps/mobile/app/(tabs)/profile/index.tsx", app: "mobile", neon: mobileNeon, kinds: ["studio", "sessions"] },
  ];
  const statement = /\b(import|export)\s+(type\s+)?([^;]*?)\bfrom\s*["']([^"']+)["']|\bimport\s*["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)|\brequire\s*\(\s*["']([^"']+)["']\s*\)/g;
  const typeOnly = (typeKeyword: string | undefined, clause: string | undefined) => {
    if (typeKeyword) return true;
    const named = clause?.trim().match(/^\{([^}]*)\}$/);
    if (!named) return false;
    const names = named[1]!.split(",").map((name) => name.trim()).filter(Boolean);
    return names.length > 0 && names.every((name) => name.startsWith("type "));
  };
  const firebasePackage = (specifier: string) => /^(?:@firebase\/|firebase(?:-admin|-functions)?(?:\/|$))/.test(specifier);
  const within = (target: string, module: string) => {
    const base = resolve(repoRoot, module);
    return target === base || target.startsWith(base + ".") || !relative(base, target).startsWith("..");
  };

  const missing: string[] = [];
  const offending: string[] = [];
  const notNeon: string[] = [];
  for (const entry of files) {
    const file = resolve(repoRoot, entry.path);
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch {
      missing.push(entry.path);
      continue;
    }
    if (/\bfirebaseDb\s*\(/.test(text)) offending.push(`${entry.path}: firebaseDb()`);
    if (/\bmobileFirebase\s*\(/.test(text)) offending.push(`${entry.path}: mobileFirebase()`);
    if (/\bhttpsCallable\s*[<(]/.test(text)) offending.push(`${entry.path}: httpsCallable`);
    let usesNeon = false;
    for (const match of text.matchAll(statement)) {
      const specifier = (match[4] ?? match[5] ?? match[6] ?? match[7])!;
      let target: string | undefined;
      if (specifier.startsWith(".")) target = resolve(dirname(file), specifier);
      else if (specifier.startsWith("@/")) target = resolve(repoRoot, "apps", entry.app, specifier.slice(2));
      const typeImport = match[4] !== undefined && typeOnly(match[2], match[3]);
      if (!typeImport && target !== undefined && within(target, entry.neon)) usesNeon = true;
      if (typeImport) continue;
      const bad = firebasePackage(specifier) ||
        (target !== undefined && firebaseModules.some((module) => within(target!, module)));
      if (bad) offending.push(`${entry.path}: ${specifier}`);
    }
    if (!usesNeon) notNeon.push(`${entry.path}: ${entry.neon}`);
    // Each editor command the screen needs is named in the screen or in its Neon client.
    const client = await readFile(resolve(repoRoot, `${entry.neon}.ts`), "utf8").catch(() => "");
    for (const kind of entry.kinds) {
      if (!new RegExp(`["'\`]${kind}["'\`]`).test(text + "\n" + client)) notNeon.push(`${entry.path}: kind "${kind}"`);
    }
  }
  expect({ missing, offending, notNeon }).toEqual({ missing: [], offending: [], notNeon: [] });
});
