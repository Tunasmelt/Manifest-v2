import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Document, Page } from "@manifest/types";
import { localAuth } from "../support/local-auth";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

// FEAT-045 REQ-143 and REQ-144: the photo tray and flow content saves through the real Neon editor,
// on a dedicated loopback Postgres database and an in-memory object store.

const databaseName = "manifest_feat045_test";
const databaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
type Json = Record<string, any>;

class MemoryObjectStore {
  readonly objects = new Map<string, { bytes: Buffer; contentType: string }>();
  async put(bucket: string, key: string, bytes: Uint8Array, contentType: string) { this.objects.set(`${bucket}/${key}`, { bytes: Buffer.from(bytes), contentType }); }
  async get(bucket: string, key: string) {
    const object = this.objects.get(`${bucket}/${key}`);
    return object ? { bytes: new Uint8Array(object.bytes), contentType: object.contentType } : null;
  }
  async delete(bucket: string, key: string) { this.objects.delete(`${bucket}/${key}`); }
}

let auth: Awaited<ReturnType<typeof localAuth>>;
let pool: ReturnType<typeof createEditorPool>;
let editor: (request: Request) => Promise<Response>;
let trayMigration = false;
let png: Buffer;
let jpeg: Buffer;

beforeAll(async () => {
  // This suite creates and rebuilds only its fixed, dedicated loopback database.
  const admin = new Client({ connectionString: "postgresql://manifest_test:manifest_test@127.0.0.1:55417/postgres" });
  await admin.connect();
  try {
    if (!(await admin.query("select 1 from pg_database where datname = $1", [databaseName])).rowCount) {
      await admin.query(`create database ${databaseName}`);
    }
  } finally { await admin.end(); }
  auth = await localAuth();
  pool = createEditorPool(databaseUrl);
  await pool.query("drop schema if exists manifest_editor cascade");
  for (const filename of ["001-editor.sql", "002-pages.sql", "003-document-list.sql", "004-images.sql"]) {
    await applyEditorMigration(pool, await readFile(new URL(`../../functions/neon/${filename}`, import.meta.url), "utf8"));
  }
  try {
    const sql = await readFile(new URL("../../functions/neon/011-photo-tray.sql", import.meta.url), "utf8");
    await applyEditorMigration(pool, sql);
    trayMigration = true;
  } catch {
    trayMigration = false; // Planned migration; each test asserts it applied.
  }
  png = await readFile(new URL("./fixtures/pixel.png", import.meta.url));
  jpeg = await readFile(new URL("./fixtures/pixel.jpg", import.meta.url));
  const create = createNeonEditorHandler as unknown as (pool: unknown, verify: unknown, options?: { store: MemoryObjectStore }) => typeof editor;
  editor = create(pool, auth.verify, { store: new MemoryObjectStore() });
});
afterAll(async () => { await Promise.all([auth?.close(), pool?.end()]); });

async function coreFlow(): Promise<{ countFlowWords?: (doc: Json) => number }> {
  try {
    return await import(/* @vite-ignore */ new URL("../../packages/core/src/flow.ts", import.meta.url).href);
  } catch { return {}; }
}

function requireTray() {
  expect(trayMigration, "functions/neon/011-photo-tray.sql exists and applies").toBe(true);
}

async function call(token: string, body: object) {
  const response = await editor(new Request("http://localhost/editor", { method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(body) }));
  return { status: response.status, payload: await response.json() as Json };
}
async function ok<T = any>(token: string, body: object): Promise<T> {
  const { status, payload } = await call(token, body);
  expect(status, JSON.stringify(payload)).toBe(200);
  return payload.data as T;
}
async function uploadToTray(token: string, documentId: string, bytes: Buffer, contentType: string) {
  const query = new URLSearchParams({ documentId, target: "tray" });
  const response = await editor(new Request(`http://localhost/editor/images?${query}`, {
    method: "POST", headers: { "content-type": contentType, authorization: `Bearer ${token}` }, body: new Uint8Array(bytes) }));
  return { status: response.status, payload: await response.json() as Json };
}
async function uploaded(token: string, documentId: string, bytes: Buffer, contentType: string): Promise<string> {
  const { status, payload } = await uploadToTray(token, documentId, bytes, contentType);
  expect(status, JSON.stringify(payload)).toBe(200);
  const storagePath = (payload.data ?? payload).storagePath;
  expect(typeof storagePath).toBe("string");
  return storagePath as string;
}
const photosOf = (data: any): Json[] => Array.isArray(data) ? data : data?.photos ?? [];
const trayList = async (token: string, documentId: string) => photosOf(await ok(token, { kind: "trayList", documentId }));
const trayRemove = (token: string, documentId: string, storagePath: string) => call(token, { kind: "trayRemove", documentId, storagePath });

