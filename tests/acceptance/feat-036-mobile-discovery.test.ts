import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Client } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Document, Page } from "@manifest/types";
import { discoveryAnswer, type DiscoveredDocument, type DiscoveryCommand } from "../../packages/db/src/explore";
import { requestNeonEditor, type NeonEditorCommand } from "../../packages/db/src/neon-editor";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";
import { localAuth } from "../support/local-auth";
import {
  createMobileAuthorController, createMobileCollectionController, createMobileFollowingController,
  type DiscoverySend, type MobileAuthorController, type MobileCollectionController, type MobileFollowingController,
} from "../../apps/mobile/lib/public-discovery";

const databaseName = "manifest_feat036_test";
type Actor = { uid: string; token: string; username: string };
let pool: ReturnType<typeof createEditorPool>;
let auth: Awaited<ReturnType<typeof localAuth>>;
let server: Server;
let endpoint: string;
const failedKinds = new Set<string>();
const received: DiscoveryCommand[] = [];
let followGate: { entered(): void; wait: Promise<void> } | undefined;

beforeAll(async () => {
  const admin = new Client({ connectionString: "postgresql://manifest_test:manifest_test@127.0.0.1:55417/postgres" });
  await admin.connect();
  try {
    if (!(await admin.query("select 1 from pg_database where datname=$1", [databaseName])).rowCount) await admin.query(`create database ${databaseName}`);
  } finally { await admin.end(); }
  pool = createEditorPool(`postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`);
  await pool.query("drop schema if exists manifest_editor cascade");
  await pool.query("drop schema if exists manifest cascade");
  await applyEditorMigration(pool, await readFile(new URL("../../functions/neon/migrations/0001-profiles.sql", import.meta.url), "utf8"));
  for (const file of ["001-editor.sql", "002-pages.sql", "003-document-list.sql", "004-images.sql", "005-publish.sql", "006-collaborators.sql", "007-reader.sql", "008-discovery.sql"]) {
    await applyEditorMigration(pool, await readFile(new URL(`../../functions/neon/${file}`, import.meta.url), "utf8"));
  }
  auth = await localAuth();
  const handler = createNeonEditorHandler(pool, auth.verify);
  server = createServer(async (request, response) => {
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      const body = Buffer.concat(chunks).toString();
      const command = JSON.parse(body) as DiscoveryCommand;
      if (request.url === "/editor/discover") {
        received.push(command);
        if (failedKinds.has(command.kind)) { response.writeHead(503).end(); return; }
        if (command.kind === "follow" && followGate) { followGate.entered(); await followGate.wait; }
      }
      const headers = new Headers({ "content-type": "application/json" });
      if (request.headers.authorization) headers.set("authorization", request.headers.authorization);
      const result = await handler(new Request(endpoint + request.url, { method: "POST", headers, body }));
      response.writeHead(result.status, Object.fromEntries(result.headers.entries()));
      response.end(await result.text());
    } catch { response.writeHead(500).end(); }
  });
  await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
  endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await Promise.all([auth?.close(), pool?.end(), server && new Promise<void>((done, reject) => server.close(error => error ? reject(error) : done()))]);
});

function implemented<T>(run: () => T): T {
  let value: T | undefined; let error: unknown;
  try { value = run(); } catch (failure) { error = failure; }
  expect(error, "mobile discovery exposes a usable controller").toBeUndefined();
  expect(value).toBeDefined();
  return value!;
}
const author = (target: { username: string } | { ownerId: string }, viewer: Actor | null, request = send(viewer), size = 2): MobileAuthorController =>
  implemented(() => createMobileAuthorController(target, viewer?.uid ?? null, request, size));
const following = (viewer: Actor | null, request = send(viewer)): MobileFollowingController =>
  implemented(() => createMobileFollowingController(viewer?.uid ?? null, request, 20));
const collection = (slug: string | null, request = send(null)): MobileCollectionController =>
  implemented(() => createMobileCollectionController(slug, request));
