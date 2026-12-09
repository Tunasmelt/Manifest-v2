import { randomBytes, randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { applyMigrations } from "@manifest/db/sql";
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from "jose";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { CanvasContent, Document, Page, Profile } from "@manifest/types";
import { createApiHandler } from "../../functions/neon/api";
import { createTokenVerifier } from "../../functions/neon/auth";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

// FEAT-006 ISS-1 (ADR-008): uploads go to Neon Object Storage through the editor and the profile API.
// The store is an in-memory ObjectStore; Postgres is the loopback test server; tokens come from a local JWKS.

const editorDatabaseName = "manifest_feat017_test";
const apiDatabaseName = "manifest_feat004_test";
const loopback = ["localhost", "127.0.0.1"];
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const migrationsDir = resolve(repoRoot, "functions/neon/migrations");
const kid = "feat006-run-key";
const MIB = 1024 * 1024;
const avatarBaseUrl = "http://127.0.0.1:9/avatars";

interface StoredObject {
  bytes: Buffer;
  contentType: string;
}

// The ObjectStore contract from FEAT-006 Agreed interfaces, held in memory.
class MemoryObjectStore {
  readonly objects = new Map<string, StoredObject>();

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

  paths(prefix: string): string[] {
    return [...this.objects.keys()].filter((path) => path.startsWith(prefix));
  }
}

let jwksServer: Server | undefined;
let issuer: string;
let signingKey: CryptoKey;
let editorPool: ReturnType<typeof createEditorPool> | undefined;
let apiPool: Pool | undefined;
let editorStore: MemoryObjectStore;
let apiStore: MemoryObjectStore;
let editor: (request: Request) => Promise<Response>;
let api: (request: Request) => Promise<Response>;
let png: Buffer;
let jpeg: Buffer;
let pngWidth: number;
let pngHeight: number;

function loopbackDatabase(value: string | undefined, name: string): string {
  const url = new URL(value ?? `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${name}`);
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !loopback.includes(url.hostname) ||
      url.pathname !== `/${name}` || url.search || url.hash) {
    throw new Error("Upload acceptance tests require the dedicated loopback Postgres test databases.");
  }
  return url.toString();
}

async function resetApiDatabase() {
  await apiPool!.query("drop schema if exists manifest cascade");
  const { rows } = await apiPool!.query<{ table: string | null }>("select to_regclass('manifest_meta.migrations')::text as table");
  if (rows[0]?.table) {
    const names = (await readdir(migrationsDir)).filter((name) => name.endsWith(".sql"));
    await apiPool!.query("delete from manifest_meta.migrations where name = any($1::text[])", [names]);
  }
}

beforeAll(async () => {
  const editorUrl = loopbackDatabase(process.env.MANIFEST_TEST_DATABASE_URL, editorDatabaseName);
  const apiUrl = loopbackDatabase(process.env.MANIFEST_FEAT004_TEST_DATABASE_URL, apiDatabaseName);

  png = await readFile(new URL("./fixtures/pixel.png", import.meta.url));
  jpeg = await readFile(new URL("./fixtures/pixel.jpg", import.meta.url));
  // PNG intrinsic size from the IHDR chunk (PNG specification, bytes 16-23).
  pngWidth = png.readUInt32BE(16);
  pngHeight = png.readUInt32BE(20);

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

  editorPool = createEditorPool(editorUrl);
  for (const filename of ["001-editor.sql", "002-pages.sql", "003-document-list.sql", "004-images.sql"]) {
    let sql: string;
    try {
      sql = await readFile(new URL(`../../functions/neon/${filename}`, import.meta.url), "utf8");
    } catch {
      continue; // 004-images.sql is planned; apply it once it exists.
    }
    await applyEditorMigration(editorPool, sql);
  }
  editorStore = new MemoryObjectStore();
  const createEditor = createNeonEditorHandler as unknown as (
    pool: unknown, verify: unknown, options?: { store: MemoryObjectStore }) => (request: Request) => Promise<Response>;
  editor = createEditor(editorPool, verify, { store: editorStore });

  apiPool = new Pool({ connectionString: apiUrl, max: 5 });
  await resetApiDatabase();
  await applyMigrations(apiPool, migrationsDir);
  apiStore = new MemoryObjectStore();
  const createApi = createApiHandler as unknown as (options: {
    pool: Pool; verify: unknown; store: MemoryObjectStore; avatarBaseUrl: string;
  }) => (request: Request) => Promise<Response>;
  api = createApi({ pool: apiPool, verify, store: apiStore, avatarBaseUrl });
});

