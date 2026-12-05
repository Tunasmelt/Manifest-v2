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

// FEAT-012 ISS-1 (ADR-008, Phase 8 step 13): anthologies and their entries run on Postgres
// through functions/neon/010-anthologies.sql, functions/neon/anthologies.ts, POST /editor/anthology
// and anthology covers on POST /editor/images?anthologyId=.
// The Firebase checks in feat-012-anthologies.test.ts stay until FEAT-025.

// The editor's loopback test database, shared with FEAT-017, FEAT-006 to FEAT-011; the suite rebuilds its schemas.
const databaseName = "manifest_feat017_test";
const defaultDatabaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const loopback = ["localhost", "127.0.0.1"];
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const kid = "feat012-run-key";

interface Actor {
  uid: string;
  token: string;
}

interface DocumentSummary {
  id: string;
  title: string;
  format: string;
  wordCount: number;
  pageCount: number;
  readTimeMinutes: number;
  contentState: ContentState;
}

interface AnthologyEntry {
  documentId: string;
  position: number;
  chapterTitle?: string | null;
  chapterNote?: string | null;
  document: DocumentSummary;
}

interface Anthology {
  id: string;
  ownerId: string;
  title: string;
  tagline?: string | null;
  contentState: ContentState;
  coverImageUrl?: string | null;
  entries: AnthologyEntry[];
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
let store: MemoryObjectStore;
let handler: (request: Request) => Promise<Response>;
let png: Buffer;
let anthologyMigration = false;

beforeAll(async () => {
  const databaseUrl = new URL(process.env.MANIFEST_TEST_DATABASE_URL ?? defaultDatabaseUrl);
  if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
      !loopback.includes(databaseUrl.hostname) || databaseUrl.pathname !== `/${databaseName}` ||
      databaseUrl.search || databaseUrl.hash) {
    throw new Error("Neon anthology acceptance tests require the dedicated loopback Postgres test database.");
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
  for (const filename of ["0001-profiles.sql", "0002-avatars.sql"]) {
    const sql = await readFile(new URL(`../../functions/neon/migrations/${filename}`, import.meta.url), "utf8");
    await applyEditorMigration(pool, sql);
  }
  for (const filename of [
    "001-editor.sql", "002-pages.sql", "003-document-list.sql", "004-images.sql", "005-publish.sql",
    "006-collaborators.sql", "007-reader.sql", "008-discovery.sql", "009-interactions.sql",
  ]) {
    const sql = await readFile(new URL(`../../functions/neon/${filename}`, import.meta.url), "utf8");
    await applyEditorMigration(pool, sql);
  }
  let anthologySql: string | undefined;
  try {
    anthologySql = await readFile(new URL("../../functions/neon/010-anthologies.sql", import.meta.url), "utf8");
  } catch {
    anthologySql = undefined; // Planned; each anthology test asserts it was applied.
  }
  if (anthologySql !== undefined) {
    await applyEditorMigration(pool, anthologySql);
    anthologyMigration = true;
  }
  store = new MemoryObjectStore();
  const createEditor = createNeonEditorHandler as unknown as (
    pool: Pool, verify: unknown, options?: { store: MemoryObjectStore }) => (request: Request) => Promise<Response>;
  handler = createEditor(pool, verify, { store });
}, 120_000);

afterAll(async () => {
  await Promise.all([
    pool?.end(),
    jwksServer && new Promise<void>((done) => jwksServer!.close(() => done())),
  ]);
});

function anthologyTables() {
  expect(anthologyMigration, "functions/neon/010-anthologies.sql is applied").toBe(true);
}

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

// A signed-in author with a manifest.profiles row, which anthologies reference.
async function author(): Promise<Actor> {
  const actor = await signIn();
  await pool!.query(
    "insert into manifest.profiles (id, username, display_name) values ($1, $2, $3)",
    [actor.uid, word("u"), "River Writer"],
  );
  return actor;
}

function command(body: object, actor?: Actor): Promise<Response> {
  const headers = new Headers({ "content-type": "application/json" });
  if (actor) headers.set("authorization", `Bearer ${actor.token}`);
  return handler(new Request("http://localhost/editor", { method: "POST", headers, body: JSON.stringify(body) }));
}

function anthology(body: object, actor?: Actor | "invalid"): Promise<Response> {
  const headers = new Headers({ "content-type": "application/json" });
  if (actor === "invalid") headers.set("authorization", "Bearer not-a-session");
  else if (actor) headers.set("authorization", `Bearer ${actor.token}`);
  return handler(new Request("http://localhost/editor/anthology", { method: "POST", headers, body: JSON.stringify(body) }));
}

async function successful<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => ({})) as { data: T };
  expect(response.status, JSON.stringify(payload)).toBe(200);
  expect(payload).toHaveProperty("data");
  return payload.data;
}

