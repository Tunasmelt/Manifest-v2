import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from "jose";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { CanvasContent, ContentState, Document, Page } from "@manifest/types";
import { createTokenVerifier } from "../../functions/neon/auth";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

// FEAT-009 ISS-1 (ADR-008, Phase 8 step 10): highlights, bookmarks and reading progress run on Postgres
// through functions/neon/007-reader.sql, functions/neon/reader.ts and the Neon editor's reader commands;
// GET /editor/images serves signed-out readers of public documents and draft links.

// The editor's loopback test database, shared with FEAT-017, FEAT-006, FEAT-007 and FEAT-008; the suite rebuilds its schemas.
const databaseName = "manifest_feat017_test";
const defaultDatabaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const loopback = ["localhost", "127.0.0.1"];
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const kid = "feat009-run-key";

type HighlightColor = "yellow" | "green" | "pink" | "blue";

interface Actor {
  uid: string;
  token: string;
}

interface HighlightInput {
  documentId: string;
  pageId: string;
  blockId: string;
  quote: string;
  startOffset: number;
  endOffset: number;
  color: HighlightColor;
}

interface ReaderHighlight extends HighlightInput {
  id: string;
  anchor: { startOffset: number; endOffset: number } | null;
}

interface ReaderState {
  highlights: ReaderHighlight[];
  pageNumber: number | null;
  bookmarked: boolean;
}

interface Opened {
  document: Document;
  pages: Page[];
}

interface UploadedImage {
  storagePath: string;
  imageWidth: number;
  imageHeight: number;
}

// The ObjectStore contract from FEAT-006 Agreed interfaces, held in memory.
class MemoryObjectStore {
  readonly objects = new Map<string, { bytes: Buffer; contentType: string }>();

  async put(bucket: string, key: string, bytes: Uint8Array, contentType: string): Promise<void> {
    this.objects.set(`${bucket}/${key}`, { bytes: Buffer.from(bytes), contentType });
  }

  async get(bucket: string, key: string): Promise<{ bytes: Uint8Array; contentType: string } | null> {
    const object = this.objects.get(`${bucket}/${key}`);
    return object ? { bytes: new Uint8Array(object.bytes), contentType: object.contentType } : null;
  }

  async delete(bucket: string, key: string): Promise<void> {
    this.objects.delete(`${bucket}/${key}`);
  }
}

type Pool = ReturnType<typeof createEditorPool>;

let jwksServer: Server | undefined;
let issuer: string;
let signingKey: CryptoKey;
let pool: Pool | undefined;
let handler: (request: Request) => Promise<Response>;
let png: Buffer;
let readerMigration = false;

beforeAll(async () => {
  const databaseUrl = new URL(process.env.MANIFEST_TEST_DATABASE_URL ?? defaultDatabaseUrl);
  if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
      !loopback.includes(databaseUrl.hostname) || databaseUrl.pathname !== `/${databaseName}` ||
      databaseUrl.search || databaseUrl.hash) {
    throw new Error("Neon reader acceptance tests require the dedicated loopback Postgres test database.");
  }
  png = await readFile(new URL("./fixtures/pixel.png", import.meta.url));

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
  const profilesSql = await readFile(new URL("../../functions/neon/migrations/0001-profiles.sql", import.meta.url), "utf8");
  await applyEditorMigration(pool, profilesSql);
  for (const filename of [
    "001-editor.sql", "002-pages.sql", "003-document-list.sql", "004-images.sql", "005-publish.sql", "006-collaborators.sql",
  ]) {
    const sql = await readFile(new URL(`../../functions/neon/${filename}`, import.meta.url), "utf8");
    await applyEditorMigration(pool, sql);
  }
  let readerSql: string | undefined;
  try {
    readerSql = await readFile(new URL("../../functions/neon/007-reader.sql", import.meta.url), "utf8");
  } catch {
    readerSql = undefined; // Planned; each reader test asserts it was applied.
  }
  if (readerSql !== undefined) {
    await applyEditorMigration(pool, readerSql);
    readerMigration = true;
  }
  const createEditor = createNeonEditorHandler as unknown as (
    pool: Pool, verify: unknown, options?: { store: MemoryObjectStore }) => (request: Request) => Promise<Response>;
  handler = createEditor(pool, verify, { store: new MemoryObjectStore() });
});

