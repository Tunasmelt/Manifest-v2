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
import { claimUsername, ensureProfile } from "../../functions/neon/profiles";

// FEAT-010 ISS-1 (ADR-008, Phase 8 step 11): explore, search, follows and collections run on Postgres
// through functions/neon/008-discovery.sql, functions/neon/discovery.ts and POST /editor/discover.

// The editor's loopback test database, shared with FEAT-017, FEAT-006 to FEAT-009; the suite rebuilds its schemas.
const databaseName = "manifest_feat017_test";
const defaultDatabaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const loopback = ["localhost", "127.0.0.1"];
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const kid = "feat010-run-key";

interface Actor {
  uid: string;
  token: string;
}

interface Person extends Actor {
  username: string;
  displayName: string;
}

interface ExploreItem {
  id: string;
  title: string;
  publishedAt: string;
  authorSummary: { username: string; displayName: string; avatarUrl?: string };
  [key: string]: unknown;
}

interface ExplorePage {
  items: ExploreItem[];
  nextCursor: unknown;
}

interface FollowResult {
  following: boolean;
  followingCount: number;
  followerCount: number;
}

interface ProfileView {
  profile: { id: string; username: string; displayName: string; avatarUrl?: string };
  followerCount: number;
  followingCount: number;
  following: boolean | null;
}

interface CollectionView {
  slug: string;
  title: string;
  tagline?: string;
  entries: { document: ExploreItem; position: number; note?: string }[];
}

type Pool = ReturnType<typeof createEditorPool>;

let jwksServer: Server | undefined;
let issuer: string;
let signingKey: CryptoKey;
let pool: Pool | undefined;
let handler: (request: Request) => Promise<Response>;
let discoveryMigration = false;

beforeAll(async () => {
  const databaseUrl = new URL(process.env.MANIFEST_TEST_DATABASE_URL ?? defaultDatabaseUrl);
  if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
      !loopback.includes(databaseUrl.hostname) || databaseUrl.pathname !== `/${databaseName}` ||
      databaseUrl.search || databaseUrl.hash) {
    throw new Error("Neon explore acceptance tests require the dedicated loopback Postgres test database.");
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
    "006-collaborators.sql", "007-reader.sql",
  ]) {
    const sql = await readFile(new URL(`../../functions/neon/${filename}`, import.meta.url), "utf8");
    await applyEditorMigration(pool, sql);
  }
  let discoverySql: string | undefined;
  try {
    discoverySql = await readFile(new URL("../../functions/neon/008-discovery.sql", import.meta.url), "utf8");
  } catch {
    discoverySql = undefined; // Planned; each discovery test asserts it was applied.
  }
  if (discoverySql !== undefined) {
    await applyEditorMigration(pool, discoverySql);
    discoveryMigration = true;
  }
  handler = createNeonEditorHandler(pool, verify);
}, 120_000);

afterAll(async () => {
  await Promise.all([
    pool?.end(),
    jwksServer && new Promise<void>((done) => jwksServer!.close(() => done())),
  ]);
});

