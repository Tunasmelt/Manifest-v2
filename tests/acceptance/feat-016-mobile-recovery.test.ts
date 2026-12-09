import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from "jose";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { CanvasBlock, CanvasContent, Document, Page } from "@manifest/types";
import { buildPageContent, readTextDrafts, textDraftStatus, writeTextDrafts, type TextDraft } from "../../apps/mobile/lib/editor-drafts";
import { createTokenVerifier } from "../../functions/neon/auth";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

// FEAT-016 (ADR-008): the carried mobile recovery checks save through the Neon editor (POST /editor)
// instead of Firestore. Test names are unchanged so the harness keeps them as carried checks.

// The editor's loopback test database, shared with FEAT-005, FEAT-015, FEAT-017 and FEAT-006 to FEAT-013; the suite rebuilds its schemas.
const databaseName = "manifest_feat017_test";
const defaultDatabaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const loopback = ["localhost", "127.0.0.1"];
const kid = "feat016-run-key";

// Fixed ids for the storage-only check.
const author = "feat016-author";
const otherAuthor = "feat016-other-author";
const documentId = "00000000-0000-4000-8000-000000000016";
const otherDocumentId = "00000000-0000-4000-8000-000000000017";
const pageId = "00000000-0000-4000-8000-000000000160";
const baseUpdatedAt = "2026-01-01T00:00:00.000Z";

interface Actor {
  uid: string;
  token: string;
}

interface Opened {
  document: Document;
  pages: Page[];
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
    throw new Error("Mobile recovery acceptance tests require the dedicated loopback Postgres test database.");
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

function command(body: object, actor?: Actor): Promise<Response> {
  const headers = new Headers({ "content-type": "application/json" });
  if (actor) headers.set("authorization", `Bearer ${actor.token}`);
  return handler(new Request("http://localhost/editor", { method: "POST", headers, body: JSON.stringify(body) }));
}

async function successful<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => ({})) as { data: T };
  expect(response.status, JSON.stringify(payload)).toBe(200);
  expect(payload).toHaveProperty("data");
  return payload.data;
}

async function failed(response: Response, status: number, kind: string) {
  const payload = await response.json().catch(() => ({})) as { kind?: string };
  expect(response.status, JSON.stringify(payload)).toBe(status);
  expect(payload.kind, JSON.stringify(payload)).toBe(kind);
}

function deviceStorage(entries: Map<string, string>) {
  return {
    getItem: async (key: string) => entries.get(key) ?? null,
    setItem: async (key: string, value: string) => { entries.set(key, value); },
    removeItem: async (key: string) => { entries.delete(key); },
  };
}

function editorJson(...lines: string[]): string {
  return JSON.stringify({
    type: "doc",
    content: [{
      type: "paragraph",
      content: lines.flatMap((text, index) => [
        ...(index ? [{ type: "hardBreak" }] : []),
        { type: "text", text },
      ]),
    }],
  });
}

function pageContent(...lines: string[]): CanvasContent {
  return { blocks: [
    { type: "text", id: "body", x: 10, y: 15, width: 55, alignment: "center", content: editorJson(...lines) },
    { type: "quote", id: "quote", x: 5, y: 75, width: 90, content: editorJson("Saved quotation"), attribution: "Source" },
  ] };
}

function draft(text: string, page: { id: string; updatedAt: string } = { id: pageId, updatedAt: baseUpdatedAt }): TextDraft {
  return { id: page.id, text, baseUpdatedAt: page.updatedAt };
}

const savePageBlocks = (owner: Actor, page: Page, blocks: CanvasBlock[], expectedUpdatedAt: string) => command({
  kind: "save", documentId: page.documentId, pageId: page.id, expectedUpdatedAt, blocks,
}, owner);

// A new private document whose one page holds the original text and a quote block, through the editor's commands.
async function seedPage(owner: Actor): Promise<Page> {
  const { page } = await successful<{ document: Document; page: Page }>(
    await command({ kind: "create", format: "portrait", typographyPreset: "journal" }, owner));
  return successful<Page>(await savePageBlocks(owner, page, pageContent("Original text").blocks, page.updatedAt));
}

async function readPage(owner: Actor, id: string): Promise<Page> {
  const { pages } = await successful<Opened>(await command({ kind: "open", documentId: id }, owner));
  expect(pages).toHaveLength(1);
  return pages[0]!;
}