afterAll(async () => {
  await Promise.all([
    pool?.end(),
    jwksServer && new Promise<void>((done) => jwksServer!.close(() => done())),
  ]);
});

function readerTables() {
  expect(readerMigration, "functions/neon/007-reader.sql is applied").toBe(true);
}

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

// A signed-in reader with a manifest.profiles row, which highlights, bookmarks and progress reference.
async function reader(): Promise<Actor> {
  const actor = await signIn();
  await pool!.query(
    "insert into manifest.profiles (id, username, display_name) values ($1, $2, $3)",
    [actor.uid, "r" + randomUUID().replace(/-/g, "").slice(0, 20), "Reader"],
  );
  return actor;
}

function command(body: object, actor?: Actor): Promise<Response> {
  const headers = new Headers({ "content-type": "application/json" });
  if (actor) headers.set("authorization", `Bearer ${actor.token}`);
  return handler(new Request("http://localhost/editor", { method: "POST", headers, body: JSON.stringify(body) }));
}

function read(body: object): Promise<Response> {
  return handler(new Request("http://localhost/editor/read", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }));
}

async function successful<T>(response: Response): Promise<T> {
  const payload = await response.json() as { data: T };
  expect(response.status, JSON.stringify(payload)).toBe(200);
  expect(payload).toHaveProperty("data");
  return payload.data;
}

async function failed(response: Response, status: number, kind: string) {
  const payload = await response.json().catch(() => ({})) as { kind?: string };
  expect({ status: response.status, kind: payload.kind }).toEqual({ status, kind });
}

const open = async (actor: Actor, documentId: string) =>
  successful<Opened>(await command({ kind: "open", documentId }, actor));

const publication = async (actor: Actor, documentId: string, nextState: ContentState) =>
  successful<{ contentState: ContentState; draftToken: string | null }>(
    await command({ kind: "publication", documentId, nextState }, actor));

function textBlock(id: string, text: string): CanvasContent["blocks"][number] {
  return {
    type: "text", id, x: 10, y: 10, width: 80, alignment: "left",
    content: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] }),
  };
}

const save = (actor: Actor, page: Page, blocks: CanvasContent["blocks"]) => command({
  kind: "save", documentId: page.documentId, pageId: page.id, blocks,
  expectedUpdatedAt: page.updatedAt, timeZone: "UTC",
}, actor);

const prefix = "🌲 The trail passes ";
const quote = "the blue gate";
const originalText = prefix + quote + " at dusk.";
const blockId = "main-text";

// An author's document with `pageCount` pages, the first holding `originalText`, in the given state.
async function authored(state: ContentState, pageCount = 1) {
  const author = await signIn();
  const created = await successful<{ document: Document; page: Page }>(
    await command({ kind: "create", format: "portrait", typographyPreset: "journal" }, author));
  const documentId = created.document.id;
  await successful<Page>(await save(author, created.page, [textBlock(blockId, originalText)]));
  for (let index = 1; index < pageCount; index++) {
    await successful<Page>(await command({ kind: "append", documentId }, author));
  }
  let draftToken: string | null = null;
  if (state !== "private") draftToken = (await publication(author, documentId, "draft")).draftToken;
  if (state === "public") await publication(author, documentId, "public");
  const { pages } = await open(author, documentId);
  const highlight: HighlightInput = {
    documentId, pageId: pages[0]!.id, blockId, quote,
    startOffset: prefix.length, endOffset: (prefix + quote).length, color: "green",
  };
  return { author, documentId, pages, highlight, draftToken };
}