const send = (person: Actor | null): DiscoverySend => async command => {
  const response = await fetch(endpoint + "/editor/discover", {
    method: "POST", headers: { "content-type": "application/json", ...(person && { authorization: "Bearer " + person.token }) }, body: JSON.stringify(command),
  });
  return discoveryAnswer<typeof command>(response);
};
async function person(): Promise<Actor> {
  const signed = await auth.signIn();
  const username = "d" + randomUUID().replace(/-/g, "").slice(0, 18);
  await pool.query("insert into manifest.profiles(id,username,display_name) values($1,$2,$3)", [signed.uid, username, "Discovery author"]);
  return { ...signed, username };
}
const rpc = <T>(actor: Actor, command: object) => requestNeonEditor(endpoint, "Bearer " + actor.token, command as NeonEditorCommand) as Promise<T>;
async function document(actor: Actor, state: "private" | "draft" | "public", title: string) {
  const created = await rpc<{ document: Document; page: Page }>(actor, { kind: "create", title, format: "portrait", typographyPreset: "novel" });
  if (state !== "private") await rpc(actor, { kind: "publication", documentId: created.document.id, nextState: "draft" });
  if (state === "public") await rpc(actor, { kind: "publication", documentId: created.document.id, nextState: "public" });
  return (await rpc<{ document: Document }>(actor, { kind: "open", documentId: created.document.id })).document;
}
async function fixture() {
  const owner = await person(); const viewer = await person();
  const published: Document[] = [];
  for (let i = 0; i < 5; i++) published.push(await document(owner, "public", `Public writing ${i}`));
  const privateDoc = await document(owner, "private", "Private writing");
  const draft = await document(owner, "draft", "Draft writing");
  const other = await person(); const otherDoc = await document(other, "public", "Other author writing");
  return { owner, viewer, published, privateDoc, draft, other, otherDoc };
}
async function curated(docs: { document: Document; position: number; note: string }[]) {
  const slug = "review-" + randomUUID();
  await pool.query("insert into manifest_editor.collections(slug,title,tagline) values($1,$2,$3)", [slug, "Curated writing", "Ordered public pieces"]);
  for (const entry of docs) await pool.query("insert into manifest_editor.collection_entries(collection_slug,document_id,position,note) values($1,$2,$3,$4)", [slug, entry.document.id, entry.position, entry.note]);
  return slug;
}
function publicOnly(documents: DiscoveredDocument[]) {
  for (const doc of documents) {
    expect(doc.contentState).toBe("public");
    expect(doc).not.toHaveProperty("draftToken");
    expect(doc).not.toHaveProperty("collaborators");
  }
}
function deferred() { let resolve!: () => void; const promise = new Promise<void>(done => { resolve = done; }); return { promise, resolve }; }

it("[REQ-148.a] loads public authors through username or Reader owner ID and pages only their public writing", async () => {
  const f = await fixture();
  const c = author({ username: f.owner.username }, null);
  expect(await c.load()).toBe(true);
  expect(c.snapshot()).toMatchObject({ status: "ready", profile: { profile: { id: f.owner.uid, username: f.owner.username }, following: null } });
  expect(c.snapshot().documents).toHaveLength(2);
  expect(c.snapshot().nextCursor).not.toBeNull();
  while (c.snapshot().nextCursor) expect(await c.loadMore()).toBe(true);
  const expected = [...f.published].sort((a, b) => b.publishedAt!.localeCompare(a.publishedAt!) || b.id.localeCompare(a.id)).map(doc => doc.id);
  expect(c.snapshot().documents.map(doc => doc.id)).toEqual(expected);
  expect(new Set(c.snapshot().documents.map(doc => doc.id)).size).toBe(5);
  publicOnly(c.snapshot().documents);
  const byId = author({ ownerId: f.owner.uid }, null);
  expect(await byId.load()).toBe(true);
  expect(byId.snapshot().profile?.profile.id).toBe(f.owner.uid);
  const empty = await person(); await document(empty, "private", "Hidden author writing");
  const emptyByName = author({ username: empty.username }, null);
  expect(await emptyByName.load()).toBe(true);
  expect(emptyByName.snapshot().documents).toEqual([]);
  const privateById = author({ ownerId: empty.uid }, null);
  expect(await privateById.load()).toBe(false);
  expect(privateById.snapshot()).toMatchObject({ status: "error", profile: null, documents: [] });
  expect(privateById.snapshot().error).toBeTruthy();
  const missing = author({ username: "missing_" + randomUUID() }, null);
  expect(await missing.load()).toBe(false);
  expect(missing.snapshot().status).toBe("error");
});

