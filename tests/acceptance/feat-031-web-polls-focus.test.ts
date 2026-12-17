import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import type { AddressInfo } from "node:net";
import { Client } from "pg";
import { Window } from "happy-dom";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import type { CanvasContent, Document, Page } from "@manifest/types";
import { localAuth } from "../support/local-auth";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

// Actual React DOM and Neon handlers; only browser-to-server transport is adapted.
const rootPath = process.cwd();
const rootRequire = createRequire(resolve("package.json"));
const webRequire = createRequire(resolve("apps/web/package.json"));
const functionsRequire = createRequire(resolve("functions/package.json"));
const nativeFetch = globalThis.fetch;
const NativeRequest = globalThis.Request;
const databaseName = "manifest_feat031_test";
const databaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
let auth: Awaited<ReturnType<typeof localAuth>>;
let pool: ReturnType<typeof createEditorPool>;
let handler: ReturnType<typeof createNeonEditorHandler>;
let server: Server;
let base: string;
let dom: Window;
let bundleDirectory: string;
let ui: any;
let react: any;
let renderer: any;
let mounted: any;
let container: HTMLElement;
let actor: { uid: string; token: string };
let failPoll = false;
let failSave = false;
const globals = new Map<string, PropertyDescriptor | undefined>();
const requests: Record<string, unknown>[] = [];

