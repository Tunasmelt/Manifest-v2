import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from "jose";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { CanvasBlock, ContentState, Document, Page, Profile } from "@manifest/types";
import { createApiHandler } from "../../functions/neon/api";
import { createTokenVerifier } from "../../functions/neon/auth";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

// FEAT-003 ISS-2 (ADR-008, FEAT-025): Security Rules are gone, so these carried checks assert the same
// authorisation through the Neon API (POST /editor, /editor/read, /editor/discover, /editor/interact and the
// profile API) on loopback Postgres with locally signed sessions. Test names are unchanged.

// The editor's loopback test database, shared with FEAT-005 to FEAT-017; the suite rebuilds its schemas.
const databaseName = "manifest_feat017_test";
const defaultDatabaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const loopback = ["localhost", "127.0.0.1"];
const kid = "feat003-rules-run-key";

interface Actor {
  uid: string;
  token: string;
}

interface Person extends Actor {
  username: string;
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
let api: (request: Request) => Promise<Response>;

beforeAll(async () => {
  const databaseUrl = new URL(process.env.MANIFEST_TEST_DATABASE_URL ?? defaultDatabaseUrl);
  if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
      !loopback.includes(databaseUrl.hostname) || databaseUrl.pathname !== `/${databaseName}` ||
      databaseUrl.search || databaseUrl.hash) {
    throw new Error("Authorisation acceptance tests require the dedicated loopback Postgres test database.");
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
  api = createApiHandler({ pool, verify });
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

// A signed-in user with a manifest.profiles row, which collaborators and reader activity reference.
async function person(displayName = "River Writer"): Promise<Person> {
  const actor = await signIn();
  const username = word("u");
  await pool!.query(
    "insert into manifest.profiles (id, username, display_name) values ($1, $2, $3)",
    [actor.uid, username, displayName],
  );
  return { ...actor, username };
}

function post(path: string, body: object, actor?: Actor): Promise<Response> {
  const headers = new Headers({ "content-type": "application/json" });
  if (actor) headers.set("authorization", `Bearer ${actor.token}`);
  return handler(new Request(`http://localhost${path}`, { method: "POST", headers, body: JSON.stringify(body) }));
}

const command = (body: object, actor?: Actor) => post("/editor", body, actor);
const readSignedOut = (documentId: string) => post("/editor/read", { documentId });
const read = (documentId: string, actor: Actor) => post("/editor/read", { documentId }, actor);
const discover = (body: object, actor?: Actor) => post("/editor/discover", body, actor);

function profileCall(method: string, path: string, actor?: Actor, body?: unknown): Promise<Response> {
  const headers = new Headers();
  if (actor) headers.set("authorization", `Bearer ${actor.token}`);
  if (body !== undefined) headers.set("content-type", "application/json");
  return api(new Request(`http://localhost${path}`, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  }));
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

async function refused(response: Response, label: string) {
  const payload = await response.text();
  expect(response.status >= 400 && response.status < 500, `${label}: ${response.status} ${payload}`).toBe(true);
}

const forbidden = (response: Response, label?: string) => failed(response, 403, "forbidden", label);

function textBlock(text: string, id = "body"): CanvasBlock {
  return {
    type: "text", id, x: 0, y: 0, width: 300, alignment: "left",
    content: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] }),
  };
}

const wordsBlock = (count: number) => [textBlock(Array.from({ length: count }, () => "word").join(" "))];

const create = async (owner: Actor) =>
  successful<{ document: Document; page: Page }>(await command({ kind: "create", format: "portrait", typographyPreset: "magazine" }, owner));

const open = async (actor: Actor, documentId: string) =>
  successful<Opened>(await command({ kind: "open", documentId }, actor));

const save = (actor: Actor, page: Page, blocks: unknown[]) => command({
  kind: "save", documentId: page.documentId, pageId: page.id, expectedUpdatedAt: page.updatedAt, blocks, timeZone: "UTC",
}, actor);

const publication = async (actor: Actor, documentId: string, nextState: ContentState) =>
  successful<Document>(await command({ kind: "publication", documentId, nextState }, actor));

const invite = (owner: Actor, documentId: string, username: string, role: string) =>
  command({ kind: "invite", documentId, username, role }, owner);

const sessions = async (actor: Actor) =>
  successful<{ date: string; wordCount: number }[]>(await command({ kind: "sessions" }, actor));