async function failed(response: Response, status: number, kind: string) {
  const payload = await response.json().catch(() => ({})) as { kind?: string };
  expect({ status: response.status, kind: payload.kind }).toEqual({ status, kind });
}

const publication = async (actor: Actor, documentId: string, nextState: ContentState) =>
  successful<unknown>(await command({ kind: "publication", documentId, nextState }, actor));

// An author's titled one-page document with a few words, in the given state, through the editor's commands.
async function authored(owner: Actor, title: string, state: ContentState = "public"): Promise<string> {
  const created = await successful<{ document: Document; page: Page }>(
    await command({ kind: "create", format: "portrait", typographyPreset: "journal" }, owner));
  const page = created.page;
  await successful<unknown>(await command({
    kind: "save", documentId: page.documentId, pageId: page.id, expectedUpdatedAt: page.updatedAt, timeZone: "UTC",
    blocks: [{
      type: "text", id: "body", x: 24, y: 32, width: 320, alignment: "left",
      content: JSON.stringify({
        type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "We stopped to watch the river." }] }],
      }),
    }],
  }, owner));
  await successful<unknown>(await command({ kind: "rename", documentId: created.document.id, title }, owner));
  if (state !== "private") await publication(owner, created.document.id, "draft");
  if (state === "public") await publication(owner, created.document.id, "public");
  return created.document.id;
}

const createVolume = async (owner: Actor, title = "A volume from the river") =>
  successful<Anthology>(await anthology({ kind: "createAnthology", title }, owner));

const read = async (anthologyId: string, actor?: Actor | "invalid") =>
  successful<Anthology>(await anthology({ kind: "anthology", anthologyId }, actor));

const addEntry = (actor: Actor, anthologyId: string, documentId: string) =>
  anthology({ kind: "addEntry", anthologyId, documentId }, actor);

const setState = (actor: Actor, anthologyId: string, state: ContentState) =>
  anthology({ kind: "anthologyState", anthologyId, state }, actor);

const order = (volume: Anthology) => volume.entries.map(({ documentId, position }) => ({ documentId, position }));

it("[REQ-053.a] a new anthology is private and owned by its creator; the owner renames and deletes it", async () => {
  anthologyTables();
  const owner = await author();
  const other = await author();

  const created = await createVolume(owner);
  expect(created).toMatchObject({ ownerId: owner.uid, title: "A volume from the river", contentState: "private", entries: [] });
  expect(await read(created.id, owner)).toMatchObject({
    id: created.id, ownerId: owner.uid, title: "A volume from the river", contentState: "private", entries: [],
  });
  await failed(await anthology({ kind: "anthology", anthologyId: created.id }, other), 404, "not-found");
  await failed(await anthology({ kind: "anthology", anthologyId: created.id }), 404, "not-found");
  expect((await successful<Anthology[]>(await anthology({ kind: "anthologies" }, owner))).map(({ id }) => id)).toEqual([created.id]);
  expect(await successful<Anthology[]>(await anthology({ kind: "anthologies" }, other))).toEqual([]);

  await failed(await anthology({ kind: "updateAnthology", anthologyId: created.id, title: "Taken over" }, other), 403, "forbidden");
  expect(await successful<null>(await anthology({
    kind: "updateAnthology", anthologyId: created.id, title: "From the river to the hill", tagline: "Two walks.",
  }, owner))).toBeNull();
  expect(await read(created.id, owner)).toMatchObject({ title: "From the river to the hill", tagline: "Two walks." });
  await failed(await anthology({ kind: "updateAnthology", anthologyId: created.id, title: "x".repeat(121) }, owner), 400, "invalid");
  await failed(await anthology({ kind: "createAnthology", title: "" }, owner), 400, "invalid");

  await failed(await anthology({ kind: "deleteAnthology", anthologyId: created.id }, other), 403, "forbidden");
  expect(await successful<null>(await anthology({ kind: "deleteAnthology", anthologyId: created.id }, owner))).toBeNull();
  await failed(await anthology({ kind: "anthology", anthologyId: created.id }, owner), 404, "not-found");
  expect(await successful<Anthology[]>(await anthology({ kind: "anthologies" }, owner))).toEqual([]);

  await failed(await anthology({ kind: "createAnthology", title: "Signed out" }), 401, "forbidden");
});