const listHighlights = async (actor: Actor, documentId: string) =>
  successful<ReaderHighlight[]>(await command({ kind: "highlights", documentId }, actor));

const readerState = async (actor: Actor, documentId: string) =>
  successful<ReaderState>(await command({ kind: "readerState", documentId }, actor));

const bookmark = async (actor: Actor, documentId: string, bookmarked: boolean) =>
  successful<{ bookmarked: boolean; bookmarkCount: number }>(await command({ kind: "bookmark", documentId, bookmarked }, actor));

async function authorEdits(author: Actor, documentId: string, text: string) {
  const { pages } = await open(author, documentId);
  await successful<Page>(await save(author, pages[0]!, [textBlock(blockId, text)]));
}

it("[REQ-035.a] a saved highlight is returned on reload with the same colour, quote, block and offsets", async () => {
  readerTables();
  const { documentId, highlight } = await authored("public");
  const someone = await reader();

  const saved = await successful<ReaderHighlight>(await command({ kind: "highlight", ...highlight }, someone));
  expect(saved).toMatchObject({ ...highlight, id: expect.any(String) });

  const expected = [expect.objectContaining({
    ...highlight, id: saved.id, anchor: { startOffset: highlight.startOffset, endOffset: highlight.endOffset },
  })];
  expect(await listHighlights(someone, documentId)).toEqual(expected);
  expect((await readerState(someone, documentId)).highlights).toEqual(expected);
  // Highlights are the reader's own.
  expect(await listHighlights(await reader(), documentId)).toEqual([]);
});

it("[REQ-036.a] after the author saves text before the quote, the highlight re-anchors to the new offsets", async () => {
  readerTables();
  const { author, documentId, highlight } = await authored("public");
  const someone = await reader();
  const saved = await successful<ReaderHighlight>(await command({ kind: "highlight", ...highlight }, someone));

  const insertion = "⛰️ Higher up, ";
  await authorEdits(author, documentId, insertion + originalText);

  expect(await listHighlights(someone, documentId)).toEqual([expect.objectContaining({
    id: saved.id, blockId, quote, startOffset: highlight.startOffset, endOffset: highlight.endOffset,
    anchor: { startOffset: highlight.startOffset + insertion.length, endOffset: highlight.endOffset + insertion.length },
  })]);
});

it("[REQ-036.b] after the author deletes the quote, the highlight is reported unanchored", async () => {
  readerTables();
  const { author, documentId, highlight } = await authored("public");
  const someone = await reader();
  const saved = await successful<ReaderHighlight>(await command({ kind: "highlight", ...highlight }, someone));

  await authorEdits(author, documentId, prefix + "the empty field at dusk.");

  expect(await listHighlights(someone, documentId)).toEqual([
    expect.objectContaining({ id: saved.id, blockId, quote, anchor: null }),
  ]);
});

it("[REQ-037.a] bookmarking twice keeps one bookmark; un-bookmarking removes it and lowers the document's bookmark count", async () => {
  readerTables();
  const { documentId } = await authored("public");
  const first = await reader();
  const second = await reader();

  expect(await bookmark(first, documentId, true)).toEqual({ bookmarked: true, bookmarkCount: 1 });
  expect(await bookmark(first, documentId, true)).toEqual({ bookmarked: true, bookmarkCount: 1 });
  expect(await bookmark(second, documentId, true)).toEqual({ bookmarked: true, bookmarkCount: 2 });
  expect((await readerState(first, documentId)).bookmarked).toBe(true);

  expect(await bookmark(first, documentId, false)).toEqual({ bookmarked: false, bookmarkCount: 1 });
  expect(await bookmark(first, documentId, false)).toEqual({ bookmarked: false, bookmarkCount: 1 });
  expect((await readerState(first, documentId)).bookmarked).toBe(false);
  expect((await readerState(second, documentId)).bookmarked).toBe(true);
});