async function fixture() {
  const owner = await auth.signIn();
  const created = await ok<{ document: Document; page: Page }>(owner.token, { kind: "create", format: "portrait", typographyPreset: "novel" });
  const saveFlow = (page: Page, flow: Json) => call(owner.token, {
    kind: "save", documentId: created.document.id, pageId: page.id, flow, expectedUpdatedAt: page.updatedAt, timeZone: "UTC",
  });
  const open = () => ok<{ document: Document; pages: Page[] }>(owner.token, { kind: "open", documentId: created.document.id });
  return { owner, documentId: created.document.id, page: created.page, saveFlow, open };
}

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const floatImage = (storagePath: string) => ({ type: "floatImage", attrs: { storagePath, width: 40, align: "left", alt: "A tray photo" } });
const flowDoc = (...content: Json[]) => ({ type: "doc", content });
const flowOf = (page: Page) => (page.content as Json).flow as Json | undefined;
const placedPaths = (flow: Json | undefined) => (flow?.content ?? []).filter((node: Json) => node.type === "floatImage").map((node: Json) => node.attrs?.storagePath);

it("[REQ-143.a] an author adds, lists, places and removes photo tray photos through the Neon editor; a sixth photo, another user and removing a placed photo are rejected", async () => {
  requireTray();
  const f = await fixture();
  const other = await auth.signIn();
  const pngWidth = png.readUInt32BE(16);
  const pngHeight = png.readUInt32BE(20);

  const first = await uploaded(f.owner.token, f.documentId, png, "image/png");
  const second = await uploaded(f.owner.token, f.documentId, jpeg, "image/jpeg");
  const third = await uploaded(f.owner.token, f.documentId, png, "image/png");
  const listed = await trayList(f.owner.token, f.documentId);
  expect(listed.map(photo => photo.storagePath), "upload order").toEqual([first, second, third]);
  expect(listed[0]).toMatchObject({ contentType: "image/png", width: pngWidth, height: pngHeight, createdAt: expect.any(String) });
  expect(listed[1]).toMatchObject({ contentType: "image/jpeg", width: expect.any(Number), height: expect.any(Number) });
  expect(listed[1]!.width).toBeGreaterThan(0);

  // Another user cannot list, add or remove tray photos.
  expect((await call(other.token, { kind: "trayList", documentId: f.documentId })).status, "another user lists").toBe(403);
  expect((await uploadToTray(other.token, f.documentId, png, "image/png")).status, "another user adds").toBe(403);
  expect((await trayRemove(other.token, f.documentId, first)).status, "another user removes").toBe(403);
  expect((await trayList(f.owner.token, f.documentId)).map(photo => photo.storagePath)).toEqual([first, second, third]);

  // Place one on a page by saving flow content that references it.
  const placedSave = await f.saveFlow(f.page, flowDoc(floatImage(first), paragraph("Text beside the photo.")));
  expect(placedSave.status, JSON.stringify(placedSave.payload)).toBe(200);
  const placedPage = (await f.open()).pages[0]!;
  expect(placedPaths(flowOf(placedPage))).toEqual([first]);

  // Remove an unplaced photo.
  expect((await trayRemove(f.owner.token, f.documentId, second)).status).toBe(200);
  expect((await trayList(f.owner.token, f.documentId)).map(photo => photo.storagePath)).toEqual([first, third]);

  // Up to five photos; the sixth is rejected with a clear limit error.
  const fourth = await uploaded(f.owner.token, f.documentId, png, "image/png");
  const fifth = await uploaded(f.owner.token, f.documentId, jpeg, "image/jpeg");
  const sixth = await uploaded(f.owner.token, f.documentId, png, "image/png");
  expect((await trayList(f.owner.token, f.documentId)).map(photo => photo.storagePath)).toEqual([first, third, fourth, fifth, sixth]);
  const overLimit = await uploadToTray(f.owner.token, f.documentId, png, "image/png");
  expect(overLimit.status, JSON.stringify(overLimit.payload)).toBeGreaterThanOrEqual(400);
  expect(overLimit.status).toBeLessThan(500);
  expect(String(overLimit.payload.error ?? overLimit.payload.message ?? ""), "limit error message").toMatch(/five|5|limit/i);
  expect(await trayList(f.owner.token, f.documentId)).toHaveLength(5);

  // A placed photo cannot be removed until it is removed from the page.
  const refused = await trayRemove(f.owner.token, f.documentId, first);
  expect(refused.status, JSON.stringify(refused.payload)).toBeGreaterThanOrEqual(400);
  expect((await trayList(f.owner.token, f.documentId)).map(photo => photo.storagePath)).toContain(first);
  const cleared = await f.saveFlow(placedPage, flowDoc(paragraph("Text without the photo.")));
  expect(cleared.status, JSON.stringify(cleared.payload)).toBe(200);
  expect((await trayRemove(f.owner.token, f.documentId, first)).status).toBe(200);
  expect((await trayList(f.owner.token, f.documentId)).map(photo => photo.storagePath)).not.toContain(first);
});

