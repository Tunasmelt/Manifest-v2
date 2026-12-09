import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from "jose";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Document, Page, Profile } from "@manifest/types";
import { createApiHandler } from "../../functions/neon/api";
import { createTokenVerifier } from "../../functions/neon/auth";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

// FEAT-003 ISS-2 (ADR-008, FEAT-025): Storage Rules are gone, so this carried check asserts the same upload
// authorisation through the Neon API (POST /editor/images and PUT /v1/me/avatar) with an in-memory object store,
// loopback Postgres and locally signed sessions. The test name is unchanged.

const databaseName = "manifest_feat017_test";
const defaultDatabaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const loopback = ["localhost", "127.0.0.1"];
const kid = "feat003-storage-run-key";
const maximumBytes = 10 * 1024 * 1024;
const avatarBaseUrl = "http://127.0.0.1:9/avatars";

interface Actor {
  uid: string;
  token: string;
}

// The ObjectStore contract from FEAT-006, held in memory.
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

  paths(prefix: string): string[] {
    return [...this.objects.keys()].filter((path) => path.startsWith(prefix));
  }
}

let jwksServer: Server | undefined;
let issuer: string;
let signingKey: CryptoKey;
let pool: ReturnType<typeof createEditorPool> | undefined;
let store: MemoryObjectStore;
let editor: (request: Request) => Promise<Response>;
let api: (request: Request) => Promise<Response>;
let png: Buffer;

beforeAll(async () => {
  const databaseUrl = new URL(process.env.MANIFEST_TEST_DATABASE_URL ?? defaultDatabaseUrl);
  if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
      !loopback.includes(databaseUrl.hostname) || databaseUrl.pathname !== `/${databaseName}` ||
      databaseUrl.search || databaseUrl.hash) {
    throw new Error("Upload authorisation tests require the dedicated loopback Postgres test database.");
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
    "006-collaborators.sql", "007-reader.sql", "008-discovery.sql", "009-interactions.sql", "010-anthologies.sql",
  ]) {
    const sql = await readFile(new URL(`../../functions/neon/${filename}`, import.meta.url), "utf8");
    await applyEditorMigration(pool, sql);
  }
  store = new MemoryObjectStore();
  editor = createNeonEditorHandler(pool, verify, { store });
  api = createApiHandler({ pool, verify, store, avatarBaseUrl });
}, 120_000);

afterAll(async () => {
  await Promise.all([
    pool?.end(),
    jwksServer && new Promise<void>((done) => jwksServer!.close(() => done())),
  ]);
});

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

async function successful<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => ({})) as { data: T };
  expect(response.status, JSON.stringify(payload)).toBe(200);
  expect(payload).toHaveProperty("data");
  return payload.data;
}

function uploadImage(documentId: string, pageId: string, bytes: Uint8Array, contentType: string, actor?: Actor) {
  const headers = new Headers({ "content-type": contentType });
  if (actor) headers.set("authorization", `Bearer ${actor.token}`);
  const query = new URLSearchParams({ documentId, pageId });
  return editor(new Request(`http://localhost/editor/images?${query}`, { method: "POST", headers, body: new Uint8Array(bytes) }));
}

function uploadAvatar(bytes: Uint8Array, contentType: string, actor?: Actor) {
  const headers = new Headers({ "content-type": contentType });
  if (actor) headers.set("authorization", `Bearer ${actor.token}`);
  return api(new Request("http://localhost/v1/me/avatar", { method: "PUT", headers, body: new Uint8Array(bytes) }));
}

function readImage(storagePath: string, actor?: Actor) {
  const headers = new Headers();
  if (actor) headers.set("authorization", `Bearer ${actor.token}`);
  return editor(new Request(`http://localhost/editor/images/${storagePath}`, { method: "GET", headers }));
}

it("[REQ-014.a] both Storage folders require the caller's UID, image content type and a size within 10 MiB", async () => {
  const owner = await signIn();
  const other = await signIn();
  const { document, page } = await successful<{ document: Document; page: Page }>(await editor(new Request("http://localhost/editor", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${owner.token}` },
    body: JSON.stringify({ kind: "create", format: "portrait", typographyPreset: "journal" }),
  })));
  const maximum = Buffer.alloc(maximumBytes);
  png.copy(maximum);
  const oversized = Buffer.alloc(maximumBytes + 1);
  png.copy(oversized);
  const text = Buffer.from("Plain text");

  // Document images: another user's folder, signed out, over 10 MiB and non-images are refused and store nothing.
  const refusedImages: [string, Response, number][] = [
    ["another user's folder", await uploadImage(document.id, page.id, png, "image/png", other), 403],
    ["signed out", await uploadImage(document.id, page.id, png, "image/png"), 401],
    ["over 10 MiB", await uploadImage(document.id, page.id, oversized, "image/png", owner), 400],
    ["text sent as image/png", await uploadImage(document.id, page.id, text, "image/png", owner), 400],
    ["text sent as text/plain", await uploadImage(document.id, page.id, text, "text/plain", owner), 400],
  ];
  for (const [label, response, status] of refusedImages) {
    expect(response.status, `document image: ${label}`).toBe(status);
  }
  expect(store.paths("document-images/")).toEqual([]);

  // Avatars: signed out, over 10 MiB and non-images are refused and store nothing.
  const refusedAvatars: [string, Response, number][] = [
    ["signed out", await uploadAvatar(png, "image/png"), 401],
    ["over 10 MiB", await uploadAvatar(oversized, "image/png", owner), 400],
    ["text sent as image/png", await uploadAvatar(text, "image/png", owner), 400],
    ["text sent as text/plain", await uploadAvatar(text, "text/plain", owner), 400],
  ];
  for (const [label, response, status] of refusedAvatars) {
    expect(response.status, `avatar: ${label}`).toBe(status);
  }
  expect(store.paths("avatars/")).toEqual([]);

  // Within the limits, uploads land only in the caller's own folder.
  const image = await successful<{ storagePath: string }>(await uploadImage(document.id, page.id, maximum, "image/png", owner));
  expect(image.storagePath.startsWith(`document-images/${owner.uid}/`), image.storagePath).toBe(true);
  expect(store.objects.get(image.storagePath)).toMatchObject({ contentType: "image/png" });
  expect(store.objects.get(image.storagePath)!.bytes.byteLength).toBe(maximumBytes);
  const avatar = await successful<Profile & { avatarUrl?: string }>(await uploadAvatar(png, "image/png", owner));
  expect(avatar.avatarUrl?.startsWith(`${avatarBaseUrl}/${owner.uid}/`), avatar.avatarUrl).toBe(true);
  const otherAvatar = await successful<Profile & { avatarUrl?: string }>(await uploadAvatar(png, "image/png", other));
  expect(otherAvatar.avatarUrl?.startsWith(`${avatarBaseUrl}/${other.uid}/`), otherAvatar.avatarUrl).toBe(true);
  expect(store.paths("avatars/").every((path) =>
    path.startsWith(`avatars/${owner.uid}/`) || path.startsWith(`avatars/${other.uid}/`))).toBe(true);
  expect(store.paths(`avatars/${owner.uid}/`)).toHaveLength(1);
  expect(store.paths(`document-images/${other.uid}/`)).toEqual([]);

  // Document images stay owner-only.
  expect((await readImage(image.storagePath, owner)).status).toBe(200);
  expect((await readImage(image.storagePath)).status).toBe(401);
  expect((await readImage(image.storagePath, other)).status).toBe(403);
});