it("[REQ-038.a] progress saved on page 3 is restored as page 3", async () => {
  readerTables();
  const { documentId } = await authored("public", 3);
  const someone = await reader();
  expect((await readerState(someone, documentId)).pageNumber).toBeNull();

  expect(await successful(await command({ kind: "progress", documentId, pageNumber: 3 }, someone))).toBeNull();
  expect((await readerState(someone, documentId)).pageNumber).toBe(3);
  // Progress is the reader's own.
  expect((await readerState(await reader(), documentId)).pageNumber).toBeNull();
});

it("[EC-1] a highlight with an empty quote is rejected as invalid and nothing is saved", async () => {
  readerTables();
  const { documentId, highlight } = await authored("public");
  const someone = await reader();

  await failed(await command({ kind: "highlight", ...highlight, quote: "", endOffset: highlight.startOffset }, someone), 400, "invalid");
  expect(await listHighlights(someone, documentId)).toEqual([]);
});

it("[EC-2] a signed-out reader reads a public document but cannot highlight or bookmark; a stranger is forbidden a private document", async () => {
  readerTables();
  const { documentId, highlight } = await authored("public");
  const opened = await successful<Opened>(await read({ documentId }));
  expect(opened.document).toMatchObject({ id: documentId, contentState: "public" });

  await failed(await command({ kind: "highlight", ...highlight }), 401, "forbidden");
  await failed(await command({ kind: "bookmark", documentId, bookmarked: true }), 401, "forbidden");
  // A signed-in reader can, and the signed-out attempts left no bookmark behind.
  const someone = await reader();
  await successful<ReaderHighlight>(await command({ kind: "highlight", ...highlight }, someone));
  expect(await bookmark(someone, documentId, true)).toEqual({ bookmarked: true, bookmarkCount: 1 });

  const hidden = await authored("private");
  const stranger = await reader();
  await failed(await command({ kind: "highlight", ...hidden.highlight }, stranger), 403, "forbidden");
  await failed(await command({ kind: "bookmark", documentId: hidden.documentId, bookmarked: true }, stranger), 403, "forbidden");
  await failed(await command({ kind: "progress", documentId: hidden.documentId, pageNumber: 1 }, stranger), 403, "forbidden");
  await failed(await command({ kind: "highlights", documentId: hidden.documentId }, stranger), 403, "forbidden");
  await failed(await command({ kind: "readerState", documentId: hidden.documentId }, stranger), 403, "forbidden");
});

function uploadImage(actor: Actor, documentId: string, pageId: string) {
  const query = new URLSearchParams({ documentId, pageId });
  return handler(new Request(`http://localhost/editor/images?${query}`, {
    method: "POST", headers: { "content-type": "image/png", authorization: `Bearer ${actor.token}` }, body: new Uint8Array(png),
  }));
}

function readImage(storagePath: string, options: { actor?: Actor; draftToken?: string } = {}) {
  const headers = new Headers();
  if (options.actor) headers.set("authorization", `Bearer ${options.actor.token}`);
  const query = options.draftToken === undefined ? "" : `?${new URLSearchParams({ draftToken: options.draftToken })}`;
  return handler(new Request(`http://localhost/editor/images/${storagePath}${query}`, { method: "GET", headers }));
}

// An author's document with an uploaded image placed on its first page.
async function illustrated() {
  const author = await signIn();
  const created = await successful<{ document: Document; page: Page }>(
    await command({ kind: "create", format: "portrait", typographyPreset: "journal" }, author));
  const image = await successful<UploadedImage>(await uploadImage(author, created.document.id, created.page.id));
  await successful<Page>(await save(author, created.page, [{ type: "image", id: "zone", x: 5, y: 15, width: 40, height: 25, ...image }]));
  return { author, documentId: created.document.id, image };
}

async function imageBytes(response: Response, label: string) {
  expect(response.status, label).toBe(200);
  expect(response.headers.get("content-type") ?? "", label).toMatch(/^image\/png\b/);
  expect(Buffer.from(await response.arrayBuffer()).equals(png), label).toBe(true);
}