// A document in the given content state, with one page of text, through the editor's commands.
async function documentIn(owner: Actor, state: ContentState, text = "We stopped to watch the river.") {
  const { document, page } = await create(owner);
  const saved = await successful<Page>(await save(owner, page, [textBlock(text)]));
  if (state !== "private") await publication(owner, document.id, "draft");
  if (state === "public") await publication(owner, document.id, "public");
  return { document, page: saved };
}

const claimable = () => `writer_${randomBytes(4).toString("hex")}`;

async function profileOf(response: Response): Promise<Profile> {
  const payload = await response.json() as { data?: Profile };
  expect(response.status, JSON.stringify(payload)).toBe(200);
  expect(payload.data).toBeDefined();
  return payload.data!;
}

it("[REQ-010.a] anyone can read a profile and only its user can update it", async () => {
  const holder = await signIn();
  const other = await signIn();
  await profileOf(await profileCall("GET", "/v1/me", holder));
  const username = claimable();
  await profileOf(await profileCall("PUT", "/v1/me/username", holder, { username }));
  const before = await profileOf(await profileCall("GET", "/v1/me", holder));

  // A signed-out reader gets the profile.
  const signedOut = await successful<{ profile: { id: string; username: string; displayName: string }; following: unknown }>(
    await discover({ kind: "profile", username }));
  expect(signedOut.profile).toMatchObject({ id: holder.uid, username, displayName: before.displayName });
  expect(signedOut.following).toBeNull();

  // Signed out, the profile API changes nothing.
  for (const [method, path, body] of [
    ["PUT", "/v1/me/username", { username: claimable() }],
    ["PUT", "/v1/me/interests", { interests: ["fiction"] }],
  ] as const) {
    expect((await profileCall(method, path, undefined, body)).status, `${method} ${path} signed out`).toBe(401);
  }

  // Another user naming the holder in the body changes only their own profile.
  await profileOf(await profileCall("GET", "/v1/me", other));
  const otherName = claimable();
  const renamed = await profileOf(await profileCall("PUT", "/v1/me/username", other, {
    username: otherName, uid: holder.uid, id: holder.uid, userId: holder.uid,
  }));
  expect(renamed).toMatchObject({ id: other.uid, username: otherName });
  const interests = await profileOf(await profileCall("PUT", "/v1/me/interests", other, {
    interests: ["poetry"], uid: holder.uid, id: holder.uid, userId: holder.uid,
  }));
  expect(interests.id).toBe(other.uid);

  expect(await profileOf(await profileCall("GET", "/v1/me", holder))).toEqual(before);
  const after = await successful<{ profile: { id: string; username: string } }>(await discover({ kind: "profile", username }));
  expect(after.profile).toMatchObject({ id: holder.uid, username });
  const { rows } = await pool!.query<{ username: string }>("select username from manifest.profiles where id = $1", [holder.uid]);
  expect(rows).toEqual([{ username }]);
});

it("[REQ-010.b] a free username can be claimed once", async () => {
  const holder = await signIn();
  const claimant = await signIn();
  await profileOf(await profileCall("GET", "/v1/me", holder));
  const temporary = (await profileOf(await profileCall("GET", "/v1/me", claimant))).username;
  const username = claimable();

  await profileOf(await profileCall("PUT", "/v1/me/username", holder, { username }));
  const response = await profileCall("PUT", "/v1/me/username", claimant, { username });
  expect(response.status).toBe(409);

  expect((await profileOf(await profileCall("GET", "/v1/me", holder))).username).toBe(username);
  expect((await profileOf(await profileCall("GET", "/v1/me", claimant))).username).toBe(temporary);
  const { rows } = await pool!.query<{ id: string }>("select id from manifest.profiles where username = $1", [username]);
  expect(rows).toEqual([{ id: holder.uid }]);
});

it("[REQ-011.a] signed-out readers can read public documents and pages", async () => {
  const owner = await person();
  const other = await person("Hill Writer");
  const documents = {
    private: await documentIn(owner, "private"),
    draft: await documentIn(owner, "draft"),
    public: await documentIn(owner, "public"),
  };

  for (const state of ["private", "draft"] as const) {
    const { document } = documents[state];
    await forbidden(await readSignedOut(document.id), `${state} signed out`);
    await failed(await command({ kind: "open", documentId: document.id }), 401, "forbidden", `${state} open signed out`);
    await forbidden(await command({ kind: "open", documentId: document.id }, other), `${state} open by another user`);
    await forbidden(await read(document.id, other), `${state} read by another user`);
  }
  const { document, page } = documents.public;
  const opened = await successful<Opened>(await readSignedOut(document.id));
  expect(opened.document).toMatchObject({ id: document.id, contentState: "public" });
  expect(opened.pages).toMatchObject([{ id: page.id, content: page.content }]);
});

