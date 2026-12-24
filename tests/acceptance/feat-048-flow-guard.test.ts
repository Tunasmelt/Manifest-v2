import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Document, Page } from "@manifest/types";
import { localAuth } from "../support/local-auth";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

// FEAT-048 REQ-166, REQ-167: mobile flow content guard. Server checks run on a dedicated loopback
// Postgres database through the real Neon editor; pure checks load modules through a tolerant
// dynamic import so a missing export fails an assertion instead of the whole file.

const databaseName = "manifest_feat048_test";
const databaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
type Json = Record<string, any>;

let auth: Awaited<ReturnType<typeof localAuth>>;
let pool: ReturnType<typeof createEditorPool>;
let editor: (request: Request) => Promise<Response>;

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
  for (const filename of ["001-editor.sql", "002-pages.sql", "003-document-list.sql", "004-images.sql", "011-photo-tray.sql"]) {
    await applyEditorMigration(pool, await readFile(new URL(`../../functions/neon/${filename}`, import.meta.url), "utf8"));
  }
  editor = createNeonEditorHandler(pool, auth.verify) as unknown as typeof editor;
});
afterAll(async () => { await Promise.all([auth?.close(), pool?.end()]); });

async function load(relativePath: string): Promise<Record<string, unknown>> {
  try {
    return await import(/* @vite-ignore */ new URL(relativePath, import.meta.url).href) as Record<string, unknown>;
  } catch {
    return {};
  }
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

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const flowDoc = (...content: Json[]) => ({ type: "doc", content });
const textBlocks = (text: string) => [{ id: "mobile-text", type: "text", x: 5, y: 5, width: 90, alignment: "left",
  content: JSON.stringify({ type: "doc", content: [paragraph(text)] }) }];

async function fixture() {
  const owner = await auth.signIn();
  const created = await ok<{ document: Document; page: Page }>(owner.token, { kind: "create", format: "portrait", typographyPreset: "novel" });
  const documentId = created.document.id;
  const save = (page: Page, content: { flow?: Json; blocks?: Json[] }) => call(owner.token, {
    kind: "save", documentId, pageId: page.id, ...content, expectedUpdatedAt: page.updatedAt, timeZone: "UTC",
  });
  const open = async () => (await ok<{ document: Document; pages: Page[] }>(owner.token, { kind: "open", documentId })).pages[0]!;
  return { owner, page: created.page, save, open };
}

it("[REQ-166.a] a blocks-only save to a page holding flow content is rejected and leaves the page unchanged", async () => {
  const f = await fixture();
  const flow = flowDoc(paragraph("Written in the web editor."));
  const saved = await f.save(f.page, { flow });
  expect(saved.status, JSON.stringify(saved.payload)).toBe(200);
  const flowPage = await f.open();

  for (const blocks of [textBlocks("Typed on mobile."), []]) {
    const refused = await f.save(flowPage, { blocks });
    expect(refused.status, JSON.stringify(refused.payload)).toBe(409);
    expect(JSON.stringify(refused.payload)).toMatch(/web editor/i);
    const after = await f.open();
    expect((after.content as Json).flow).toEqual(flow);
    expect(after.updatedAt).toBe(flowPage.updatedAt);
  }

  // A flow save to the flow page still succeeds.
  const next = flowDoc(paragraph("Edited again on the web."));
  const flowAgain = await f.save(flowPage, { flow: next });
  expect(flowAgain.status, JSON.stringify(flowAgain.payload)).toBe(200);
  expect(((await f.open()).content as Json).flow).toEqual(next);

  // A blocks save to a page that never held flow content still succeeds.
  const other = await fixture();
  const blocksSaved = await other.save(other.page, { blocks: textBlocks("A block page.") });
  expect(blocksSaved.status, JSON.stringify(blocksSaved.payload)).toBe(200);
  const blockPage = await other.open();
  expect((blockPage.content as Json).flow).toBeUndefined();
  expect(blockPage.content.blocks).toHaveLength(1);
});

it("[EC-2] a stale blocks-only save to a flow page reports the revision conflict and changes nothing", async () => {
  const f = await fixture();
  const flow = flowDoc(paragraph("Current flow content."));
  expect((await f.save(f.page, { flow })).status).toBe(200);
  const stale = await f.save(f.page, { blocks: textBlocks("Stale mobile edit.") });
  expect(stale.status).toBe(409);
  expect(JSON.stringify(stale.payload)).toMatch(/changed since it was loaded/i);
  expect(((await f.open()).content as Json).flow).toEqual(flow);

  // Retrying on the current revision, as conflict recovery does, is still refused.
  const retried = await f.save(await f.open(), { blocks: textBlocks("Stale mobile edit.") });
  expect(retried.status, JSON.stringify(retried.payload)).toBe(409);
  expect(((await f.open()).content as Json).flow).toEqual(flow);
});

type Paragraphs = (doc: { content: readonly unknown[] }) => string[];
type ReadOnly = (content: unknown) => { paragraphs: string[] } | null;

async function guards() {
  const core = await load("../../packages/core/src/flow.ts");
  const mobile = await load("../../apps/mobile/lib/flow-page.ts");
  expect(typeof core.flowParagraphs, "flowParagraphs is exported from packages/core/src/flow.ts").toBe("function");
  expect(typeof mobile.readOnlyFlowPage, "readOnlyFlowPage is exported from apps/mobile/lib/flow-page.ts").toBe("function");
  return { flowParagraphs: core.flowParagraphs as Paragraphs, readOnlyFlowPage: mobile.readOnlyFlowPage as ReadOnly };
}

const floatImage = { type: "floatImage", attrs: { storagePath: "document-images/u/d/tray/p.png", width: 40, align: "left", alt: "" } };
const mixedFlow = flowDoc(
  { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Chapter one" }] },
  floatImage,
  { type: "paragraph", content: [{ type: "text", text: "Bold" , marks: [{ type: "bold" }] }, { type: "text", text: "face and plain." }] },
  { type: "paragraph" },
  { type: "blockquote", content: [paragraph("A quoted line.")] },
  { type: "highlightParagraph", attrs: { color: "gold" }, content: [{ type: "text", text: "Highlighted note." }] },
);

it("[REQ-167.a] flowParagraphs gives flow content's paragraphs in order and readOnlyFlowPage marks only flow pages", async () => {
  const { flowParagraphs, readOnlyFlowPage } = await guards();
  expect(flowParagraphs(mixedFlow)).toEqual(["Chapter one", "Boldface and plain.", "A quoted line.", "Highlighted note."]);

  expect(readOnlyFlowPage({ blocks: [], flow: mixedFlow })).toEqual({
    paragraphs: ["Chapter one", "Boldface and plain.", "A quoted line.", "Highlighted note."],
  });
  expect(readOnlyFlowPage({ blocks: textBlocks("Block page") })).toBeNull();
  expect(readOnlyFlowPage(null)).toBeNull();
  expect(readOnlyFlowPage("not content")).toBeNull();
  expect(readOnlyFlowPage({ blocks: [], flow: { type: "doc" } })).toBeNull();
});

it("[EC-1] flow content with no text still counts as a read-only flow page with no paragraphs", async () => {
  const { flowParagraphs, readOnlyFlowPage } = await guards();
  expect(flowParagraphs(flowDoc(floatImage, { type: "paragraph" }))).toEqual([]);
  expect(readOnlyFlowPage({ blocks: [], flow: flowDoc(floatImage) })).toEqual({ paragraphs: [] });
  expect(readOnlyFlowPage({ blocks: [], flow: flowDoc() })).toEqual({ paragraphs: [] });
});