it("[REQ-144.a] saving flow content keeps the revision, word count and image tracking rules of block pages", async () => {
  requireTray();
  const { countFlowWords } = await coreFlow();
  expect(typeof countFlowWords, "countFlowWords is exported from packages/core/src/flow.ts").toBe("function");
  const f = await fixture();

  // Persists with a new revision.
  const flow = flowDoc(paragraph("Six words of flowing text here."), { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Three more words" }] });
  const saved = await f.saveFlow(f.page, flow);
  expect(saved.status, JSON.stringify(saved.payload)).toBe(200);
  const reopened = await f.open();
  const page = reopened.pages[0]!;
  expect(flowOf(page)).toEqual(flow);
  expect(page.content.blocks).toEqual([]);
  expect(page.updatedAt).not.toBe(f.page.updatedAt);

  // A stale revision conflicts and changes nothing.
  const stale = await f.saveFlow(f.page, flowDoc(paragraph("Stale edit")));
  expect(stale.status).toBe(409);
  expect(flowOf((await f.open()).pages[0]!)).toEqual(flow);

  // Document word count includes flow text and matches the core calculation.
  expect(reopened.document.wordCount).toBe(9);
  expect(reopened.document.wordCount).toBe(countFlowWords!(flow));

  // A float image not in the document's tray or uploads is rejected.
  const elsewhere = await fixture();
  const foreign = await uploaded(elsewhere.owner.token, elsewhere.documentId, png, "image/png");
  const fabricated = `document-images/${f.owner.uid}/${f.documentId}/tray/${randomUUID()}.png`;
  for (const [label, path] of [["another document's tray photo", foreign], ["never uploaded", fabricated]] as const) {
    const response = await f.saveFlow(page, flowDoc(floatImage(path), paragraph("Beside it.")));
    expect(response.status, label).toBe(400);
  }
  expect(flowOf((await f.open()).pages[0]!)).toEqual(flow);

  // Removing a float image from a page keeps the photo in the tray.
  const photo = await uploaded(f.owner.token, f.documentId, png, "image/png");
  const placed = await f.saveFlow(page, flowDoc(floatImage(photo), paragraph("Beside the photo.")));
  expect(placed.status, JSON.stringify(placed.payload)).toBe(200);
  const withPhoto = (await f.open()).pages[0]!;
  expect(placedPaths(flowOf(withPhoto))).toEqual([photo]);
  const removed = await f.saveFlow(withPhoto, flowDoc(paragraph("Photo removed from the page.")));
  expect(removed.status, JSON.stringify(removed.payload)).toBe(200);
  expect(placedPaths(flowOf((await f.open()).pages[0]!))).toEqual([]);
  expect((await trayList(f.owner.token, f.documentId)).map(entry => entry.storagePath)).toEqual([photo]);
});
