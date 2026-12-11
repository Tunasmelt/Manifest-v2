import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { CanvasBlock, CanvasContent, Document, Page } from "@manifest/types";
import { DbError } from "../../packages/db/src/errors";
import { localAuth } from "../support/local-auth";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";
import { canvasBlockText, updateCanvasBlock, createCanvasPageEditor, type CanvasStorage } from "../../apps/mobile/lib/canvas-editor";

const databaseName = "manifest_feat028_test";
const databaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
let auth: Awaited<ReturnType<typeof localAuth>>;
let pool: ReturnType<typeof createEditorPool>;
let handler: ReturnType<typeof createNeonEditorHandler>;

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
  for (const filename of ["001-editor.sql", "002-pages.sql", "003-document-list.sql"]) {
    await applyEditorMigration(pool, await readFile(new URL(`../../functions/neon/${filename}`, import.meta.url), "utf8"));
  }
  handler = createNeonEditorHandler(pool, auth.verify);
});
afterAll(async () => { await Promise.all([auth?.close(), pool?.end()]); });

const tiptap = (text: string) => JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
function content(): CanvasContent {
  return { blocks: [
    { id: "body", type: "text", x: 5, y: 7, width: 80, alignment: "center", headingLevel: 2, content: tiptap("Original body") },
    { id: "quote", type: "quote", x: 12, y: 25, width: 70, content: tiptap("Original quote"), attribution: "Original author" },
    { id: "emphasis", type: "highlight", x: 8, y: 50, width: 60, content: tiptap("Original emphasis"), color: "sage" },
    { id: "image", type: "image", x: 20, y: 72, width: 40, height: 18, alt: "A preserved image zone", wrapMode: "Around" },
  ] };
}
function change(base: CanvasContent, id: string, text: string): CanvasContent {
  return { blocks: base.blocks.map(block => block.id === id && block.type !== "image" ? { ...block, content: tiptap(text) } : block) };
}
function memory(): CanvasStorage & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return { values, async getItem(key) { return values.get(key) ?? null; }, async setItem(key, value) { values.set(key, value); }, async removeItem(key) { values.delete(key); } };
}
async function observed<T>(promise: Promise<T>): Promise<{ value?: T; error?: unknown }> {
  try { return { value: await promise }; } catch (error) { return { error }; }
}
function observedSync<T>(run: () => T): { value?: T; error?: unknown } {
  try { return { value: run() }; } catch (error) { return { error }; }
}
async function ready(options: Parameters<typeof createCanvasPageEditor>[0]) {
  const result = await observed(createCanvasPageEditor(options));
  expect(result.error).toBeUndefined();
  expect(result.value).toBeDefined();
  return result.value!;
}
async function command<T>(token: string, body: object): Promise<T> {
  const response = await handler(new Request("http://localhost/editor", { method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(body) }));
  const payload = await response.json();
  if (response.status !== 200) throw new DbError(payload.message ?? "Editor command failed", payload.kind ?? "unknown");
  return payload.data as T;
}
async function fixture() {
  const actor = await auth.signIn();
  const created = await command<{ document: Document; page: Page }>(actor.token, { kind: "create", format: "portrait", typographyPreset: "novel" });
  const save = (blocks: CanvasBlock[], expectedUpdatedAt: string) => command<Page>(actor.token, {
    kind: "save", documentId: created.document.id, pageId: created.page.id, blocks, expectedUpdatedAt, timeZone: "UTC",
  });
  const page = await save(content().blocks, created.page.updatedAt);
  const open = () => command<{ document: Document; pages: Page[] }>(actor.token, { kind: "open", documentId: created.document.id });
  return { ...actor, documentId: created.document.id, page, save, open };
}

it("[REQ-128.a] edits only the selected text, quote or highlight block and rejects invalid block patches", () => {
  const original = content();
  const untouched = structuredClone(original);
  for (const id of ["body", "quote", "emphasis"]) {
    const result = observedSync(() => updateCanvasBlock(original, id, { text: "Changed body\nwith another line" }));
    expect(result.error).toBeUndefined();
    const updated = result.value!;
    const selected = updated.blocks.find(block => block.id === id)!;
    const before = original.blocks.find(block => block.id === id)!;
    expect(canvasBlockText(selected)).toBe("Changed body\nwith another line");
    expect({ ...selected, content: undefined }).toEqual({ ...before, content: undefined });
    expect(updated.blocks.filter(block => block.id !== id)).toEqual(original.blocks.filter(block => block.id !== id));
  }
  const attributed = updateCanvasBlock(original, "quote", { attribution: "New author" });
  expect(attributed.blocks[1]).toEqual({ ...original.blocks[1], attribution: "New author" });
  const coloured = updateCanvasBlock(original, "emphasis", { color: "ember" });
  expect(coloured.blocks[2]).toEqual({ ...original.blocks[2], color: "ember" });
  for (const [id, patch] of [["missing", { text: "No" }], ["image", { text: "No" }], ["body", { attribution: "No" }], ["quote", { color: "gold" }]] as const) {
    expect(observedSync(() => updateCanvasBlock(original, id, patch)).error).toBeDefined();
  }
  expect(original).toEqual(untouched);
});