it("[REQ-011.b] an editor collaborator can edit pages while viewers and commenters can read", async () => {
  const owner = await person();
  const viewer = await person("River Viewer");
  const commenter = await person("River Commenter");
  const editor = await person("River Editor");
  const { document, page } = await documentIn(owner, "draft");
  for (const [collaborator, role] of [[viewer, "viewer"], [commenter, "commenter"], [editor, "editor"]] as const) {
    await successful<unknown>(await invite(owner, document.id, collaborator.username, role));
  }

  for (const [uid, label] of [[viewer, "viewer"], [commenter, "commenter"]] as const) {
    const opened = await open(uid, document.id);
    expect(opened.document).toMatchObject({ id: document.id, contentState: "draft" });
    expect(opened.pages).toMatchObject([{ id: page.id, content: page.content }]);
    expect((await successful<Opened>(await read(document.id, uid))).pages).toHaveLength(1);
    await forbidden(await save(uid, page, wordsBlock(3)), `${label} save`);
    await forbidden(await command({ kind: "rename", documentId: document.id, title: "Changed" }, uid), `${label} rename`);
    await forbidden(await command({ kind: "append", documentId: document.id }, uid), `${label} append`);
  }
  expect((await open(owner, document.id)).pages).toMatchObject([{ id: page.id, content: page.content }]);

  const edited = wordsBlock(4);
  await successful<Page>(await save(editor, page, edited));
  expect((await open(owner, document.id)).pages).toMatchObject([{ id: page.id, content: { blocks: edited } }]);
});

it("[REQ-011.c] an author can create their own document and cannot assign it to another user", async () => {
  const owner = await person();
  const other = await person("Hill Writer");

  const created = await successful<{ document: Document }>(await command({
    kind: "create", format: "portrait", typographyPreset: "magazine",
    ownerId: other.uid, owner_id: other.uid, uid: other.uid,
  }, owner));
  expect(created.document.ownerId).toBe(owner.uid);
  expect((await open(owner, created.document.id)).document.ownerId).toBe(owner.uid);
  await forbidden(await command({ kind: "open", documentId: created.document.id }, other));
  const listed = await successful<{ items: Document[] }>(await command({ kind: "list" }, other));
  expect(listed.items.map(({ id }) => id)).not.toContain(created.document.id);
  const { rows } = await pool!.query<{ owner_id: string }>(
    "select owner_id from manifest_editor.documents where id = $1", [created.document.id]);
  expect(rows).toEqual([{ owner_id: owner.uid }]);
  await failed(await command({ kind: "create", format: "portrait", typographyPreset: "magazine" }), 401, "forbidden");
});

it("[REQ-012.a] highlights, bookmarks, progress and writing sessions are private to their user", async () => {
  const owner = await person();
  const reader = await person("River Reader");
  const other = await person("Hill Reader");
  const { document, page: first } = await create(owner);
  await successful<Page>(await save(owner, first, [textBlock("We stopped to watch the river.")]));
  await successful<Page>(await command({ kind: "append", documentId: document.id }, owner));
  await publication(owner, document.id, "draft");
  await publication(owner, document.id, "public");

  const highlight = await successful<{ id: string; userId: string }>(await command({
    kind: "highlight", documentId: document.id, pageId: first.id, blockId: "body",
    quote: "watch the river", startOffset: 14, endOffset: 29, color: "green",
  }, reader));
  expect(highlight.userId).toBe(reader.uid);
  await successful<unknown>(await command({ kind: "bookmark", documentId: document.id, bookmarked: true }, reader));
  await successful<unknown>(await command({ kind: "progress", documentId: document.id, pageNumber: 2 }, reader));
  const own = await create(reader);
  await successful<Page>(await save(reader, own.page, wordsBlock(5)));
  const readerState = async () => successful<{ highlights: { id: string; color: string }[]; pageNumber: number | null; bookmarked: boolean }>(
    await command({ kind: "readerState", documentId: document.id }, reader));
  const original = await readerState();
  expect(original).toMatchObject({ highlights: [{ id: highlight.id, color: "green" }], pageNumber: 2, bookmarked: true });
  const readerSessions = await sessions(reader);
  expect(readerSessions).toMatchObject([{ wordCount: 5 }]);

  // Another user reads none of the reader's records.
  expect(await successful<unknown>(await command({ kind: "readerState", documentId: document.id }, other)))
    .toEqual({ highlights: [], pageNumber: null, bookmarked: false });
  expect(await successful<unknown[]>(await command({ kind: "highlights", documentId: document.id }, other))).toEqual([]);
  expect(await sessions(other)).toEqual([]);

  // Another user cannot change or remove them.
  await forbidden(await command({
    kind: "highlightColor", documentId: document.id, highlightId: highlight.id, color: "blue",
  }, other), "highlight colour");
  await forbidden(await command({ kind: "removeHighlight", documentId: document.id, highlightId: highlight.id }, other), "remove highlight");
  await successful<unknown>(await command({ kind: "bookmark", documentId: document.id, bookmarked: false, userId: reader.uid }, other));
  await successful<unknown>(await command({ kind: "progress", documentId: document.id, pageNumber: 1, userId: reader.uid }, other));
  await forbidden(await save(other, own.page, wordsBlock(50)), "save into the reader's document");
  expect(await readerState()).toEqual(original);
  expect(await sessions(reader)).toEqual(readerSessions);

  // The reader still changes their own records.
  await successful<unknown>(await command({
    kind: "highlightColor", documentId: document.id, highlightId: highlight.id, color: "blue",
  }, reader));
  await successful<unknown>(await command({ kind: "progress", documentId: document.id, pageNumber: 1 }, reader));
  await successful<unknown>(await command({ kind: "bookmark", documentId: document.id, bookmarked: false }, reader));
  expect(await readerState()).toMatchObject({ highlights: [{ id: highlight.id, color: "blue" }], pageNumber: 1, bookmarked: false });
});

