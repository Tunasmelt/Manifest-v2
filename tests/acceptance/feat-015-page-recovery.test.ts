import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from "jose";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { CanvasBlock, CanvasContent, Document, Page } from "@manifest/types";
import { pageDraftStatus, readPageDrafts, writePageDrafts, type PageDraft } from "../../apps/web/lib/editor-drafts";
import { createTokenVerifier } from "../../functions/neon/auth";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

// FEAT-015 ISS-1 (ADR-008): the carried recovery checks save through the Neon editor (POST /editor)
// instead of Firestore. Test names are unchanged so the harness keeps them as carried checks.

// The editor's loopback test database, shared with FEAT-005, FEAT-017 and FEAT-006 to FEAT-013; the suite rebuilds its schemas.
const databaseName = "manifest_feat017_test";
const defaultDatabaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const loopback = ["localhost", "127.0.0.1"];
const kid = "feat015-run-key";

// Fixed ids for the storage-only check.
const author = "feat015-author";
const otherAccount = "feat015-other-account";
const documentId = "00000000-0000-4000-8000-000000000015";
const otherDocumentId = "00000000-0000-4000-8000-000000000016";
const pageId = "00000000-0000-4000-8000-000000000150";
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
    throw new Error("Page recovery acceptance tests require the dedicated loopback Postgres test database.");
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

function tabStorage() {
  const entries = new Map<string, string>();
  return {
    entries,
    storage: {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => { entries.set(key, value); },
      removeItem: (key: string) => { entries.delete(key); },
    },
  };
}

function content(text: string): CanvasContent {
  const block: CanvasBlock = {
    type: "text", id: "body", x: 10, y: 10, width: 80, alignment: "left",
    content: JSON.stringify({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    }),
  };
  return { blocks: [block] };
}

function edit(text: string, page: { id: string; updatedAt: string } = { id: pageId, updatedAt: baseUpdatedAt }): PageDraft {
  return { id: page.id, content: content(text), baseUpdatedAt: page.updatedAt };
}

// A new private document with one empty page, through the editor's create command.
async function seedPage(owner: Actor): Promise<Page> {
  const { page } = await successful<{ document: Document; page: Page }>(
    await command({ kind: "create", format: "portrait", typographyPreset: "journal" }, owner));
  return page;
}

async function getPage(owner: Actor, id: string): Promise<Page> {
  const { pages } = await successful<Opened>(await command({ kind: "open", documentId: id }, owner));
  expect(pages).toHaveLength(1);
  return pages[0]!;
}

const savePageBlocks = (owner: Actor, page: Page, blocks: CanvasBlock[], expectedUpdatedAt: string) => command({
  kind: "save", documentId: page.documentId, pageId: page.id, expectedUpdatedAt, blocks,
}, owner);

it("[REQ-065.a] restores only the account and document's valid page drafts from the same tab", () => {
  const { storage, entries } = tabStorage();
  const draft = edit("unsent text in this tab");
  const secondAccountDraft = edit("the other account's text");
  const secondDocumentDraft = edit("the other document's text");
  writePageDrafts(storage, author, documentId, [draft, { ...draft, id: "not a page id" }]);
  writePageDrafts(storage, otherAccount, documentId, [secondAccountDraft]);
  writePageDrafts(storage, author, otherDocumentId, [secondDocumentDraft]);

  const reopened = { ...storage };
  expect(readPageDrafts(reopened, author, documentId)).toEqual([draft]);
  expect(readPageDrafts(reopened, otherAccount, documentId)).toEqual([secondAccountDraft]);
  expect(readPageDrafts(reopened, author, otherDocumentId)).toEqual([secondDocumentDraft]);
  expect(readPageDrafts(tabStorage().storage, author, documentId)).toEqual([]);

  writePageDrafts(reopened, author, documentId, []);
  expect(entries.size).toBe(2);
  expect(readPageDrafts(reopened, author, documentId)).toEqual([]);

  for (const key of entries.keys()) entries.set(key, "{invalid json");
  expect(readPageDrafts(reopened, author, otherDocumentId)).toEqual([]);
});

it("[REQ-066.a] replays matching page edits through Firestore and clears the tab draft after saving", async () => {
  const owner = await signIn();
  const page = await seedPage(owner);
  const { storage, entries } = tabStorage();
  const draft = edit("recover this page text", page);
  writePageDrafts(storage, owner.uid, page.documentId, [draft]);

  const recovered = readPageDrafts(storage, owner.uid, page.documentId);
  expect(recovered).toEqual([draft]);
  const [ready] = recovered;
  expect(pageDraftStatus(ready!, await getPage(owner, page.documentId))).toBe("ready");
  await successful<Page>(await savePageBlocks(owner, page, ready!.content.blocks, ready!.baseUpdatedAt));
  expect((await getPage(owner, page.documentId)).content).toEqual(draft.content);

  writePageDrafts(storage, owner.uid, page.documentId, []);
  expect(readPageDrafts(storage, owner.uid, page.documentId)).toEqual([]);
  expect(entries.size).toBe(0);
});

it("[REQ-066.b] retains a conflicting draft and prevents it overwriting newer Firestore text", async () => {
  const owner = await signIn();
  const page = await seedPage(owner);
  const { storage } = tabStorage();
  const draft = edit("stale draft still available to copy", page);
  writePageDrafts(storage, owner.uid, page.documentId, [draft]);
  const newer = await successful<Page>(
    await savePageBlocks(owner, page, content("newer saved text").blocks, page.updatedAt));

  expect(readPageDrafts(storage, owner.uid, page.documentId)).toEqual([draft]);
  expect(pageDraftStatus(draft, newer)).toBe("conflict");
  expect(pageDraftStatus(draft)).toBe("conflict");
  await failed(await savePageBlocks(owner, page, draft.content.blocks, draft.baseUpdatedAt), 409, "conflict");
  expect((await getPage(owner, page.documentId)).content).toEqual(newer.content);
  expect(readPageDrafts(storage, owner.uid, page.documentId)).toEqual([draft]);
});

it("[EC-1] recognizes page content already committed when the save acknowledgement was lost", async () => {
  const owner = await signIn();
  const page = await seedPage(owner);
  const draft = edit("committed before the tab reloaded", page);
  const prior = await successful<Page>(
    await savePageBlocks(owner, page, draft.content.blocks, draft.baseUpdatedAt));
  const saved = await getPage(owner, page.documentId);
  expect(saved.updatedAt).toBe(prior.updatedAt);
  expect(saved.updatedAt).not.toBe(draft.baseUpdatedAt);
  expect(pageDraftStatus(draft, saved)).toBe("saved");
});