it("[REQ-129.a] saves the complete canvas through Neon and reopens its new revision and word count", async () => {
  const f = await fixture();
  const storage = memory();
  const editor = await ready({ ...f, storage });
  let edited = change(f.page.content, "body", "Edited canvas body");
  edited = change(edited, "quote", "Words from a quote");
  edited = change(edited, "emphasis", "Important mobile words");
  edited.blocks = edited.blocks.map(block => block.type === "quote" ? { ...block, attribution: "Mobile author" } : block.type === "highlight" ? { ...block, color: "ember" } : block);
  await editor.edit(edited);
  expect(await editor.flush()).toBe(true);
  const reopened = await f.open();
  expect(reopened.pages[0].content).toEqual(edited);
  expect(reopened.pages[0].updatedAt).not.toBe(f.page.updatedAt);
  expect(editor.snapshot()).toMatchObject({ page: reopened.pages[0], content: edited, status: "saved" });
  expect(reopened.document.wordCount).toBe(10);
  expect(reopened.pages[0].content.blocks[3]).toEqual(f.page.content.blocks[3]);
  expect(storage.values.size).toBe(0);
});

it("[REQ-130.a] recovers failed canvas saves without crossing authors or pages or clearing another draft", async () => {
  const f = await fixture();
  const storage = memory();
  const edited = change(f.page.content, "body", "Recovered local canvas");
  const editor = await ready({ ...f, storage, save: async () => { throw new DbError("Connection unavailable", "network"); } });
  await editor.edit(edited);
  expect(await editor.flush()).toBe(false);
  expect(editor.snapshot()).toMatchObject({ content: edited, status: "error" });
  const recovered = await ready({ ...f, storage });
  expect(recovered.snapshot()).toMatchObject({ content: edited, page: f.page, status: "unsaved" });
  const otherAuthor = await ready({ ...f, uid: randomUUID(), storage });
  expect(otherAuthor.snapshot()).toMatchObject({ content: f.page.content, status: "saved" });
  const otherPage: Page = { ...f.page, id: randomUUID() };
  const second = await ready({ ...f, page: otherPage, storage });
  expect(second.snapshot()).toMatchObject({ content: otherPage.content, status: "saved" });
  const anotherDocument: Page = { ...f.page, documentId: randomUUID() };
  const separatedDocument = await ready({ ...f, page: anotherDocument, documentId: anotherDocument.documentId, storage });
  expect(separatedDocument.snapshot()).toMatchObject({ content: anotherDocument.content, status: "saved" });
  const secondContent = change(otherPage.content, "quote", "Another page draft");
  await second.edit(secondContent);
  expect(storage.values.size).toBe(2);
  expect(await recovered.flush()).toBe(true);
  expect(storage.values.size).toBe(1);
  expect((await ready({ ...f, page: otherPage, storage })).snapshot().content).toEqual(secondContent);
  expect((await f.open()).pages[0].content).toEqual(edited);
});

it("[EC-1] preserves local and server canvas changes on a revision conflict until explicit resolution", async () => {
  const f = await fixture();
  const storage = memory();
  let calls = 0;
  const save = async (blocks: CanvasBlock[], revision: string) => { calls++; return f.save(blocks, revision); };
  const editor = await ready({ ...f, storage, save });
  const local = change(f.page.content, "body", "My local version");
  await editor.edit(local);
  const serverContent = change(f.page.content, "quote", "A separately saved version");
  const serverPage = await f.save(serverContent.blocks, f.page.updatedAt);
  expect(await editor.flush()).toBe(false);
  expect(editor.snapshot()).toMatchObject({ content: local, status: "conflict" });
  expect((await f.open()).pages[0]).toEqual(serverPage);
  expect(await editor.flush()).toBe(false);
  expect(calls).toBe(1);
  const restored = await ready({ ...f, page: serverPage, storage, save });
  expect(restored.snapshot()).toMatchObject({ content: local, status: "conflict" });
  await restored.useServerPage(serverPage);
  expect(restored.snapshot()).toMatchObject({ page: serverPage, content: serverContent, status: "saved" });
  expect(storage.values.size).toBe(0);
  expect((await f.open()).pages[0]).toEqual(serverPage);
});

it("[EC-2] retains a later canvas edit through an earlier acknowledgement and serializes flushes", async () => {
  const f = await fixture();
  const storage = memory();
  let release!: () => void;
  let started!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const entered = new Promise<void>(resolve => { started = resolve; });
  const revisions: string[] = [];
  const save = async (blocks: CanvasBlock[], revision: string) => {
    revisions.push(revision);
    if (revisions.length === 1) { started(); await gate; }
    return f.save(blocks, revision);
  };
  const editor = await ready({ ...f, storage, save });
  const earlier = change(f.page.content, "body", "Earlier draft");
  const later = change(earlier, "quote", "Later draft while saving");
  await editor.edit(earlier);
  const first = editor.flush();
  await entered;
  const overlapping = editor.flush();
  await editor.edit(later);
  expect(revisions).toEqual([f.page.updatedAt]);
  release();
  await Promise.all([first, overlapping]);
  const acknowledged = (await f.open()).pages[0];
  expect(acknowledged.content).toEqual(earlier);
  expect(editor.snapshot()).toMatchObject({ content: later, page: acknowledged, status: "unsaved" });
  expect(storage.values.size).toBe(1);
  expect(await editor.flush()).toBe(true);
  expect(revisions).toEqual([f.page.updatedAt, acknowledged.updatedAt]);
  const finalPage = (await f.open()).pages[0];
  expect(finalPage.content).toEqual(later);
  expect(editor.snapshot()).toMatchObject({ page: finalPage, content: later, status: "saved" });
  expect(storage.values.size).toBe(0);
});