it("[REQ-054.a] reordering entries keeps every document once, in the new order, with chapter titles and notes kept", async () => {
  anthologyTables();
  const owner = await author();
  const first = await authored(owner, "By the river");
  const second = await authored(owner, "Up the hill");
  const third = await authored(owner, "Work in progress", "draft");
  const volume = await createVolume(owner);
  for (const documentId of [first, second, third]) {
    expect(await successful<null>(await addEntry(owner, volume.id, documentId))).toBeNull();
  }
  expect(await successful<null>(await anthology({
    kind: "updateEntry", anthologyId: volume.id, documentId: second,
    chapterTitle: "The climb", chapterNote: "Start just after sunrise.",
  }, owner))).toBeNull();

  expect(await successful<null>(await anthology({
    kind: "reorderEntries", anthologyId: volume.id, documentIds: [second, third, first],
  }, owner))).toBeNull();
  const reordered = await read(volume.id, owner);
  expect(order(reordered)).toEqual([
    { documentId: second, position: 0 },
    { documentId: third, position: 1 },
    { documentId: first, position: 2 },
  ]);
  expect(reordered.entries[0]).toMatchObject({
    chapterTitle: "The climb", chapterNote: "Start just after sunrise.",
    document: { id: second, title: "Up the hill", format: "portrait", contentState: "public" },
  });

  for (const documentIds of [[second, first, first], [second, first], [second, third, first, randomUUID()]]) {
    await failed(await anthology({ kind: "reorderEntries", anthologyId: volume.id, documentIds }, owner), 400, "invalid");
  }
  expect((await read(volume.id, owner)).entries, "a refused reorder changes nothing").toEqual(reordered.entries);

  // Removing an entry keeps the others in order, with contiguous positions.
  expect(await successful<null>(await anthology({ kind: "removeEntry", anthologyId: volume.id, documentId: third }, owner)))
    .toBeNull();
  expect(order(await read(volume.id, owner))).toEqual([
    { documentId: second, position: 0 },
    { documentId: first, position: 1 },
  ]);
});

it("[REQ-054.b] an author can only add their own documents, and each document once", async () => {
  anthologyTables();
  const owner = await author();
  const other = await author();
  const mine = await authored(owner, "By the river");
  const foreign = await authored(other, "Another author's document");
  const volume = await createVolume(owner);

  await successful<null>(await addEntry(owner, volume.id, mine));
  await failed(await addEntry(owner, volume.id, foreign), 403, "forbidden");
  await failed(await addEntry(owner, volume.id, mine), 409, "conflict");
  await failed(await addEntry(other, volume.id, foreign), 403, "forbidden");
  expect(order(await read(volume.id, owner))).toEqual([{ documentId: mine, position: 0 }]);
});

it("[REQ-055.a] a public anthology is readable signed out and lists only its public documents; it moves through draft", async () => {
  anthologyTables();
  const owner = await author();
  const first = await authored(owner, "By the river");
  const second = await authored(owner, "Up the hill");
  const draft = await authored(owner, "Work in progress", "draft");
  const unlisted = await authored(owner, "Notes for later", "private");
  const volume = await createVolume(owner);
  for (const documentId of [second, draft, unlisted, first]) await successful<null>(await addEntry(owner, volume.id, documentId));

  await failed(await setState(owner, volume.id, "public"), 400, "invalid");
  await successful<null>(await setState(owner, volume.id, "draft"));
  await failed(await anthology({ kind: "anthology", anthologyId: volume.id }), 404, "not-found");
  await failed(await setState(await author(), volume.id, "public"), 403, "forbidden");
  await successful<null>(await setState(owner, volume.id, "public"));

  for (const session of [undefined, "invalid", await author()] as const) {
    const label = typeof session === "object" ? "another user" : session ?? "no session";
    const visible = await read(volume.id, session);
    expect(visible.contentState, label).toBe("public");
    expect(visible.entries.map(({ documentId, document }) => ({ documentId, title: document.title })), label).toEqual([
      { documentId: second, title: "Up the hill" },
      { documentId: first, title: "By the river" },
    ]);
  }
  expect((await read(volume.id, owner)).entries.map(({ documentId }) => documentId), "the owner sees all of them")
    .toEqual([second, draft, unlisted, first]);

  // A document taken back from public leaves the signed-out listing.
  await publication(owner, first, "draft");
  expect((await read(volume.id)).entries.map(({ documentId }) => documentId)).toEqual([second]);

  await successful<null>(await setState(owner, volume.id, "draft"));
  await failed(await anthology({ kind: "anthology", anthologyId: volume.id }), 404, "not-found");
});