beforeAll(async () => {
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
  await pool.query("drop schema if exists manifest cascade");
  for (const file of ["migrations/0001-profiles.sql", "migrations/0002-avatars.sql", "001-editor.sql", "002-pages.sql", "003-document-list.sql", "004-images.sql", "005-publish.sql", "006-collaborators.sql", "009-interactions.sql"]) {
    await applyEditorMigration(pool, await readFile(new URL(`../../functions/neon/${file}`, import.meta.url), "utf8"));
  }
  handler = createNeonEditorHandler(pool, auth.verify);
  server = createServer(async (incoming, outgoing) => {
    try {
      let body = "";
      for await (const part of incoming) body += part.toString();
      const input = body ? JSON.parse(body) : {};
      if (incoming.url === "/api/polls" && incoming.method === "POST") {
        requests.push(input);
        if (failPoll) {
          outgoing.writeHead(503, { "content-type": "application/json" }).end(JSON.stringify({ error: "Poll service unavailable. Try again." }));
          return;
        }
        const response = await responseFor({ kind: "createPoll", ...input }, "/editor/interact");
        const answer = await response.json();
        outgoing.writeHead(response.ok ? 201 : response.status, { "content-type": "application/json" })
          .end(JSON.stringify(response.ok ? { pollId: answer.data.id } : { error: answer.error ?? answer.message, kind: answer.kind }));
        return;
      }
      outgoing.writeHead(404).end();
    } catch (error) {
      outgoing.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ error: String(error) }));
    }
  });
  await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  dom = new Window({ url: base });
  for (const key of ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Text", "Event", "MouseEvent", "KeyboardEvent", "CustomEvent", "MutationObserver", "ResizeObserver", "DOMParser", "DOMRect", "Range", "HTMLInputElement", "HTMLSelectElement", "HTMLTextAreaElement", "DocumentFragment", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame"]) {
    globals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    let value = key === "window" ? dom : key === "document" ? dom.document : (dom as any)[key];
    if (["getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame"].includes(key)) value = value.bind(dom);
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  for (const [key, value] of Object.entries({ IS_REACT_ACT_ENVIRONMENT: true, fetch: (url: any, init: any) => nativeFetch(typeof url === "string" && url.startsWith("/") ? base + url : url, init), __feat031Action: action })) {
    globals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  react = webRequire("react");
  renderer = webRequire("react-dom/client");
  bundleDirectory = mkdtempSync(join(tmpdir(), "manifest-feat031-dom-"));
  const actionNames = ["updateDocumentTitle", "updateTypographyPreset", "savePageContent", "appendDocumentPage", "deletePage", "reorderPagePositions", "deleteDocument", "deletePreviewDocument", "createDocument", "invite", "revoke", "schedulePublish", "cancelScheduledPublish", "updateContentState", "uploadImage"];
  const esbuild = functionsRequire("esbuild");
  await esbuild.build({
    stdin: { contents: 'export { EditorShell } from "./apps/web/components/editor/EditorShell"; export { useEditorStore } from "@manifest/db/stores/editor";', resolveDir: rootPath, loader: "tsx" },
    outfile: join(bundleDirectory, "editor.cjs"), bundle: true, platform: "node", format: "cjs", jsx: "automatic", tsconfig: resolve("apps/web/tsconfig.json"), logLevel: "silent",
    plugins: [{ name: "loopback-server-transport", setup(build: any) {
      build.onResolve({ filter: /^react(?:\/.*)?$/ }, (args: any) => ({ path: webRequire.resolve(args.path), external: true }));
      build.onResolve({ filter: /^@\/lib\/actions\// }, (args: any) => ({ path: args.path, namespace: "loopback-action" }));
      build.onLoad({ filter: /.*/, namespace: "loopback-action" }, () => ({ contents: actionNames.map(name => `export const ${name} = (...args) => globalThis.__feat031Action(${JSON.stringify(name)}, args);`).join("\n"), loader: "js" }));
    } }],
  });
  ui = rootRequire(join(bundleDirectory, "editor.cjs"));
}, 120_000);

afterEach(async () => {
  if (mounted) await react.act(async () => mounted.unmount());
  mounted = undefined;
  container?.remove();
  ui?.useEditorStore.getState().reset();
  dom?.sessionStorage.clear();
  failPoll = false;
  failSave = false;
  requests.length = 0;
});

afterAll(async () => {
  if (dom) await dom.happyDOM.close();
  for (const [key, descriptor] of globals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
  if (server) { server.closeAllConnections(); await new Promise<void>(done => server.close(() => done())); }
  await Promise.all([auth?.close(), pool?.end()]);
  if (bundleDirectory) {
    expect(dirname(resolve(bundleDirectory))).toBe(resolve(tmpdir()));
    rmSync(bundleDirectory, { recursive: true, force: true });
  }
});

async function responseFor(body: object, path = "/editor"): Promise<Response> {
  return handler(new NativeRequest(base ? base + path : "http://127.0.0.1" + path, {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${actor.token}` }, body: JSON.stringify(body),
  }));
}

async function command<T = any>(body: object, path = "/editor"): Promise<T> {
  const response = await responseFor(body, path);
  const answer = await response.json();
  if (!response.ok) throw Error(`${response.status}: ${answer.error ?? answer.message}`);
  return answer.data;
}

async function action(name: string, args: any[]) {
  try {
    if (name === "savePageContent") {
      if (failSave) return { error: "Save service unavailable.", kind: "network" };
      const page = await command({ kind: "save", pageId: args[0], blocks: args[1].blocks, documentId: args[3], expectedUpdatedAt: args[5], timeZone: args[6] });
      return { ok: true, updatedAt: page.updatedAt };
    }
    if (name === "updateDocumentTitle") {
      const result = await command({ kind: "rename", documentId: args[0], title: args[1] });
      return { title: result.title };
    }
    if (name === "updateTypographyPreset") { await command({ kind: "typography", documentId: args[0], typographyPreset: args[1] }); return { ok: true }; }
    if (name === "appendDocumentPage") return { page: await command({ kind: "append", documentId: args[0] }) };
    if (name === "reorderPagePositions") return { ok: true, pageIds: (await command({ kind: "reorder", documentId: args[0], pageIds: args[1] })).pages.map((page: Page) => page.id) };
    if (name === "deletePage") return { ok: true, pages: (await command({ kind: "deletePage", pageId: args[0], documentId: args[1], expectedUpdatedAt: args[2] })).pages };
    throw Error(`Unexercised transport action: ${name}`);
  } catch (error) { return { error: String(error), kind: "unknown" }; }
}

async function fixture(owner = true) {
  actor = await auth.signIn();
  await pool.query("insert into manifest.profiles (id, username, display_name) values ($1, $2, $3)", [actor.uid, "u" + randomUUID().replaceAll("-", "").slice(0, 12), "Local Writer"]);
  const created = await command<{ document: Document; page: Page }>({ kind: "create", format: "portrait", typographyPreset: "journal" });
  const pageTwo = await command<Page>({ kind: "append", documentId: created.document.id });
  const pages = [created.page, pageTwo];
  container = document.createElement("div");
  document.body.append(container);
  mounted = renderer.createRoot(container);
  await react.act(async () => mounted.render(react.createElement(ui.EditorShell, {
    document: { id: created.document.id, title: created.document.title, format: "portrait", typography_preset: "journal" },
    viewerUid: "neon:" + actor.uid, initialPages: pages,
    publication: owner ? { contentState: "private", draftToken: null, scheduledPublishAt: null, publishedAt: null } : null,
  })));
  await click(button(/^Page 2$/));
  return { documentId: created.document.id, pages };
}

function nameOf(element: Element) { return element.getAttribute("aria-label") ?? element.textContent ?? ""; }
function findButton(pattern: RegExp) { return [...container.querySelectorAll("button")].find(node => pattern.test(nameOf(node).trim())); }
function button(pattern: RegExp) {
  const result = findButton(pattern);
  expect(result, `A button named ${pattern} is reachable in the editor`).toBeDefined();
  return result!;
}
async function click(element: HTMLElement) { await react.act(async () => { element.click(); await new Promise(done => setTimeout(done, 0)); }); }
function input(pattern: RegExp): HTMLInputElement {
  const element = [...container.querySelectorAll("input")].find(node => pattern.test(node.getAttribute("aria-label") || [...(node.labels ?? [])].map(label => label.textContent).join(" ") || node.getAttribute("placeholder") || ""));
  expect(element, `Input ${pattern} has a user-facing label`).toBeDefined();
  return element!;
}
function focusRegion() {
  return [...container.querySelectorAll('[role="dialog"], [role="region"]')].find(node => /focus/i.test(node.getAttribute("aria-label") ?? (node.getAttribute("aria-labelledby") ?? "").split(/\s+/).map(id => document.getElementById(id)?.textContent ?? "").join(" ")));
}
async function fill(element: HTMLInputElement, value: string) {
  await react.act(async () => {
    Object.getOwnPropertyDescriptor(dom.HTMLInputElement.prototype, "value")!.set!.call(element, value);
    element.dispatchEvent(new dom.Event("input", { bubbles: true }));
    element.dispatchEvent(new dom.Event("change", { bubbles: true }));
  });
}
async function waitUntil(assertion: () => void) {
  let last: unknown;
  for (let index = 0; index < 80; index++) {
    try { assertion(); return; } catch (error) { last = error; }
    await react.act(async () => { await new Promise(done => setTimeout(done, 20)); });
  }
  throw last;
}
async function openPoll() {
  await click(button(/add.*poll|create.*poll/i));
  return { question: input(/question|what should happen/i), first: input(/option 1/i), second: input(/option 2/i) };
}
function pollTarget(): HTMLSelectElement {
  const select = container.querySelector("select");
  expect(select, "Poll form offers a labelled page selector").not.toBeNull();
  return select!;
}
async function populatePoll() {
  const form = await openPoll();
  await fill(form.question, "Which path next?");
  await fill(form.first, "River");
  await fill(form.second, "Forest");
  return form;
}
const textContent = (text: string): CanvasContent => ({ blocks: [{ id: "pending-text", type: "text", x: 5, y: 5, width: 90, alignment: "left", content: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] }) }] });

it("[REQ-137.a] the owner creates a poll on the active page and other editors have no creation control", async () => {
  const f = await fixture();
  await populatePoll();
  const target = pollTarget();
  expect([f.pages[1].id, "1"]).toContain(target.value);
  await click(button(/^create poll$/i));
  await waitUntil(() => expect(container.textContent).toMatch(/poll created/i));
  const saved = await pool.query("select p.page_id, p.question, count(o.id)::int as options from manifest_editor.polls p join manifest_editor.poll_options o on o.poll_id = p.id where p.document_id = $1 group by p.id", [f.documentId]);
  expect(saved.rows).toEqual([{ page_id: f.pages[1].id, question: "Which path next?", options: 2 }]);
  expect(requests[0]).toMatchObject({ documentId: f.documentId, afterPageId: f.pages[1].id, afterPageIndex: 1, options: ["River", "Forest"] });
  actor = await auth.signIn();
  expect((await responseFor({ kind: "createPoll", documentId: f.documentId, afterPageIndex: 0, afterPageId: f.pages[0].id, question: "Not my document", options: ["One", "Two"] }, "/editor/interact")).status).toBe(403);
  await react.act(async () => mounted.unmount());
  mounted = undefined;
  container.remove();
  await fixture(false);
  expect(findButton(/add.*poll|create.*poll/i)).toBeUndefined();
});

it("[REQ-138.a] focus keeps the active page preset and unsaved canvas through Escape and button exit", async () => {
  const f = await fixture();
  const pending = textContent("A draft survives focus changes");
  await react.act(async () => { ui.useEditorStore.getState().updatePageContent(f.pages[1].id, pending); });
  expect(container.querySelectorAll('[contenteditable="true"]').length).toBe(1);
  const focus = button(/^focus(?: mode)?$/i);
  expect(ui.useEditorStore.getState().saveStatus).toBe("unsaved");
  await click(focus);
  expect(focusRegion()).toBeDefined();
  expect(container.querySelectorAll('[contenteditable="true"]').length).toBe(1);
  expect(container.textContent).toContain("A draft survives focus changes");
  expect(ui.useEditorStore.getState()).toMatchObject({ activePageIndex: 1, typographyPreset: "journal", documentId: f.documentId });
  await react.act(async () => { window.dispatchEvent(new dom.KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  expect(focusRegion()).toBeUndefined();
  expect(ui.useEditorStore.getState().pages[1].content).toEqual(pending);
  await click(button(/^focus(?: mode)?$/i));
  await click(button(/end session|exit focus/i));
  expect(ui.useEditorStore.getState()).toMatchObject({ activePageIndex: 1, typographyPreset: "journal" });
  expect(ui.useEditorStore.getState().pages[1].content).toEqual(pending);
});

it("[EC-1] failed poll requests keep the form and focus keeps failed page drafts visible for recovery", async () => {
  const f = await fixture();
  const form = await populatePoll();
  const target = pollTarget().value;
  failPoll = true;
  await click(button(/^create poll$/i));
  await waitUntil(() => expect(container.textContent).toMatch(/unavailable|could not|failed/i));
  expect(form.question.value).toBe("Which path next?");
  expect(form.first.value).toBe("River");
  expect(form.second.value).toBe("Forest");
  expect(pollTarget().value).toBe(target);
  expect(container.textContent).not.toMatch(/poll created/i);
  expect((await pool.query("select count(*)::int as count from manifest_editor.polls where document_id = $1", [f.documentId])).rows[0].count).toBe(0);
  failPoll = false;
  await click(button(/^create poll$/i));
  await waitUntil(() => expect(container.textContent).toMatch(/poll created/i));
  const pending = textContent("Keep this failed save draft");
  failSave = true;
  await react.act(async () => { ui.useEditorStore.getState().updatePageContent(f.pages[1].id, pending); });
  await react.act(async () => { await new Promise(done => setTimeout(done, 3200)); });
  await waitUntil(() => expect(["offline", "error"]).toContain(ui.useEditorStore.getState().saveStatus));
  await click(button(/^focus(?: mode)?$/i));
  const focus = focusRegion();
  expect(focus).toBeDefined();
  expect(focus!.textContent).toMatch(/offline|save failed/i);
  await click(button(/end session|exit focus/i));
  expect(ui.useEditorStore.getState().pages[1].content).toEqual(pending);
  expect(dom.sessionStorage.length).toBeGreaterThan(0);
});

it("[EC-2] poll target IDs survive reorder while stale index or deleted target writes cannot attach elsewhere", async () => {
  const f = await fixture();
  const rejected = await responseFor({ kind: "createPoll", documentId: f.documentId, afterPageIndex: 0, afterPageId: f.pages[1].id, question: "Wrong page must not win", options: ["One", "Two"] }, "/editor/interact");
  expect(rejected.status, "A stale page identity/index pair is a conflict").toBe(409);
  expect((await pool.query("select count(*)::int as count from manifest_editor.polls where document_id = $1", [f.documentId])).rows[0].count).toBe(0);
  await populatePoll();
  const target = pollTarget().value;
  await command({ kind: "reorder", documentId: f.documentId, pageIds: [f.pages[1].id, f.pages[0].id] });
  await react.act(async () => {
    const state = ui.useEditorStore.getState();
    state.setPages([state.pages[1], state.pages[0]].map((page: Page, position: number) => ({ ...page, position })));
  });
  expect(pollTarget().value).toBe(target);
  await click(button(/^create poll$/i));
  await waitUntil(() => expect(container.textContent).toMatch(/poll created/i));
  expect(requests[0]).toMatchObject({ afterPageId: f.pages[1].id, afterPageIndex: 0 });
  expect((await pool.query("select page_id from manifest_editor.polls where document_id = $1", [f.documentId])).rows).toEqual([{ page_id: f.pages[1].id }]);
  const deleted = await responseFor({ kind: "createPoll", documentId: f.documentId, afterPageIndex: 99, afterPageId: randomUUID(), question: "Deleted target", options: ["One", "Two"] }, "/editor/interact");
  expect(deleted.status).toBe(404);
  expect((await pool.query("select count(*)::int as count from manifest_editor.polls where document_id = $1", [f.documentId])).rows[0].count).toBe(1);
});