it("[REQ-012.b] a user can only increase their own writing session word count", async () => {
  const owner = await person();
  const other = await person("Hill Writer");
  const { document, page } = await create(owner);
  const total = async () => (await sessions(owner)).reduce((sum, session) => sum + session.wordCount, 0);

  const ten = await successful<Page>(await save(owner, page, wordsBlock(10)));
  expect(await total()).toBe(10);
  // Removing words does not lower the day's count.
  const five = await successful<Page>(await save(owner, ten, wordsBlock(5)));
  expect(await total()).toBe(10);
  // Adding words raises it.
  const fifteen = await successful<Page>(await save(owner, five, wordsBlock(15)));
  expect(await total()).toBe(20);

  // No command sets or resets the count.
  await refused(await command({ kind: "session", date: "2026-01-01", wordCount: 0 }, owner), "session command");
  await refused(await command({ kind: "writingSession", date: "2026-01-01", wordCount: 0 }, owner), "writing session command");
  // The sessions command only reads, whatever it carries.
  await successful<unknown>(await command({ kind: "sessions", wordCount: 0, sessions: [] }, owner));
  expect(await total()).toBe(20);
  await forbidden(await save(other, fifteen, wordsBlock(1)), "another user's save");
  expect(await total()).toBe(20);
  const current = await open(owner, document.id);
  await successful<unknown>(await command({
    kind: "deleteDocument", documentId: document.id, expectedUpdatedAt: current.document.updatedAt,
  }, owner));
  expect(await total()).toBe(20);
  expect(await sessions(other)).toEqual([]);
});

it("[REQ-013.a] a collection is public but clients cannot create, update or delete collections", async () => {
  const owner = await person();
  const slug = `curated-${randomBytes(4).toString("hex")}`;
  const created = `new-${randomBytes(4).toString("hex")}`;
  await pool!.query("insert into manifest_editor.collections (slug, title) values ($1, $2)", [slug, "Curated collection"]);
  const stored = async () => (await pool!.query(
    "select slug, title, tagline from manifest_editor.collections where slug = any($1::text[]) order by slug", [[slug, created]],
  )).rows;
  const before = await stored();
  expect(before).toEqual([{ slug, title: "Curated collection", tagline: null }]);

  const writes = [
    { kind: "createCollection", slug: created, title: "New collection" },
    { kind: "collection", slug: created, title: "New collection", create: true },
    { kind: "updateCollection", slug, title: "Updated" },
    { kind: "saveCollection", slug, title: "Updated" },
    { kind: "deleteCollection", slug },
    { kind: "removeCollection", slug },
  ];
  for (const actor of [undefined, owner]) {
    for (const path of ["/editor", "/editor/discover", "/editor/interact"]) {
      for (const body of writes) {
        const response = await post(path, body, actor);
        if (path === "/editor/discover" && body.kind === "collection") {
          // A read: it answers, and it writes nothing.
          expect([200, 404], `${path} ${body.kind}`).toContain(response.status);
          continue;
        }
        await refused(response, `${actor ? "signed in" : "signed out"} ${path} ${body.kind}`);
      }
    }
  }

  expect(await stored()).toEqual(before);
  const signedOut = await successful<{ slug: string; title: string }>(await discover({ kind: "collection", slug }));
  expect(signedOut).toMatchObject({ slug, title: "Curated collection" });
  const listed = await successful<{ slug: string }[]>(await discover({ kind: "collections" }));
  expect(listed.map((item) => item.slug)).toContain(slug);
  expect(listed.map((item) => item.slug)).not.toContain(created);
});