it("[REQ-149.a] acknowledges follow counts without replacing target following counts and refreshes Following after changes", async () => {
  const f = await fixture();
  const extra = await person();
  await send(f.owner)({ kind: "follow", targetUid: f.other.uid, following: true });
  await send(f.owner)({ kind: "follow", targetUid: extra.uid, following: true });
  const c = author({ username: f.owner.username }, f.viewer);
  const feed = following(f.viewer);
  expect(await c.load()).toBe(true); expect(await feed.load()).toBe(true);
  expect(c.snapshot().profile).toMatchObject({ following: false, followerCount: 0, followingCount: 2 });
  expect(feed.snapshot().documents).toEqual([]);
  expect(await c.setFollowing(true)).toBe(true);
  expect(c.snapshot().profile).toMatchObject({ following: true, followerCount: 1, followingCount: 2 });
  expect(await c.setFollowing(true)).toBe(true);
  expect(c.snapshot().profile?.followerCount).toBe(1);
  expect(await feed.load()).toBe(true);
  expect(new Set(feed.snapshot().documents.map(doc => doc.id))).toEqual(new Set(f.published.map(doc => doc.id)));
  publicOnly(feed.snapshot().documents);
  expect(await c.setFollowing(false)).toBe(true);
  expect(c.snapshot().profile).toMatchObject({ following: false, followerCount: 0, followingCount: 2 });
  expect(await feed.load()).toBe(true);
  expect(feed.snapshot().documents).toEqual([]);
  expect((await send(f.viewer)({ kind: "profile", username: f.owner.username })).following).toBe(false);
});

it("[REQ-150.a] loads curated index and ordered public entries with notes while distinguishing empty and missing collections", async () => {
  const f = await fixture();
  const slug = await curated([
    { document: f.published[0]!, position: 30, note: "Last public note" },
    { document: f.privateDoc, position: 20, note: "Private note" },
    { document: f.published[1]!, position: 10, note: "First public note" },
    { document: f.draft, position: 5, note: "Draft note" },
  ]);
  const index = collection(null); expect(await index.load()).toBe(true);
  expect(index.snapshot().collections).toContainEqual({ slug, title: "Curated writing", tagline: "Ordered public pieces" });
  const c = collection(slug); expect(await c.load()).toBe(true);
  expect(c.snapshot().collection?.entries.map(entry => [entry.document.id, entry.position, entry.note])).toEqual([
    [f.published[1]!.id, 10, "First public note"], [f.published[0]!.id, 30, "Last public note"],
  ]);
  publicOnly(c.snapshot().collection!.entries.map(entry => entry.document));
  for (const entry of c.snapshot().collection!.entries) {
    const r = await fetch(endpoint + "/editor/read", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ documentId: entry.document.id }) });
    expect(r.status).toBe(200);
  }
  const emptySlug = await curated([]); const empty = collection(emptySlug);
  expect(await empty.load()).toBe(true); expect(empty.snapshot().collection?.entries).toEqual([]);
  const missing = collection("missing-" + randomUUID()); expect(await missing.load()).toBe(false);
  expect(missing.snapshot()).toMatchObject({ status: "error", collection: null }); expect(missing.snapshot().error).toBeTruthy();
});

