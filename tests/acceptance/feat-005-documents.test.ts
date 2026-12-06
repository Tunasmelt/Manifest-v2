import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from "jose";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { CanvasBlock, ContentState, Document, Page } from "@manifest/types";
import { createTokenVerifier } from "../../functions/neon/auth";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

// FEAT-005 ISS-2 (ADR-008): the carried document checks run against the Neon editor (POST /editor)
// instead of Firestore. Test names are unchanged so the harness keeps them as carried checks.

// The editor's loopback test database, shared with FEAT-017 and FEAT-006 to FEAT-013; the suite rebuilds its schemas.
const databaseName = "manifest_feat017_test";
const defaultDatabaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const loopback = ["localhost", "127.0.0.1"];
const kid = "feat005-run-key";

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
    throw new Error("Document acceptance tests require the dedicated loopback Postgres test database.");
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
const time = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString();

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

function command(body: object, actor?: Actor): Promise<Response> {
  const headers = new Headers({ "content-type": "application/json" });
  if (actor) headers.set("authorization", `Bearer ${actor.token}`);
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

async function failed(response: Response, status: number | number[], kind: string | string[], label?: string) {
  const payload = await response.json().catch(() => ({})) as { kind?: string };
  const statuses = ([] as number[]).concat(status);
  const kinds = ([] as string[]).concat(kind);
  expect(statuses, `${label ?? "status"}: ${JSON.stringify(payload)}`).toContain(response.status);
  expect(kinds, `${label ?? "kind"}: ${JSON.stringify(payload)}`).toContain(payload.kind);
  expect(statuses.indexOf(response.status), "status and kind agree").toBe(kinds.indexOf(payload.kind!));
}

function blocksWithWords(count: number, letter = "word"): CanvasBlock[] {
  const text = Array.from({ length: count }, () => letter).join(" ");
  return [{
    type: "text",
    id: "body",
    x: 0,
    y: 0,
    width: 300,
    alignment: "left",
    content: JSON.stringify({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    }),
  }];
}

const create = async (owner: Actor, format = "portrait", typographyPreset = "magazine") =>
  successful<{ document: Document; page: Page }>(await command({ kind: "create", format, typographyPreset }, owner));

const open = async (actor: Actor, documentId: string) =>
  successful<Opened>(await command({ kind: "open", documentId }, actor));

const append = async (owner: Actor, documentId: string) =>
  successful<Page>(await command({ kind: "append", documentId }, owner));

const saveBlocks = (owner: Actor, page: Page, blocks: unknown[]) => command({
  kind: "save", documentId: page.documentId, pageId: page.id, expectedUpdatedAt: page.updatedAt, blocks,
}, owner);

// A document with the given number of pages, through the editor's commands.
async function withPages(owner: Actor, count: number, typographyPreset = "magazine"): Promise<Opened> {
  const { document } = await create(owner, "portrait", typographyPreset);
  for (let index = 1; index < count; index += 1) await append(owner, document.id);
  return open(owner, document.id);
}

const order = (pages: Page[]) => pages.map(({ id, position }) => ({ id, position }));

const publication = async (actor: Actor, documentId: string, nextState: ContentState) =>
  successful<unknown>(await command({ kind: "publication", documentId, nextState }, actor));

it("[REQ-019.a] a new private document has the selected format, preset and one empty page", async () => {
  const owner = await signIn();
  const created = await successful<{ document: Document; page: Page }>(await command({
    kind: "create", title: "A new document", format: "landscape", typographyPreset: "journal",
  }, owner));

  expect(created).toMatchObject({
    document: {
      contentState: "private",
      ownerId: owner.uid,
      format: "landscape",
      typographyPreset: "journal",
      pageCount: 1,
    },
    page: { position: 0, content: { blocks: [] } },
  });
  const { document, pages } = await open(owner, created.document.id);
  expect(document).toMatchObject({
    ownerId: owner.uid,
    format: "landscape",
    typographyPreset: "journal",
    contentState: "private",
    pageCount: 1,
  });
  expect(pages).toMatchObject([{
    id: created.page.id,
    documentId: created.document.id,
    position: 0,
    content: { blocks: [] },
  }]);
  expect(pages).toHaveLength(1);
});

it("[REQ-019.b] a document with a page retains its existing format", async () => {
  const owner = await signIn();
  const { document } = await create(owner, "portrait");

  await failed(await command({ kind: "format", documentId: document.id, format: "square" }, owner), 400, "invalid");
  expect((await open(owner, document.id)).document.format).toBe("portrait");
});

it("[REQ-020.a] saving blocks updates the document's combined word count and preset read time", async () => {
  const owner = await signIn();
  const { pages } = await withPages(owner, 2, "magazine");
  await successful<Page>(await saveBlocks(owner, pages[0]!, blocksWithWords(130)));
  const second = await successful<Page>(await saveBlocks(owner, pages[1]!, blocksWithWords(10)));
  const replacement = blocksWithWords(240);

  const saved = await successful<Page>(await saveBlocks(owner, second, replacement));
  expect(saved).toMatchObject({ id: pages[1]!.id, content: { blocks: replacement } });
  const stored = await open(owner, pages[0]!.documentId);
  expect(stored.pages).toMatchObject([
    { id: pages[0]!.id, content: { blocks: blocksWithWords(130) } },
    { id: pages[1]!.id, content: { blocks: replacement } },
  ]);
  // 370 words at the magazine preset's 240 words per minute round to two minutes.
  expect(stored.document).toMatchObject({ wordCount: 370, pageCount: 2, readTimeMinutes: 2 });
});

it("[REQ-021.a] reordering 40 pages preserves every page at a distinct position", async () => {
  const owner = await signIn();
  const { document, pages } = await withPages(owner, 40);
  expect(pages).toHaveLength(40);
  const ids = pages.map((page) => page.id).reverse();

  await successful<unknown>(await command({ kind: "reorder", documentId: document.id, pageIds: ids }, owner));
  expect(order((await open(owner, document.id)).pages)).toEqual(ids.map((id, position) => ({ id, position })));
});

it("[REQ-021.b] deleting the middle page closes the gap in positions", async () => {
  const owner = await signIn();
  const { document, pages } = await withPages(owner, 4);

  await successful<unknown>(await command({
    kind: "deletePage", documentId: document.id, pageId: pages[1]!.id, expectedUpdatedAt: pages[1]!.updatedAt,
  }, owner));
  const stored = await open(owner, document.id);
  expect(order(stored.pages)).toEqual([pages[0]!, pages[2]!, pages[3]!].map(({ id }, position) => ({ id, position })));
  expect(stored.document.pageCount).toBe(3);
});

it("[REQ-022.a] the author's list pages through only their documents in descending edit order", async () => {
  const owner = await signIn();
  const other = await signIn();
  // 22 documents: more than one list page of 20.
  const documents: Document[] = [];
  for (let index = 0; index < 22; index += 1) documents.push((await create(owner)).document);
  const otherAuthor = (await create(other)).document;
  await publication(other, otherAuthor.id, "draft");
  await publication(other, otherAuthor.id, "public");

  // Distinct edit times, oldest first, with the two latest edits tied so the ID breaks the tie.
  const [tiedA, tiedB] = [documents[20]!, documents[21]!];
  for (const [index, document] of documents.entries()) {
    await pool!.query("update manifest_editor.documents set updated_at = $1 where id = $2",
      [time(Math.min(index, 20) + 1), document.id]);
  }
  await pool!.query("update manifest_editor.documents set updated_at = $1 where id = $2", [time(40), otherAuthor.id]);
  const tied = [tiedA.id, tiedB.id].sort().reverse();
  const expected = [...tied, ...documents.slice(0, 20).reverse().map(({ id }) => id)];

  const first = await successful<{ items: Document[]; nextCursor: { updatedAt: string; id: string } | null }>(
    await command({ kind: "list" }, owner));
  expect(first.items.map(({ id }) => id)).toEqual(expected.slice(0, 20));
  expect(first.nextCursor).toMatchObject({ id: expected[19] });
  const remainder = await successful<{ items: Document[]; nextCursor: unknown }>(
    await command({ kind: "list", cursor: first.nextCursor }, owner));
  expect(remainder.items.map(({ id }) => id)).toEqual(expected.slice(20));
  expect(remainder.nextCursor).toBeNull();
  expect([...first.items, ...remainder.items].every((item) => item.ownerId === owner.uid)).toBe(true);
});

it("[EC-1] a malformed block fails validation without writing to the page or document", async () => {
  const owner = await signIn();
  const { page } = await create(owner);
  const saved = await successful<Page>(await saveBlocks(owner, page, blocksWithWords(5)));
  const original = await open(owner, page.documentId);
  const invalidBlocks = [{ ...blocksWithWords(1)[0], width: "wide" }];

  await failed(await saveBlocks(owner, saved, invalidBlocks), 400, "invalid");
  expect(await open(owner, page.documentId)).toEqual(original);
});

it("[EC-2] only the owner can recursively remove the document and its child records", async () => {
  const owner = await person("River Writer");
  const reader = await person("River Reader");
  const otherAuthor = await person("Hill Writer");
  const { document, page } = await create(owner);
  const blockId = randomUUID();
  await successful<Page>(await command({
    kind: "save", documentId: document.id, pageId: page.id, expectedUpdatedAt: page.updatedAt,
    blocks: [{ ...blocksWithWords(1)[0], id: blockId, content: JSON.stringify({
      type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "We stopped to watch the river." }] }],
    }) }],
  }, owner));
  await publication(owner, document.id, "draft");
  await publication(owner, document.id, "public");
  const unrelated = await create(otherAuthor);

  const at = { documentId: document.id, pageId: page.id, blockId };
  await successful<unknown>(await command({
    kind: "highlight", ...at, quote: "watch the river", startOffset: 14, endOffset: 29, color: "green",
  }, reader));
  await successful<unknown>(await interact({ kind: "addComment", ...at, body: "The last sentence stayed with me." }, reader));
  const poll = await successful<{ id: string; options: { id: string }[] }>(await interact({
    kind: "createPoll", documentId: document.id, afterPageIndex: 0,
    question: "Which path should we take?", options: ["Along the river", "Over the hill"],
  }, owner));
  await successful<unknown>(await interact({
    kind: "vote", documentId: document.id, pollId: poll.id, optionId: poll.options[0]!.id,
  }, reader));

  const children = async () => {
    const count = async (sql: string, id: string) => Number((await pool!.query<{ n: string }>(sql, [id])).rows[0]!.n);
    return {
      documents: await count("select count(*) as n from manifest_editor.documents where id = $1", document.id),
      pages: await count("select count(*) as n from manifest_editor.pages where document_id = $1", document.id),
      highlights: await count("select count(*) as n from manifest_editor.highlights where document_id = $1", document.id),
      comments: await count("select count(*) as n from manifest_editor.comments where document_id = $1", document.id),
      polls: await count("select count(*) as n from manifest_editor.polls where document_id = $1", document.id),
      pollVotes: await count("select count(*) as n from manifest_editor.poll_votes where poll_id = $1", poll.id),
    };
  };
  expect(await children(), "every child record was seeded").toEqual({
    documents: 1, pages: 1, highlights: 1, comments: 1, polls: 1, pollVotes: 1,
  });

  const current = await open(owner, document.id);
  await failed(await command({
    kind: "deleteDocument", documentId: document.id, expectedUpdatedAt: current.document.updatedAt,
  }, otherAuthor), [403, 404], ["forbidden", "not-found"]);
  expect((await children()).documents).toBe(1);

  await successful<unknown>(await command({
    kind: "deleteDocument", documentId: document.id, expectedUpdatedAt: current.document.updatedAt,
  }, owner));
  expect(await children()).toEqual({ documents: 0, pages: 0, highlights: 0, comments: 0, polls: 0, pollVotes: 0 });
  expect((await open(otherAuthor, unrelated.document.id)).pages).toHaveLength(1);
});