it("[ISS-1] GET /editor/images serves a signed-out reader the image of a public document, and of a draft with its draft token", async () => {
  const { author, documentId, image } = await illustrated();
  expect((await readImage(image.storagePath)).status, "signed out, private").toBe(401);

  const { draftToken } = await publication(author, documentId, "draft");
  await imageBytes(await readImage(image.storagePath, { draftToken: draftToken! }), "signed out, draft with its token");
  expect((await readImage(image.storagePath, { draftToken: randomUUID() })).status, "signed out, draft with a wrong token").toBe(401);
  expect((await readImage(image.storagePath)).status, "signed out, draft without a token").toBe(401);

  await publication(author, documentId, "public");
  await imageBytes(await readImage(image.storagePath), "signed out, public");
  expect((await readImage(image.storagePath, { draftToken: draftToken! })).status, "signed out, public with the old token").toBe(200);

  await publication(author, documentId, "draft");
  await publication(author, documentId, "private");
  expect((await readImage(image.storagePath)).status, "signed out, private again").toBe(401);
  expect((await readImage(image.storagePath, { draftToken: draftToken! })).status, "signed out, private with the token").toBe(401);
  // A session keeps the FEAT-008 rules.
  expect((await readImage(image.storagePath, { actor: await signIn() })).status, "stranger, private").toBe(403);
  await imageBytes(await readImage(image.storagePath, { actor: author }), "owner, private");
});

// Imports a reader client file must not make for the highlights, bookmarks, progress and reader state it now gets from Neon.
it("[ISS-1] the web reader actions, web reader page, mobile reader and highlights module use no Firebase for reader activity", async () => {
  const anyFirebase = { firebase: true, modules: ["apps/web/lib/server/firebase", "apps/mobile/lib/firebase", "functions/src"] };
  const files: { path: string; app: "web" | "mobile" | "none"; firebase?: boolean; modules?: string[]; neon?: string }[] = [
    { path: "functions/neon/reader.ts", app: "none", ...anyFirebase },
    { path: "packages/db/src/highlights.ts", app: "none", ...anyFirebase },
    { path: "apps/web/lib/actions/highlights.ts", app: "web", ...anyFirebase, neon: "webNeonEditor" },
    { path: "apps/web/lib/actions/bookmarks.ts", app: "web", ...anyFirebase, neon: "webNeonEditor" },
    // Polls and comments in the reader stay on Firebase until Phase 8 step 12.
    { path: "apps/web/app/(reader)/read/[id]/page.tsx", app: "web", neon: "webNeonEditor" },
    { path: "apps/mobile/app/read/[id].tsx", app: "mobile", neon: "mobileNeonEditor" },
  ];
  const readerModules = ["functions/src/reader"];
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
    // The Firebase reader callable, by name.
    if (/\bsendReaderActivity\b|["']readerActivity["']/.test(text)) offending.push(`${entry.path}: readerActivity callable`);
    for (const match of text.matchAll(statement)) {
      const specifier = (match[4] ?? match[5] ?? match[6] ?? match[7])!;
      if (match[4] !== undefined && typeOnly(match[2], match[3])) continue;
      let target: string | undefined;
      if (specifier.startsWith(".")) target = resolve(dirname(file), specifier);
      else if (specifier.startsWith("@/") && entry.app !== "none") target = resolve(repoRoot, "apps", entry.app, specifier.slice(2));
      const bad = (target !== undefined && readerModules.some((module) => within(target!, module))) ||
        (entry.firebase === true && firebasePackage(specifier)) ||
        (target !== undefined && (entry.modules ?? []).some((module) => within(target!, module)));
      if (bad) offending.push(`${entry.path}: ${specifier}`);
    }
    if (entry.neon && !new RegExp(`\\b${entry.neon}\\b`).test(text)) notNeon.push(`${entry.path}: ${entry.neon}`);
  }
  expect({ missing, offending, notNeon }).toEqual({ missing: [], offending: [], notNeon: [] });
});