it("[EC-1] a collaborator cannot take ownership or change the collaborators map", async () => {
  const owner = await person();
  const editor = await person("River Editor");
  const other = await person("Hill Writer");
  const { document, page } = await documentIn(owner, "draft");
  await successful<unknown>(await invite(owner, document.id, editor.username, "editor"));

  await forbidden(await invite(editor, document.id, other.username, "editor"), "editor invites");
  await forbidden(await invite(editor, document.id, editor.username, "viewer"), "editor changes own role");
  await forbidden(await command({ kind: "revoke", documentId: document.id, collaboratorUid: editor.uid }, editor), "editor revokes");
  await forbidden(await command({ kind: "collaborators", documentId: document.id }, editor), "editor lists");
  await forbidden(await command({ kind: "publication", documentId: document.id, nextState: "public" }, editor), "editor publishes");
  await forbidden(await command({
    kind: "deleteDocument", documentId: document.id, expectedUpdatedAt: (await open(editor, document.id)).document.updatedAt,
  }, editor), "editor deletes");
  // An editor's save cannot carry a new owner.
  await successful<Page>(await command({
    kind: "save", documentId: document.id, pageId: page.id, expectedUpdatedAt: page.updatedAt,
    blocks: wordsBlock(2), ownerId: editor.uid, collaborators: { [other.uid]: "editor" },
  }, editor));
  await forbidden(await command({ kind: "open", documentId: document.id }, other), "other before invite");
  expect((await open(owner, document.id)).document.ownerId).toBe(owner.uid);
  expect(await successful<{ uid: string; role: string }[]>(await command({ kind: "collaborators", documentId: document.id }, owner)))
    .toEqual([{ uid: editor.uid, username: editor.username, role: "editor" }]);

  await successful<unknown>(await invite(owner, document.id, other.username, "viewer"));
  expect((await open(other, document.id)).document.id).toBe(document.id);
  const collaborators = await successful<{ uid: string; role: string }[]>(
    await command({ kind: "collaborators", documentId: document.id }, owner));
  expect(collaborators.map(({ uid, role }) => ({ uid, role })).sort((a, b) => a.uid.localeCompare(b.uid)))
    .toEqual([{ uid: editor.uid, role: "editor" }, { uid: other.uid, role: "viewer" }].sort((a, b) => a.uid.localeCompare(b.uid)));
});

it("[EC-2] removing a collaborator revokes access to the draft and its pages immediately", async () => {
  const owner = await person();
  const viewer = await person("River Viewer");
  const { document, page } = await documentIn(owner, "draft");
  await successful<unknown>(await invite(owner, document.id, viewer.username, "viewer"));

  expect((await open(viewer, document.id)).pages).toMatchObject([{ id: page.id }]);
  expect((await successful<Opened>(await read(document.id, viewer))).pages).toMatchObject([{ id: page.id }]);
  await successful<unknown>(await command({ kind: "revoke", documentId: document.id, collaboratorUid: viewer.uid }, owner));
  await forbidden(await command({ kind: "open", documentId: document.id }, viewer), "open after revoke");
  await forbidden(await read(document.id, viewer), "read after revoke");
  expect(await successful<{ document: Document }[]>(await command({ kind: "shared" }, viewer))).toEqual([]);
});

it("[EC-3] an author can publish through draft but cannot make a private document public directly", async () => {
  const owner = await person();
  const { document } = await documentIn(owner, "private");

  await failed(await command({ kind: "publication", documentId: document.id, nextState: "public" }, owner), 400, "invalid");
  expect((await open(owner, document.id)).document.contentState).toBe("private");
  await forbidden(await readSignedOut(document.id), "private signed out");

  expect(await publication(owner, document.id, "draft")).toMatchObject({ contentState: "draft" });
  expect(await publication(owner, document.id, "public")).toMatchObject({ contentState: "public" });
  const opened = await successful<Opened>(await readSignedOut(document.id));
  expect(opened.document).toMatchObject({ id: document.id, contentState: "public" });
});