function discoveryTables() {
  expect(discoveryMigration, "functions/neon/008-discovery.sql is applied").toBe(true);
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

// A signed-in user with a manifest.profiles row and a chosen username.
async function person(displayName = "Valley Reader"): Promise<Person> {
  const actor = await signIn();
  const username = word("u");
  await pool!.query(
    "insert into manifest.profiles (id, username, display_name) values ($1, $2, $3)",
    [actor.uid, username, displayName],
  );
  return { ...actor, username, displayName };
}

function command(body: object, actor?: Actor): Promise<Response> {
  const headers = new Headers({ "content-type": "application/json" });
  if (actor) headers.set("authorization", `Bearer ${actor.token}`);
  return handler(new Request("http://localhost/editor", { method: "POST", headers, body: JSON.stringify(body) }));
}

function discover(body: object, actor?: Actor | "invalid"): Promise<Response> {
  const headers = new Headers({ "content-type": "application/json" });
  if (actor === "invalid") headers.set("authorization", "Bearer not-a-session");
  else if (actor) headers.set("authorization", `Bearer ${actor.token}`);
  return handler(new Request("http://localhost/editor/discover", { method: "POST", headers, body: JSON.stringify(body) }));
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

const publication = async (actor: Actor, documentId: string, nextState: ContentState, mood?: string) =>
  successful<{ contentState: ContentState; draftToken: string | null }>(await command({
    kind: "publication", documentId, nextState, ...(mood === undefined ? {} : { mood }),
  }, actor));

// An author's document in the given state, through the editor's create, rename and publication commands.
async function authored(author: Actor, options: { state?: ContentState; title?: string; mood?: string } = {}) {
  const { state = "public", title, mood } = options;
  const created = await successful<{ document: Document; page: Page }>(
    await command({ kind: "create", format: "portrait", typographyPreset: "journal" }, author));
  const documentId = created.document.id;
  if (title !== undefined) await successful<Document>(await command({ kind: "rename", documentId, title }, author));
  if (state !== "private") await publication(author, documentId, "draft");
  if (state === "public") await publication(author, documentId, "public", mood);
  return documentId;
}

const setPublishedAt = (documentId: string, at: string) =>
  pool!.query("update manifest_editor.documents set published_at = $2 where id = $1", [documentId, at]);

const setReadTime = (documentId: string, minutes: number) =>
  pool!.query("update manifest_editor.documents set read_time_minutes = $2 where id = $1", [documentId, minutes]);

const explore = async (options: object, actor?: Actor | "invalid") =>
  successful<ExplorePage>(await discover({ kind: "explore", ...options }, actor));

const search = async (query: string, options: object = {}, actor?: Actor | "invalid") =>
  successful<ExplorePage>(await discover({ kind: "search", query, ...options }, actor));

const ids = (page: ExplorePage) => page.items.map((item) => item.id);

const follow = async (actor: Actor, targetUid: string, following: boolean) =>
  successful<FollowResult>(await discover({ kind: "follow", targetUid, following }, actor));

const profileOf = async (username: string, actor?: Actor) =>
  successful<ProfileView>(await discover({ kind: "profile", username }, actor));

async function followingFeed(actor: Actor, pageSize = 24): Promise<ExploreItem[]> {
  const data = await successful<ExploreItem[] | ExplorePage>(await discover({ kind: "followingFeed", pageSize }, actor));
  return Array.isArray(data) ? data : data.items;
}

it("[REQ-041.a] explore lists only public documents, newest published first, and paging reaches the last of a larger set", async () => {
  discoveryTables();
  const author = await person("Grove Writer");
  const origin = Date.parse("2099-01-01T00:00:00.000Z");
  const published: { id: string; at: string }[] = [];
  for (let index = 0; index < 60; index++) {
    const id = await authored(author);
    // Pairs share a publish time, so ties are broken by document ID.
    const at = new Date(origin + Math.floor(index / 2) * 60_000).toISOString();
    await setPublishedAt(id, at);
    published.push({ id, at });
  }
  const hidden = [await authored(author, { state: "private" }), await authored(author, { state: "draft" })];
  for (const id of hidden) await setPublishedAt(id, new Date(origin + 3_600_000).toISOString());
  const expected = [...published]
    .sort((a, b) => (a.at === b.at ? (a.id < b.id ? 1 : -1) : a.at < b.at ? 1 : -1))
    .map(({ id }) => id);

  const listed: ExploreItem[] = [];
  let cursor: unknown = undefined;
  for (let page = 0; page < 200; page++) {
    const result = await explore({ pageSize: 7, ...(cursor ? { cursor } : {}) });
    expect(result.items.length).toBeLessThanOrEqual(7);
    listed.push(...result.items);
    cursor = result.nextCursor;
    if (!cursor) break;
  }
  expect(cursor ?? null, "paging ends").toBeNull();
  const listedIds = listed.map(({ id }) => id);
  expect(new Set(listedIds).size, "no document repeats across pages").toBe(listedIds.length);
  expect(listedIds.slice(0, 60)).toEqual(expected);
  expect(listedIds.filter((id) => hidden.includes(id))).toEqual([]);
  const times = listed.map(({ publishedAt }) => Date.parse(publishedAt));
  expect(times.every((time, index) => index === 0 || time <= times[index - 1]!), "newest published first").toBe(true);
}, 120_000);

it("[REQ-041.b] filtering by a mood or read-time bucket returns only matching documents", async () => {
  discoveryTables();
  const author = await person("Ridge Writer");
  const origin = Date.parse("2031-01-01T00:00:00.000Z");
  const seeded: [mood: string, minutes: number][] = [["hopeful", 5], ["tender", 6], ["hopeful", 15], ["tender", 16]];
  const documents: string[] = [];
  for (const [index, [mood, minutes]] of seeded.entries()) {
    const id = await authored(author, { mood });
    await setPublishedAt(id, new Date(origin + index * 60_000).toISOString());
    await setReadTime(id, minutes);
    documents.push(id);
  }
  const draft = await authored(author, { state: "draft" });
  await pool!.query(
    "update manifest_editor.documents set mood = 'hopeful', read_time_minutes = 5, published_at = $2 where id = $1",
    [draft, new Date(origin + 3_600_000).toISOString()],
  );
  const [d1, d2, d3, d4] = documents as [string, string, string, string];

  const filtered = async (options: object) => ids(await explore({ pageSize: 10, ownerId: author.uid, ...options }));
  expect(await filtered({})).toEqual([d4, d3, d2, d1]);
  expect(await filtered({ mood: "hopeful" })).toEqual([d3, d1]);
  expect(await filtered({ mood: "tender" })).toEqual([d4, d2]);
  expect(await filtered({ readTime: "short" })).toEqual([d1]);
  expect(await filtered({ readTime: "medium" })).toEqual([d3, d2]);
  expect(await filtered({ readTime: "long" })).toEqual([d4]);
  expect(await filtered({ mood: "hopeful", readTime: "medium" })).toEqual([d3]);
  // Unfiltered by author, a mood filter still returns only that mood.
  const everyHopeful = (await explore({ pageSize: 100, mood: "hopeful" })).items;
  expect(everyHopeful.map(({ id }) => id)).toEqual(expect.arrayContaining([d3, d1]));
  expect(everyHopeful.map(({ id }) => id)).not.toContain(d2);
  expect(everyHopeful.map(({ id }) => id)).not.toContain(draft);
});

it("[REQ-042.a] a published title change and a username change are found at once; unpublishing removes the document from search", async () => {
  discoveryTables();
  const author = await signIn();
  const displayWord = word("d");
  await ensureProfile(pool!, { uid: author.uid, name: `Grove ${displayWord}` } as Parameters<typeof ensureProfile>[1]);
  const first = word();
  const documentId = await authored(author, { state: "draft", title: `Bramble ${first}` });
  expect(ids(await search(first)), "a draft is not searchable").toEqual([]);

  await publication(author, documentId, "public");
  expect(ids(await search(first)), "publishing makes the title searchable").toEqual([documentId]);
  expect(ids(await search(displayWord)), "the author's display name is searchable").toEqual([documentId]);

  const second = word();
  await successful<Document>(await command({ kind: "rename", documentId, title: `Copper ${second}` }, author));
  expect(ids(await search(second)), "the new title").toEqual([documentId]);
  expect(ids(await search(first)), "the old title").toEqual([]);

  const username = word("n");
  await claimUsername(pool!, author.uid, username);
  expect(ids(await search(username)), "the new username").toEqual([documentId]);
  const [item] = (await explore({ pageSize: 10, ownerId: author.uid })).items;
  expect(item?.authorSummary).toMatchObject({ username, displayName: `Grove ${displayWord}` });

  await publication(author, documentId, "draft");
  expect(ids(await search(second)), "unpublished, by title").toEqual([]);
  expect(ids(await search(username)), "unpublished, by username").toEqual([]);
});

it("[REQ-043.a] searching a word from a public document's title finds it; private and draft documents are never returned", async () => {
  discoveryTables();
  const author = await person("Lantern Writer");
  const other = await person("Other Writer");
  const term = word();
  const visible = await authored(author, { title: `Lantern ${term}` });
  const hidden = [
    await authored(other, { state: "private", title: `Lantern ${term}` }),
    await authored(author, { state: "draft", title: `Bramble ${term}` }),
  ];

  expect(ids(await search(term))).toEqual([visible]);
  expect(ids(await search(term.toUpperCase())), "case does not matter").toEqual([visible]);
  expect(ids(await search(`lantern ${term}`)), "every word must match").toEqual([visible]);
  expect(ids(await search(term, { pageSize: 10 })).filter((id) => hidden.includes(id))).toEqual([]);
});

it("[REQ-044.a] following raises both counts by one, unfollowing lowers them, and following twice changes nothing", async () => {
  discoveryTables();
  const reader = await person();
  const second = await person();
  const author = await person("Grove Writer");

  const followed = { following: true, followingCount: 1, followerCount: 1 };
  expect(await follow(reader, author.uid, true)).toEqual(followed);
  expect(await follow(reader, author.uid, true)).toEqual(followed);
  expect(await profileOf(author.username, reader)).toMatchObject({
    profile: { id: author.uid, username: author.username, displayName: "Grove Writer" },
    followerCount: 1, followingCount: 0, following: true,
  });
  expect(await profileOf(reader.username, reader)).toMatchObject({ followerCount: 0, followingCount: 1 });

  expect(await follow(second, author.uid, true)).toEqual({ following: true, followingCount: 1, followerCount: 2 });
  expect(await follow(reader, author.uid, false)).toEqual({ following: false, followingCount: 0, followerCount: 1 });
  expect(await follow(reader, author.uid, false)).toEqual({ following: false, followingCount: 0, followerCount: 1 });
  expect(await profileOf(author.username, reader)).toMatchObject({ followerCount: 1, following: false });
  expect(await profileOf(reader.username)).toMatchObject({ followerCount: 0, followingCount: 0 });

  await failed(await discover({ kind: "follow", targetUid: randomUUID(), following: true }, reader), 404, "not-found");
  await failed(await discover({ kind: "profile", username: word("u") }), 404, "not-found");
});

it("[REQ-045.a] the following list contains only public documents by followed users, newest first", async () => {
  discoveryTables();
  const reader = await person();
  const followedAuthor = await person("Grove Writer");
  const otherAuthor = await person("Ridge Writer");
  const origin = Date.parse("2030-06-01T00:00:00.000Z");
  const older = await authored(followedAuthor);
  const draft = await authored(followedAuthor, { state: "draft" });
  const newer = await authored(followedAuthor);
  const unfollowed = await authored(otherAuthor);
  const hidden = await authored(followedAuthor, { state: "private" });
  for (const [index, id] of [older, draft, newer, unfollowed, hidden].entries()) {
    await setPublishedAt(id, new Date(origin + index * 60_000).toISOString());
  }

  expect(await followingFeed(reader), "following nobody").toEqual([]);
  await follow(reader, followedAuthor.uid, true);
  expect((await followingFeed(reader)).map(({ id }) => id)).toEqual([newer, older]);
});

it("[REQ-046.a] a collection returns its documents in order with their notes, skipping documents no longer public", async () => {
  discoveryTables();
  const author = await person("Grove Writer");
  const [d1, d2, d3] = [await authored(author), await authored(author), await authored(author)];
  const d4 = await authored(author, { state: "draft" });
  const slug = `river-walks-${randomBytes(4).toString("hex")}`;
  await pool!.query(
    "insert into manifest_editor.collections (slug, title, tagline) values ($1, 'River walks', 'Paths along the water')",
    [slug],
  );
  for (const [documentId, position, note] of [
    [d1, 5, "Finish below the bridge."],
    [d2, 3, "Was public when selected."],
    [d4, 4, "Still being edited."],
    [d3, 1, "Start at the river."],
  ] as const) {
    await pool!.query(
      "insert into manifest_editor.collection_entries (collection_slug, document_id, position, note) values ($1, $2, $3, $4)",
      [slug, documentId, position, note],
    );
  }
  await publication(author, d2, "draft");

  const collection = await successful<CollectionView>(await discover({ kind: "collection", slug }));
  expect(collection).toMatchObject({ slug, title: "River walks", tagline: "Paths along the water" });
  expect(collection.entries.map(({ document, position, note }) => ({ id: document.id, position, note }))).toEqual([
    { id: d3, position: 1, note: "Start at the river." },
    { id: d1, position: 5, note: "Finish below the bridge." },
  ]);
  await failed(await discover({ kind: "collection", slug: `${slug}-missing` }), 404, "not-found");
  await failed(await discover({ kind: "collection", slug: "Not A Slug!" }), 404, "not-found");
});

it("[EC-1] a user cannot follow themselves", async () => {
  discoveryTables();
  const reader = await person();
  await failed(await discover({ kind: "follow", targetUid: reader.uid, following: true }, reader), 400, "invalid");
  expect(await profileOf(reader.username, reader)).toMatchObject({ followerCount: 0, followingCount: 0, following: false });
});

it("[EC-2] a search with no matching words returns an empty list, not an error", async () => {
  discoveryTables();
  const author = await person();
  await authored(author, { title: `Bramble ${word()}` });
  expect(await search(word("v"), { pageSize: 10 })).toEqual({ items: [], nextCursor: null });
  expect(await search("", { pageSize: 10 })).toEqual({ items: [], nextCursor: null });
  expect(await search("  !!! ", { pageSize: 10 })).toEqual({ items: [], nextCursor: null });
});

it("[ISS-1] signed out, explore, search, collections and profiles answer; follow and the following list need a session", async () => {
  discoveryTables();
  const author = await person("Grove Writer");
  const term = word();
  const documentId = await authored(author, { title: `Lantern ${term}` });
  const slug = `signed-out-${randomBytes(4).toString("hex")}`;
  await pool!.query("insert into manifest_editor.collections (slug, title) values ($1, 'Signed out')", [slug]);
  await pool!.query(
    "insert into manifest_editor.collection_entries (collection_slug, document_id, position) values ($1, $2, 1)",
    [slug, documentId],
  );

  for (const session of [undefined, "invalid"] as const) {
    const label = session ?? "no session";
    expect(ids(await explore({ pageSize: 10, ownerId: author.uid }, session)), label).toEqual([documentId]);
    expect(ids(await search(term, {}, session)), label).toEqual([documentId]);
    const collection = await successful<CollectionView>(await discover({ kind: "collection", slug }, session));
    expect(collection.entries.map(({ document }) => document.id), label).toEqual([documentId]);
    expect(await successful<ProfileView>(await discover({ kind: "profile", username: author.username }, session)), label)
      .toMatchObject({ profile: { id: author.uid, username: author.username }, following: null });
  }
  await failed(await discover({ kind: "follow", targetUid: author.uid, following: true }), 401, "forbidden");
  await failed(await discover({ kind: "followingFeed" }), 401, "forbidden");
  await failed(await discover({ kind: "followingFeed" }, "invalid"), 401, "forbidden");
  expect(await profileOf(author.username), "the signed-out follow left no follower").toMatchObject({ followerCount: 0 });
});

it("[ISS-1] explore, search, the following list and collections never carry draft tokens or collaborators", async () => {
  discoveryTables();
  const author = await person("Grove Writer");
  const reader = await person();
  const term = word();
  const documentId = await authored(author, { title: `Lantern ${term}` });
  const { rows } = await pool!.query<{ draft_token: string | null }>(
    "select draft_token from manifest_editor.documents where id = $1", [documentId]);
  const draftToken = rows[0]?.draft_token;
  expect(draftToken, "the published document kept its draft token").toEqual(expect.any(String));
  const slug = `tokens-${randomBytes(4).toString("hex")}`;
  await pool!.query("insert into manifest_editor.collections (slug, title) values ($1, 'Tokens')", [slug]);
  await pool!.query(
    "insert into manifest_editor.collection_entries (collection_slug, document_id, position) values ($1, $2, 1)",
    [slug, documentId],
  );
  await follow(reader, author.uid, true);

  const answers: [string, unknown][] = [
    ["explore", await explore({ pageSize: 10, ownerId: author.uid }, author)],
    ["search", await search(term, {}, author)],
    ["collection", await successful<CollectionView>(await discover({ kind: "collection", slug }, author))],
    ["followingFeed", await followingFeed(reader)],
  ];
  for (const [label, answer] of answers) {
    const text = JSON.stringify(answer);
    expect(text, label).toContain(documentId);
    expect(text, label).not.toContain(draftToken!);
    expect(text, label).not.toMatch(/"draftToken"|"collaborators"/);
  }
});

// Imports a discovery client file must not make for the explore, search, follow, collection and profile reads it now gets from Neon.
it("[ISS-1] the web explore, search, feed, collection and profile routes, follow action, sitemap and mobile explore and home feed use /editor/discover and no Firebase", async () => {
  const anyFirebase = { firebase: true, modules: ["apps/web/lib/server/firebase", "apps/mobile/lib/firebase", "functions/src"] };
  const webNeon = "apps/web/lib/server/neon-editor";
  const mobileNeon = "apps/mobile/lib/neon-editor";
  const files: { path: string; app: "web" | "mobile" | "none"; firebase?: boolean; modules?: string[]; neon?: string }[] = [
    { path: "functions/neon/discovery.ts", app: "none", ...anyFirebase },
    { path: "apps/web/app/(app)/explore/page.tsx", app: "web", ...anyFirebase, neon: webNeon },
    { path: "apps/web/app/api/explore/search/route.ts", app: "web", ...anyFirebase, neon: webNeon },
    { path: "apps/web/app/api/explore/feed/route.ts", app: "web", ...anyFirebase, neon: webNeon },
    { path: "apps/web/app/(app)/collections/[slug]/page.tsx", app: "web", ...anyFirebase, neon: webNeon },
    { path: "apps/web/app/(app)/profile/[username]/page.tsx", app: "web", ...anyFirebase, neon: webNeon },
    { path: "apps/web/lib/actions/profile.ts", app: "web", ...anyFirebase, neon: webNeon },
    { path: "apps/web/app/sitemap.ts", app: "web", ...anyFirebase, neon: webNeon },
    { path: "apps/web/components/explore/ExploreClient.tsx", app: "web", ...anyFirebase },
    { path: "apps/web/components/search/SearchPalette.tsx", app: "web", ...anyFirebase },
    { path: "apps/mobile/app/(tabs)/explore/index.tsx", app: "mobile", ...anyFirebase, neon: mobileNeon },
    // Writing sessions and the studio on mobile home stay on Firebase until Phase 8 step 14.
    { path: "apps/mobile/app/(tabs)/home/index.tsx", app: "mobile", neon: mobileNeon },
  ];
  const discoveryModules = ["functions/src/discovery", "functions/src/follows", "functions/src/search"];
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
    // The Firebase discovery callable, by name.
    if (/["']discoverDocuments["']/.test(text)) offending.push(`${entry.path}: discoverDocuments callable`);
    let usesNeon = false;
    for (const match of text.matchAll(statement)) {
      const specifier = (match[4] ?? match[5] ?? match[6] ?? match[7])!;
      let target: string | undefined;
      if (specifier.startsWith(".")) target = resolve(dirname(file), specifier);
      else if (specifier.startsWith("@/") && entry.app !== "none") target = resolve(repoRoot, "apps", entry.app, specifier.slice(2));
      const typeImport = match[4] !== undefined && typeOnly(match[2], match[3]);
      if (!typeImport && entry.neon && target !== undefined && within(target, entry.neon)) usesNeon = true;
      if (typeImport) continue;
      const bad = (target !== undefined && discoveryModules.some((module) => within(target!, module))) ||
        (entry.firebase === true && firebasePackage(specifier)) ||
        (target !== undefined && (entry.modules ?? []).some((module) => within(target!, module)));
      if (bad) offending.push(`${entry.path}: ${specifier}`);
    }
    if (entry.neon && !usesNeon) notNeon.push(`${entry.path}: ${entry.neon}`);
  }
  for (const client of ["apps/web/lib/server/neon-editor.ts", "apps/mobile/lib/neon-editor.ts"]) {
    const text = await readFile(resolve(repoRoot, client), "utf8").catch(() => "");
    if (!text.includes("/editor/discover")) notNeon.push(`${client}: /editor/discover`);
  }
  expect({ missing, offending, notNeon }).toEqual({ missing: [], offending: [], notNeon: [] });
});