it("[EC-1] deleting a document removes it from every anthology and the positions stay contiguous", async () => {
  anthologyTables();
  const owner = await author();
  const first = await authored(owner, "By the river", "private");
  const second = await authored(owner, "Up the hill", "private");
  const third = await authored(owner, "Over the ridge", "private");
  const morning = await createVolume(owner, "Morning walks");
  const afternoon = await createVolume(owner, "Afternoon walks");
  for (const documentId of [first, second, third]) await successful<null>(await addEntry(owner, morning.id, documentId));
  await successful<null>(await addEntry(owner, afternoon.id, first));

  const opened = await successful<{ document: Document }>(await command({ kind: "open", documentId: first }, owner));
  await successful<unknown>(await command({
    kind: "deleteDocument", documentId: first, expectedUpdatedAt: opened.document.updatedAt,
  }, owner));

  expect(order(await read(morning.id, owner))).toEqual([
    { documentId: second, position: 0 },
    { documentId: third, position: 1 },
  ]);
  expect((await read(afternoon.id, owner)).entries).toEqual([]);
  // Later changes keep positions 0 to n-1.
  await successful<null>(await anthology({ kind: "reorderEntries", anthologyId: morning.id, documentIds: [third, second] }, owner));
  expect(order(await read(morning.id, owner))).toEqual([
    { documentId: third, position: 0 },
    { documentId: second, position: 1 },
  ]);
});

function uploadCover(actor: Actor | undefined, anthologyId: string) {
  const headers = new Headers({ "content-type": "image/png" });
  if (actor) headers.set("authorization", `Bearer ${actor.token}`);
  return handler(new Request(`http://localhost/editor/images?${new URLSearchParams({ anthologyId })}`, {
    method: "POST", headers, body: new Uint8Array(png),
  }));
}

function readCover(storagePath: string, actor?: Actor) {
  const headers = new Headers();
  if (actor) headers.set("authorization", `Bearer ${actor.token}`);
  return handler(new Request(`http://localhost/editor/images/${storagePath}`, { method: "GET", headers }));
}

async function coverBytes(response: Response, label: string) {
  expect(response.status, label).toBe(200);
  expect(response.headers.get("content-type") ?? "", label).toMatch(/^image\/png\b/);
  expect(Buffer.from(await response.arrayBuffer()).equals(png), label).toBe(true);
}

it("[ISS-1] the owner uploads an anthology cover; it is read signed out while the anthology is public, replaced and deleted with it", async () => {
  anthologyTables();
  const owner = await author();
  const other = await author();
  const volume = await createVolume(owner);

  expect((await uploadCover(undefined, volume.id)).status, "signed out upload").toBe(401);
  await failed(await uploadCover(other, volume.id), 403, "forbidden");

  const cover = await successful<{ storagePath: string; coverImageUrl: string }>(await uploadCover(owner, volume.id));
  expect(cover.storagePath).toMatch(new RegExp(`^document-images/${owner.uid}/anthologies/${volume.id}/[0-9a-f-]{36}\\.png$`));
  expect(cover.coverImageUrl).toBe(`/api/images/${cover.storagePath}`);
  expect(store.objects.has(cover.storagePath), "the cover object is stored").toBe(true);
  expect(await read(volume.id, owner)).toMatchObject({ coverImageUrl: `/api/images/${cover.storagePath}` });

  expect((await readCover(cover.storagePath)).status, "signed out, private").toBe(401);
  expect((await readCover(cover.storagePath, other)).status, "another user, private").toBe(404);
  await coverBytes(await readCover(cover.storagePath, owner), "owner, private");

  await successful<null>(await setState(owner, volume.id, "draft"));
  expect((await readCover(cover.storagePath)).status, "signed out, draft").toBe(401);
  await successful<null>(await setState(owner, volume.id, "public"));
  await coverBytes(await readCover(cover.storagePath), "signed out, public");
  await coverBytes(await readCover(cover.storagePath, other), "another user, public");

  const replaced = await successful<{ storagePath: string; coverImageUrl: string }>(await uploadCover(owner, volume.id));
  expect(replaced.storagePath).not.toBe(cover.storagePath);
  expect(store.objects.has(cover.storagePath), "the previous cover object is deleted").toBe(false);
  expect(await read(volume.id)).toMatchObject({ coverImageUrl: `/api/images/${replaced.storagePath}` });

  await successful<null>(await anthology({ kind: "deleteAnthology", anthologyId: volume.id }, owner));
  expect(store.objects.has(replaced.storagePath), "deleting the anthology deletes its cover object").toBe(false);
});