it("[EC-1] retains acknowledged data on real failed reads or writes and serializes delayed follow mutations", async () => {
  const f = await fixture(); const c = author({ username: f.owner.username }, f.viewer);
  expect(await c.load()).toBe(true);
  const before = structuredClone(c.snapshot());
  try {
    failedKinds.add("explore");
    expect(await c.loadMore()).toBe(false);
    expect(c.snapshot().documents).toEqual(before.documents); expect(c.snapshot().nextCursor).toEqual(before.nextCursor); expect(c.snapshot().pageError).toBeTruthy();
    failedKinds.clear(); failedKinds.add("profile");
    expect(await c.load()).toBe(false);
    expect(c.snapshot().profile).toEqual(before.profile); expect(c.snapshot().documents).toEqual(before.documents); expect(c.snapshot().error).toBeTruthy();
    failedKinds.clear(); expect(await c.load()).toBe(true);
    failedKinds.add("follow");
    expect(await c.setFollowing(true)).toBe(false);
    expect(c.snapshot().profile).toEqual(before.profile); expect(c.snapshot().followError).toBeTruthy();
  } finally { failedKinds.clear(); }
  const feed = following(f.viewer); expect(await feed.load()).toBe(true);
  await send(f.viewer)({ kind: "follow", targetUid: f.owner.uid, following: true }); expect(await feed.load()).toBe(true);
  const feedBefore = structuredClone(feed.snapshot().documents);
  try {
    failedKinds.add("followingFeed"); expect(await feed.load()).toBe(false);
    expect(feed.snapshot().documents).toEqual(feedBefore); expect(feed.snapshot().error).toBeTruthy();
  } finally { failedKinds.clear(); }
  const slug = await curated([{ document: f.published[0]!, position: 1, note: "Retained note" }]);
  for (const target of [null, slug]) {
    const cc = collection(target); expect(await cc.load()).toBe(true); const old = structuredClone(cc.snapshot());
    try {
      failedKinds.add(target === null ? "collections" : "collection"); expect(await cc.load()).toBe(false);
      expect(cc.snapshot().collections).toEqual(old.collections); expect(cc.snapshot().collection).toEqual(old.collection); expect(cc.snapshot().error).toBeTruthy();
    } finally { failedKinds.clear(); }
  }
  await send(f.viewer)({ kind: "follow", targetUid: f.owner.uid, following: false }); expect(await c.load()).toBe(true);
  const entered = deferred(), release = deferred(); followGate = { entered: entered.resolve, wait: release.promise }; received.length = 0;
  const pending = c.setFollowing(true);
  try {
    await entered.promise;
    expect(c.snapshot().busy).toBe(true); expect(c.snapshot().profile?.following).toBe(false);
    expect(await c.setFollowing(false)).toBe(false); expect(await c.loadMore()).toBe(false);
    expect(received.filter(command => command.kind === "follow")).toHaveLength(1);
  } finally { followGate = undefined; release.resolve(); }
  expect(await pending).toBe(true); expect(c.snapshot().profile?.following).toBe(true); expect(c.snapshot().busy).toBe(false);
});

it("[EC-2] refuses signed-out self and unknown-state follows and removes rolled-back writing from every public surface", async () => {
  const f = await fixture(); const anonymous = author({ username: f.owner.username }, null);
  expect(await anonymous.load()).toBe(true); received.length = 0;
  expect(await anonymous.setFollowing(true)).toBe(false); expect(anonymous.snapshot().followError).toBeTruthy();
  expect(received.filter(command => command.kind === "follow")).toEqual([]);
  const self = author({ username: f.owner.username }, f.owner); expect(await self.load()).toBe(true); received.length = 0;
  expect(await self.setFollowing(true)).toBe(false); expect(received.filter(command => command.kind === "follow")).toEqual([]);
  const unknown = author({ username: f.owner.username }, f.viewer, send(null)); expect(await unknown.load()).toBe(true);
  expect(unknown.snapshot().profile?.following).toBeNull(); received.length = 0;
  expect(await unknown.setFollowing(true)).toBe(false); expect(received.filter(command => command.kind === "follow")).toEqual([]);
  await expect(send(null)({ kind: "follow", targetUid: f.owner.uid, following: true })).rejects.toMatchObject({ kind: "forbidden" });
  await expect(send(f.owner)({ kind: "follow", targetUid: f.owner.uid, following: true })).rejects.toMatchObject({ kind: "invalid" });
  const signedOutFeed = following(null); expect(await signedOutFeed.load()).toBe(false); expect(signedOutFeed.snapshot().error).toBeTruthy();
  await send(f.viewer)({ kind: "follow", targetUid: f.owner.uid, following: true });
  const slug = await curated(f.published.map((doc, position) => ({ document: doc, position, note: `Note ${position}` })));
  const publicAuthor = author({ username: f.owner.username }, null, send(null), 20), feed = following(f.viewer), cc = collection(slug);
  expect(await publicAuthor.load()).toBe(true); expect(await feed.load()).toBe(true); expect(await cc.load()).toBe(true);
  const rolledBack = f.published[0]!;
  await rpc(f.owner, { kind: "publication", documentId: rolledBack.id, nextState: "draft" });
  expect(await publicAuthor.load()).toBe(true); expect(await feed.load()).toBe(true); expect(await cc.load()).toBe(true);
  const all = [publicAuthor.snapshot().documents, feed.snapshot().documents, cc.snapshot().collection!.entries.map(entry => entry.document)];
  for (const docs of all) { expect(docs.map(doc => doc.id)).not.toContain(rolledBack.id); publicOnly(docs); }
  const denied = await fetch(endpoint + "/editor/read", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ documentId: rolledBack.id }) });
  expect(denied.status).toBe(403);
});