afterAll(async () => {
  try {
    if (apiPool) await resetApiDatabase();
  } finally {
    await Promise.all([
      editorPool?.end(),
      apiPool?.end(),
      jwksServer && new Promise<void>((done) => jwksServer!.close(() => done())),
    ]);
  }
});

async function signIn(): Promise<{ uid: string; token: string }> {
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

function command(body: object, token?: string): Promise<Response> {
  const headers = new Headers({ "content-type": "application/json" });
  if (token) headers.set("authorization", `Bearer ${token}`);
  return editor(new Request("http://localhost/editor", { method: "POST", headers, body: JSON.stringify(body) }));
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

function save(token: string, page: Page, blocks: CanvasContent["blocks"]) {
  return command({
    kind: "save", documentId: page.documentId, pageId: page.id, blocks,
    expectedUpdatedAt: page.updatedAt, timeZone: "UTC",
  }, token);
}

function uploadImage(documentId: string, pageId: string, bytes: Uint8Array, contentType: string, token?: string) {
  const headers = new Headers({ "content-type": contentType });
  if (token) headers.set("authorization", `Bearer ${token}`);
  const query = new URLSearchParams({ documentId, pageId });
  return editor(new Request(`http://localhost/editor/images?${query}`, {
    method: "POST", headers, body: new Uint8Array(bytes),
  }));
}

interface UploadedImage {
  storagePath: string;
  imageWidth: number;
  imageHeight: number;
}

async function uploaded(response: Response): Promise<UploadedImage> {
  const payload = await response.json() as { data?: UploadedImage } & Partial<UploadedImage>;
  expect(response.status, JSON.stringify(payload)).toBe(200);
  const image = (payload.data ?? payload) as UploadedImage;
  expect(image).toMatchObject({
    storagePath: expect.any(String), imageWidth: expect.any(Number), imageHeight: expect.any(Number),
  });
  return image;
}

function readImage(storagePath: string, token?: string) {
  const headers = new Headers();
  if (token) headers.set("authorization", `Bearer ${token}`);
  return editor(new Request(`http://localhost/editor/images/${storagePath}`, { method: "GET", headers }));
}

function imageBlock(id: string, image: UploadedImage): CanvasContent["blocks"][number] {
  return { type: "image", id, x: 5, y: 15, width: 40, height: 25, ...image };
}

async function imageRecords(column: "storage_path" | "page_id" | "document_id", value: string): Promise<number> {
  const { rows } = await editorPool!.query<{ count: number }>(
    `select count(*)::int as count from manifest_editor.images where ${column} = $1`, [value]);
  return rows[0]!.count;
}

function avatarCall(method: string, path: string, token?: string, body?: Uint8Array, contentType?: string) {
  const headers = new Headers();
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (contentType) headers.set("content-type", contentType);
  return api(new Request(`http://localhost${path}`, {
    method, headers, body: body === undefined ? undefined : new Uint8Array(body),
  }));
}

async function profileOf(response: Response): Promise<Profile & { avatarUrl?: string }> {
  const payload = await response.json() as { data?: Profile & { avatarUrl?: string } };
  expect(response.status, JSON.stringify(payload)).toBe(200);
  expect(payload.data).toBeDefined();
  return payload.data!;
}

function rejectedBodies(): { label: string; bytes: Uint8Array; contentType: string }[] {
  const text = Buffer.from("This is plain text, not an image.");
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="2" height="2"/></svg>');
  const oversized = Buffer.alloc(10 * MIB + 1);
  png.copy(oversized);
  return [
    { label: "text named .png sent as image/png", bytes: text, contentType: "image/png" },
    { label: "text sent as image/jpeg", bytes: text, contentType: "image/jpeg" },
    { label: "SVG sent as image/svg+xml", bytes: svg, contentType: "image/svg+xml" },
    { label: "SVG sent as image/png", bytes: svg, contentType: "image/png" },
    { label: "empty body sent as image/png", bytes: new Uint8Array(0), contentType: "image/png" },
    { label: "PNG body over 10 MiB sent as image/png", bytes: oversized, contentType: "image/png" },
  ];
}

it("[REQ-024.a] an image upload from the document's owner is stored in the author's page folder and a save keeps its dimensions; another user gets 403", async () => {
  const owner = await signIn();
  const other = await signIn();
  const { document, page } = await create(owner.token);
  const folder = `document-images/${owner.uid}/${document.id}/${page.id}/`;

  const image = await uploaded(await uploadImage(document.id, page.id, png, "image/png", owner.token));
  expect(image.storagePath.startsWith(folder), image.storagePath).toBe(true);
  expect(image).toMatchObject({ imageWidth: pngWidth, imageHeight: pngHeight });
  const stored = editorStore.objects.get(image.storagePath);
  expect(stored?.contentType).toBe("image/png");
  expect(stored?.bytes.equals(png)).toBe(true);

  const saved = await successful<Page>(await save(owner.token, page, [imageBlock("zone", image)]));
  expect(saved.content.blocks).toEqual([expect.objectContaining({ type: "image", id: "zone", ...image })]);
  const reopened = await open(owner.token, document.id);
  expect(reopened.pages[0]!.content.blocks).toEqual([expect.objectContaining({ type: "image", id: "zone", ...image })]);

  const before = editorStore.paths(`document-images/`).filter((path) => path.includes(document.id));
  const forbidden = await uploadImage(document.id, page.id, png, "image/png", other.token);
  expect(forbidden.status).toBe(403);
  expect(editorStore.paths(`document-images/`).filter((path) => path.includes(document.id))).toEqual(before);
  expect(editorStore.paths(`document-images/${other.uid}/`)).toEqual([]);
});

it("[REQ-024.b] GET /editor/images returns the stored bytes and content type to the owner, 403 to another user, 401 signed out and 404 for an unknown path", async () => {
  const owner = await signIn();
  const other = await signIn();
  const { document, page } = await create(owner.token);
  const image = await uploaded(await uploadImage(document.id, page.id, png, "image/png", owner.token));

  const read = await readImage(image.storagePath, owner.token);
  expect(read.status).toBe(200);
  expect(read.headers.get("content-type") ?? "").toMatch(/^image\/png\b/);
  expect(Buffer.from(await read.arrayBuffer()).equals(png)).toBe(true);

  expect((await readImage(image.storagePath, other.token)).status, "another user").toBe(403);
  expect((await readImage(image.storagePath)).status, "signed out").toBe(401);
  const unknownInDocument = `document-images/${owner.uid}/${document.id}/${page.id}/${randomUUID()}.png`;
  expect((await readImage(unknownInDocument, owner.token)).status, "unknown path in the owner's page").toBe(404);
  const unknownAnywhere = `document-images/${owner.uid}/${randomUUID()}/${randomUUID()}/${randomUUID()}.png`;
  expect((await readImage(unknownAnywhere, owner.token)).status, "unknown path").toBe(404);
});

it("[REQ-025.a] PUT /v1/me/avatar stores a JPEG under avatars/{uid}/, GET /v1/me returns it as avatarUrl and a second upload deletes the first object", async () => {
  const user = await signIn();
  await profileOf(await avatarCall("GET", "/v1/me", user.token));
  const folder = `avatars/${user.uid}/`;

  const first = await profileOf(await avatarCall("PUT", "/v1/me/avatar", user.token, jpeg, "image/jpeg"));
  const firstPaths = apiStore.paths(folder);
  expect(firstPaths).toHaveLength(1);
  const firstPath = firstPaths[0]!;
  const firstKey = firstPath.slice("avatars/".length);
  expect(apiStore.objects.get(firstPath)?.bytes.equals(jpeg)).toBe(true);
  expect(apiStore.objects.get(firstPath)?.contentType).toBe("image/jpeg");
  expect(first.avatarUrl ?? "").toMatch(new RegExp(`/${firstKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`));
  expect((await profileOf(await avatarCall("GET", "/v1/me", user.token))).avatarUrl ?? "").toMatch(
    new RegExp(`/${firstKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`));

  await profileOf(await avatarCall("PUT", "/v1/me/avatar", user.token, jpeg, "image/jpeg"));
  const secondPaths = apiStore.paths(folder);
  expect(secondPaths).toHaveLength(1);
  expect(secondPaths[0]).not.toBe(firstPath);
  expect(apiStore.objects.has(firstPath)).toBe(false);
  const secondKey = secondPaths[0]!.slice("avatars/".length);
  expect((await profileOf(await avatarCall("GET", "/v1/me", user.token))).avatarUrl ?? "").toMatch(
    new RegExp(`/${secondKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`));
});

it("[REQ-026.a] both upload routes answer 400 to text named .png, SVG, an empty body and a body over 10 MiB whatever the Content-Type, and store nothing", async () => {
  const owner = await signIn();
  const { document, page } = await create(owner.token);
  const user = await signIn();
  const before = await profileOf(await avatarCall("GET", "/v1/me", user.token));

  const results: { route: string; label: string; status: number }[] = [];
  for (const body of rejectedBodies()) {
    const zone = await uploadImage(document.id, page.id, body.bytes, body.contentType, owner.token);
    results.push({ route: "POST /editor/images", label: body.label, status: zone.status });
    const avatar = await avatarCall("PUT", "/v1/me/avatar", user.token, body.bytes, body.contentType);
    results.push({ route: "PUT /v1/me/avatar", label: body.label, status: avatar.status });
  }
  expect(results).toEqual(results.map((result) => ({ ...result, status: 400 })));
  expect(editorStore.paths(`document-images/${owner.uid}/`)).toEqual([]);
  expect(apiStore.paths(`avatars/${user.uid}/`)).toEqual([]);
  expect(await profileOf(await avatarCall("GET", "/v1/me", user.token))).toEqual(before);
});

it("[EC-1] a save that removes an image block, a page delete and a document delete each remove their images' objects and records", async () => {
  const owner = await signIn();
  const { document, page } = await create(owner.token);

  // A save that removes the block.
  const removed = await uploaded(await uploadImage(document.id, page.id, png, "image/png", owner.token));
  const placed = await successful<Page>(await save(owner.token, page, [imageBlock("zone", removed)]));
  expect(editorStore.objects.has(removed.storagePath)).toBe(true);
  expect(await imageRecords("storage_path", removed.storagePath)).toBe(1);
  await successful<Page>(await save(owner.token, placed, []));
  expect(editorStore.objects.has(removed.storagePath), "object after the block is removed").toBe(false);
  expect(await imageRecords("storage_path", removed.storagePath), "record after the block is removed").toBe(0);

  // Deleting a page.
  const second = await append(owner.token, document.id);
  const onPage = await uploaded(await uploadImage(document.id, second.id, png, "image/png", owner.token));
  const unplaced = await uploaded(await uploadImage(document.id, second.id, jpeg, "image/jpeg", owner.token));
  await successful<Page>(await save(owner.token, second, [imageBlock("zone", onPage)]));
  const beforePageDelete = await open(owner.token, document.id);
  const secondNow = beforePageDelete.pages.find((candidate) => candidate.id === second.id)!;
  await successful(await command({
    kind: "deletePage", documentId: document.id, pageId: second.id, expectedUpdatedAt: secondNow.updatedAt,
  }, owner.token));
  for (const image of [onPage, unplaced]) {
    expect(editorStore.objects.has(image.storagePath), `object after page delete: ${image.storagePath}`).toBe(false);
  }
  expect(await imageRecords("page_id", second.id), "records after page delete").toBe(0);

  // Deleting the document.
  const third = await append(owner.token, document.id);
  const [firstPage] = (await open(owner.token, document.id)).pages;
  const left = await uploaded(await uploadImage(document.id, firstPage!.id, png, "image/png", owner.token));
  const right = await uploaded(await uploadImage(document.id, third.id, png, "image/png", owner.token));
  await successful<Page>(await save(owner.token, firstPage!, [imageBlock("left", left)]));
  await successful<Page>(await save(owner.token, third, [imageBlock("right", right)]));
  const beforeDocumentDelete = await open(owner.token, document.id);
  await successful(await command({
    kind: "deleteDocument", documentId: document.id, expectedUpdatedAt: beforeDocumentDelete.document.updatedAt,
  }, owner.token));
  expect(editorStore.paths(`document-images/${owner.uid}/${document.id}/`), "objects after document delete").toEqual([]);
  expect(await imageRecords("document_id", document.id), "records after document delete").toBe(0);
});

it("[EC-2] a save with an image block whose storagePath was not uploaded to that page gets 400 and changes nothing", async () => {
  const owner = await signIn();
  const { document, page } = await create(owner.token);
  const other = await append(owner.token, document.id);
  const elsewhere = await uploaded(await uploadImage(document.id, other.id, png, "image/png", owner.token));
  const before = await open(owner.token, document.id);
  const target = before.pages.find((candidate) => candidate.id === page.id)!;

  const fabricated: UploadedImage = {
    storagePath: `document-images/${owner.uid}/${document.id}/${page.id}/${randomBytes(8).toString("hex")}.png`,
    imageWidth: pngWidth,
    imageHeight: pngHeight,
  };
  for (const [label, image] of [["uploaded to another page", elsewhere], ["never uploaded", fabricated]] as const) {
    const response = await save(owner.token, target, [imageBlock("zone", image)]);
    expect(response.status, label).toBe(400);
  }
  expect(await open(owner.token, document.id)).toEqual(before);
  expect(editorStore.objects.has(elsewhere.storagePath)).toBe(true);
  expect(await imageRecords("storage_path", elsewhere.storagePath)).toBe(1);
});

it("[ISS-1] the Neon upload modules and the web and mobile upload screens import no Firebase module", async () => {
  const files = [
    "functions/neon/storage.ts",
    "functions/neon/editor.ts",
    "functions/neon/api.ts",
    "apps/web/lib/actions/storage.ts",
    "apps/web/components/editor/canvas/ImageZoneBlock.tsx",
    "apps/web/app/(app)/settings/profile/page.tsx",
    "apps/mobile/app/(tabs)/profile/edit.tsx",
  ];
  const patterns = [
    /\b(?:import|export)\s[^;]*?\bfrom\s*["']([^"']+)["']/g,
    /\bimport\s*["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  const show = (file: string) => relative(repoRoot, file).replace(/\\/g, "/");
  const forbiddenPackage = (specifier: string) => /^(?:@firebase\/|firebase(?:-admin)?(?:\/|$))/.test(specifier);
  const forbiddenModules = ["apps/web/lib/server/firebase", "apps/mobile/lib/firebase"].map((path) => resolve(repoRoot, path));
  const functionsSrc = resolve(repoRoot, "functions/src");
  const isForbiddenTarget = (target: string) =>
    forbiddenModules.some((module) => target === module || target.startsWith(module + ".") ||
      target === resolve(module, "index") || target.startsWith(resolve(module, "index") + ".")) ||
    target === functionsSrc || !relative(functionsSrc, target).startsWith("..");
  const targetOf = (file: string, specifier: string) => {
    if (specifier.startsWith(".")) return resolve(dirname(file), specifier);
    if (specifier.startsWith("@/")) {
      const app = file.startsWith(resolve(repoRoot, "apps/mobile")) ? "apps/mobile" : "apps/web";
      return resolve(repoRoot, app, specifier.slice(2));
    }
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