it("[REQ-068.a] restores valid mobile page drafts only for the same account and document", async () => {
  const entries = new Map<string, string>();
  const storage = deviceStorage(entries);
  const original = draft("Retain this page\nacross reopening");
  const otherAccountDraft = draft("Keep the other account's page separate");
  const otherDocumentDraft = draft("Keep the other document separate");

  await writeTextDrafts(storage, author, documentId, [
    original,
    { ...original, id: "invalid-page-id" },
    { ...original, baseUpdatedAt: "not a revision" },
  ]);
  await writeTextDrafts(storage, otherAuthor, documentId, [otherAccountDraft]);
  await writeTextDrafts(storage, author, otherDocumentId, [otherDocumentDraft]);

  const reopened = deviceStorage(entries);
  expect(await readTextDrafts(reopened, author, documentId)).toEqual([original]);
  expect(await readTextDrafts(reopened, otherAuthor, documentId)).toEqual([otherAccountDraft]);
  expect(await readTextDrafts(reopened, author, otherDocumentId)).toEqual([otherDocumentDraft]);
  expect(await readTextDrafts(reopened, otherAuthor, otherDocumentId)).toEqual([]);

  for (const key of entries.keys()) entries.set(key, "{unreadable JSON");
  expect(await readTextDrafts(reopened, author, documentId)).toEqual([]);
});

it("[REQ-069.a] saves restored mobile page text through Firebase and clears its acknowledged draft", async () => {
  const owner = await signIn();
  const seeded = await seedPage(owner);
  const entries = new Map<string, string>();
  const original = draft("Recovered first line\nRecovered second line", seeded);
  await writeTextDrafts(deviceStorage(entries), owner.uid, seeded.documentId, [original]);

  const reopened = deviceStorage(entries);
  const recovered = await readTextDrafts(reopened, owner.uid, seeded.documentId);
  expect(recovered).toEqual([original]);
  const [ready] = recovered;
  const page = await readPage(owner, seeded.documentId);
  expect(textDraftStatus(ready!, page)).toBe("ready");

  const content = buildPageContent(page.content, ready!.text);
  const saved = await successful<Page>(await savePageBlocks(owner, page, content.blocks, ready!.baseUpdatedAt));
  expect(saved.updatedAt).not.toBe(seeded.updatedAt);
  expect((await readPage(owner, seeded.documentId)).content)
    .toEqual(pageContent("Recovered first line", "Recovered second line"));

  await writeTextDrafts(reopened, owner.uid, seeded.documentId, []);
  expect(await readTextDrafts(deviceStorage(entries), owner.uid, seeded.documentId)).toEqual([]);
  expect(entries.size).toBe(0);
});

it("[REQ-070.a] retains conflicting mobile page text without overwriting the newer Firebase revision", async () => {
  const owner = await signIn();
  const seeded = await seedPage(owner);
  const entries = new Map<string, string>();
  const original = draft("Retain local text for copying", seeded);
  await writeTextDrafts(deviceStorage(entries), owner.uid, seeded.documentId, [original]);
  const newer = await successful<Page>(
    await savePageBlocks(owner, seeded, pageContent("Newer Firebase text").blocks, seeded.updatedAt));

  const reopened = deviceStorage(entries);
  const recovered = await readTextDrafts(reopened, owner.uid, seeded.documentId);
  expect(recovered).toEqual([original]);
  const [stale] = recovered;
  expect(textDraftStatus(stale!, newer)).toBe("conflict");
  expect(textDraftStatus(stale!)).toBe("conflict");
  const attempted = buildPageContent(newer.content, stale!.text);
  await failed(await savePageBlocks(owner, seeded, attempted.blocks, stale!.baseUpdatedAt), 409, "conflict");
  expect(await readPage(owner, seeded.documentId)).toEqual(newer);
  expect(await readTextDrafts(reopened, owner.uid, seeded.documentId)).toEqual([original]);
});

it("[EC-1] recognizes previously committed mobile page text when the app reopens before clearing the draft", async () => {
  const owner = await signIn();
  const seeded = await seedPage(owner);
  const entries = new Map<string, string>();
  const original = draft("Committed first line\nCommitted second line", seeded);
  await writeTextDrafts(deviceStorage(entries), owner.uid, seeded.documentId, [original]);
  const committed = await successful<Page>(await savePageBlocks(
    owner, seeded, pageContent("Committed first line", "Committed second line").blocks, seeded.updatedAt,
  ));

  const recovered = await readTextDrafts(deviceStorage(entries), owner.uid, seeded.documentId);
  expect(recovered).toEqual([original]);
  const page = await readPage(owner, seeded.documentId);
  expect(page.updatedAt).toBe(committed.updatedAt);
  expect(page.updatedAt).not.toBe(original.baseUpdatedAt);
  expect(textDraftStatus(recovered[0]!, page)).toBe("saved");
});