it("[ISS-1] anthology writes need a session; an invalid session reads a public anthology as signed out", async () => {
  anthologyTables();
  const owner = await author();
  const document = await authored(owner, "By the river");
  const volume = await createVolume(owner);
  await successful<null>(await addEntry(owner, volume.id, document));

  const writes: object[] = [
    { kind: "anthologies" },
    { kind: "createAnthology", title: "Signed out" },
    { kind: "updateAnthology", anthologyId: volume.id, title: "Signed out" },
    { kind: "anthologyState", anthologyId: volume.id, state: "draft" },
    { kind: "deleteAnthology", anthologyId: volume.id },
    { kind: "addEntry", anthologyId: volume.id, documentId: document },
    { kind: "reorderEntries", anthologyId: volume.id, documentIds: [document] },
    { kind: "updateEntry", anthologyId: volume.id, documentId: document, chapterTitle: "x", chapterNote: null },
    { kind: "removeEntry", anthologyId: volume.id, documentId: document },
  ];
  for (const body of writes) {
    for (const session of [undefined, "invalid"] as const) await failed(await anthology(body, session), 401, "forbidden");
  }
  expect(await read(volume.id, owner), "signed-out writes changed nothing").toMatchObject({
    title: "A volume from the river", contentState: "private", entries: [{ documentId: document, position: 0 }],
  });
  await failed(await anthology({ kind: "anthology", anthologyId: randomUUID() }, owner), 404, "not-found");
});

// Imports an anthology client file must not make for the anthologies it now gets from Neon.
it("[ISS-1] the anthology actions, studio anthologies page, anthology page and web reader page use the web Neon editor client and no Firebase for anthologies", async () => {
  const anyFirebase = { firebase: true, modules: ["apps/web/lib/server/firebase", "apps/mobile/lib/firebase", "functions/src"] };
  const webNeon = "apps/web/lib/server/neon-editor";
  const files: { path: string; app: "web" | "none"; firebase?: boolean; modules?: string[]; neon?: string }[] = [
    { path: "functions/neon/anthologies.ts", app: "none", ...anyFirebase },
    { path: "packages/db/src/anthologies.ts", app: "none", ...anyFirebase },
    { path: "apps/web/lib/actions/anthology.ts", app: "web", ...anyFirebase, neon: webNeon },
    { path: "apps/web/app/(app)/studio/anthologies/page.tsx", app: "web", ...anyFirebase, neon: webNeon },
    { path: "apps/web/app/(app)/anthologies/[id]/page.tsx", app: "web", ...anyFirebase, neon: webNeon },
    { path: "apps/web/app/(reader)/read/[id]/page.tsx", app: "web", ...anyFirebase, neon: webNeon },
  ];
  const anthologyModules = ["functions/src/anthologies", "functions/src/uploads"];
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
    if (/\bfirebaseBucket\s*\(/.test(text)) offending.push(`${entry.path}: firebaseBucket()`);
    let usesNeon = false;
    for (const match of text.matchAll(statement)) {
      const specifier = (match[4] ?? match[5] ?? match[6] ?? match[7])!;
      let target: string | undefined;
      if (specifier.startsWith(".")) target = resolve(dirname(file), specifier);
      else if (specifier.startsWith("@/") && entry.app !== "none") target = resolve(repoRoot, "apps", entry.app, specifier.slice(2));
      const typeImport = match[4] !== undefined && typeOnly(match[2], match[3]);
      if (!typeImport && entry.neon && target !== undefined && within(target, entry.neon)) usesNeon = true;
      if (typeImport) continue;
      const bad = (target !== undefined && anthologyModules.some((module) => within(target!, module))) ||
        (entry.firebase === true && firebasePackage(specifier)) ||
        (target !== undefined && (entry.modules ?? []).some((module) => within(target!, module)));
      if (bad) offending.push(`${entry.path}: ${specifier}`);
    }
    if (entry.neon && !usesNeon) notNeon.push(`${entry.path}: ${entry.neon}`);
  }
  const client = await readFile(resolve(repoRoot, "apps/web/lib/server/neon-editor.ts"), "utf8").catch(() => "");
  if (!client.includes("/editor/anthology")) notNeon.push("apps/web/lib/server/neon-editor.ts: /editor/anthology");
  expect({ missing, offending, notNeon }).toEqual({ missing: [], offending: [], notNeon: [] });
});
