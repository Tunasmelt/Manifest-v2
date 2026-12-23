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
import type { Document, Page } from "@manifest/types";
import { FlowDocSchema } from "../../packages/types/src/flow";
import { blocksToFlow, paginateFlow, type FlowMeasure } from "../../packages/core/src/flow";
import { localAuth } from "../support/local-auth";
import { applyEditorMigration, createEditorPool, createNeonEditorHandler } from "../../functions/neon/editor";

// FEAT-046: the web flowing page editor and the reader, as real React DOM in happy-dom, against the real
// Neon editor handlers on a dedicated loopback Postgres database and an in-memory object store.
// The real editor and reader pages (server components), server actions and route handlers run in-process;
// only transport is adapted: Next.js runtime modules are stubbed, the session is the local test account,
// and HTTP goes to a loopback server that calls the real handlers. Layout is emulated (fixed element boxes,
// hit testing on the event target) and page measurements reach FlowEditor and FlowPage through their
// agreed `measure` prop. Planned modules (packages/editor, FlowEditor, FlowPage, PhotoTray) are not
// imported directly by this file, so their absence shows as assertion failures in each test.

type Json = any;
interface Actor { uid: string; token: string; username: string }

const rootPath = process.cwd();
const rootRequire = createRequire(resolve("package.json"));
const webRequire = createRequire(resolve("apps/web/package.json"));
const functionsRequire = createRequire(resolve("functions/package.json"));
const nativeFetch = globalThis.fetch;
const NativeRequest = globalThis.Request;
const databaseName = "manifest_feat046_test";
const databaseUrl = `postgresql://manifest_test:manifest_test@127.0.0.1:55417/${databaseName}`;
const MIGRATIONS = ["migrations/0001-profiles.sql", "migrations/0002-avatars.sql", "001-editor.sql", "002-pages.sql",
  "003-document-list.sql", "004-images.sql", "005-publish.sql", "006-collaborators.sql", "007-reader.sql",
  "008-discovery.sql", "009-interactions.sql", "010-anthologies.sql", "011-photo-tray.sql"];

/** Measured heights: every node is short except text containing "zzz" and images whose alt contains "Tall". */
const SHORT = 10;
const HUGE = 10_000_000;
/** Emulated element box; any page height between ~200 and HUGE gives the same splits for these measurements. */
const BOX = { width: 500, height: 1000 };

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
let handler: (request: Request) => Promise<Response>;
let server: Server;
let base: string;
let dom: Window;
let document: any;
let bundleDirectory: string;
let ui: any;
let react: any;
let renderer: any;
let mounted: any;
let container: any;
let png: Buffer;
let jpeg: Buffer;
let pointTarget: any = null;
let confirms: string[] = [];
let confirmAnswer = false;
const globals = new Map<string, PropertyDescriptor | undefined>();
const previousEditorUrl = process.env.MANIFEST_NEON_EDITOR_URL;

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
  for (const file of MIGRATIONS) {
    await applyEditorMigration(pool, await readFile(new URL(`../../functions/neon/${file}`, import.meta.url), "utf8"));
  }
  png = await readFile(new URL("./fixtures/pixel.png", import.meta.url));
  jpeg = await readFile(new URL("./fixtures/pixel.jpg", import.meta.url));
  handler = createNeonEditorHandler(pool, auth.verify, { store: new MemoryObjectStore() as never });

  server = createServer(async (incoming, outgoing) => {
    try {
      const chunks: Buffer[] = [];
      for await (const part of incoming) chunks.push(part as Buffer);
      const headers = new Headers();
      for (const [key, value] of Object.entries(incoming.headers)) {
        if (typeof value === "string" && !["host", "connection", "content-length", "transfer-encoding"].includes(key)) headers.set(key, value);
      }
      const method = incoming.method ?? "GET";
      const init = { method, headers, ...(method === "GET" || method === "HEAD" ? {} : { body: Buffer.concat(chunks) }) };
      const url = base + (incoming.url ?? "/");
      let response: Response;
      if ((incoming.url ?? "").startsWith("/editor")) response = await handler(new NativeRequest(url, init));
      else if ((incoming.url ?? "").startsWith("/api/comments")) {
        const route = method === "GET" ? ui.commentsGET : method === "POST" ? ui.commentsPOST : ui.commentsDELETE;
        response = await route(new ui.NextRequest(url, init));
      } else response = new Response(null, { status: 404 });
      outgoing.writeHead(response.status, { "content-type": response.headers.get("content-type") ?? "application/octet-stream" });
      outgoing.end(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      outgoing.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ error: String(error) }));
    }
  });
  await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.MANIFEST_NEON_EDITOR_URL = base;

  dom = new Window({ url: base, width: 1280, height: 900 });
  document = dom.document;
  for (const key of ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Text", "Event", "MouseEvent",
    "KeyboardEvent", "InputEvent", "FocusEvent", "PointerEvent", "DragEvent", "ClipboardEvent", "UIEvent", "CustomEvent",
    "MutationObserver", "ResizeObserver", "IntersectionObserver", "DOMParser", "DOMRect", "Range", "Selection", "NodeFilter",
    "HTMLInputElement", "HTMLSelectElement", "HTMLTextAreaElement", "HTMLImageElement", "HTMLButtonElement", "HTMLAnchorElement",
    "HTMLDivElement", "HTMLParagraphElement", "CharacterData", "Comment", "DocumentFragment", "ShadowRoot", "XMLSerializer",
    "getComputedStyle", "getSelection", "matchMedia", "requestAnimationFrame", "cancelAnimationFrame", "sessionStorage", "localStorage",
    "location", "history"]) {
    let value = key === "window" ? dom : key === "document" ? dom.document : (dom as any)[key];
    if (value === undefined) continue;
    if (typeof value === "function" && ["getComputedStyle", "getSelection", "matchMedia", "requestAnimationFrame", "cancelAnimationFrame"].includes(key)) value = value.bind(dom);
    globals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  const testGlobals = {
    IS_REACT_ACT_ENVIRONMENT: true,
    fetch: (url: any, init: any) => nativeFetch(typeof url === "string" && url.startsWith("/") ? base + url : url, init),
    confirm: (message: string) => { confirms.push(String(message)); return confirmAnswer; },
    __feat046Account: null,
    __feat046Measure: standardMeasure,
  };
  for (const [key, value] of Object.entries(testGlobals)) {
    globals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  (dom as any).confirm = (globalThis as any).confirm;
  emulateLayout();

  react = webRequire("react");
  renderer = webRequire("react-dom/client");
  bundleDirectory = mkdtempSync(join(tmpdir(), "manifest-feat046-dom-"));
  const esbuild = functionsRequire("esbuild");
  await esbuild.build({
    stdin: {
      contents: [
        'export { default as EditorPage } from "./apps/web/app/(editor)/editor/[id]/page";',
        'export { default as ReaderPage } from "./apps/web/app/(reader)/read/[id]/page";',
        'export { GET as commentsGET, POST as commentsPOST, DELETE as commentsDELETE } from "./apps/web/app/api/comments/route";',
        'export { NextRequest } from "next/server";',
        'export { useEditorStore } from "@manifest/db/stores/editor";',
      ].join("\n"),
      resolveDir: rootPath, loader: "tsx",
    },
    outfile: join(bundleDirectory, "web.cjs"), bundle: true, platform: "node", format: "cjs", jsx: "automatic",
    tsconfig: resolve("apps/web/tsconfig.json"), logLevel: "silent",
    loader: { ".css": "empty", ".svg": "dataurl", ".png": "dataurl", ".jpg": "dataurl", ".woff2": "empty" },
    plugins: [{ name: "feat046-loopback-runtime", setup(build: any) {
      build.onResolve({ filter: /^react(?:-dom)?(?:\/.*)?$/ }, (args: any) => ({ path: webRequire.resolve(args.path), external: true }));
      build.onResolve({ filter: /^(?:next(?:\/.*)?|server-only)$/ }, (args: any) => ({ path: args.path, namespace: "next-stub" }));
      build.onLoad({ filter: /.*/, namespace: "next-stub" }, (args: any) => ({ contents: nextStub(args.path), loader: "js", resolveDir: rootPath }));
      // The session is the local test account set by each test (transport adaptation only).
      build.onLoad({ filter: /apps[\\/]web[\\/]lib[\\/]server[\\/]auth\.ts$/ }, () => ({ loader: "js", contents: `
        export const neonSessionCookieName = "__Secure-neon-auth.session_token";
        export function hasNeonSessionCookie() { return false; }
        export async function currentAccount() { const a = globalThis.__feat046Account; return a ? { uid: a.uid, token: a.token } : null; }
        export async function accountForRequest() { return currentAccount(); }
        export async function profileForAccount() { return null; }
        export async function updateProfile() { return { ok: false, status: 501, error: "Not used by FEAT-046." }; }` }));
      // Page measurements reach FlowEditor and FlowPage through their agreed `measure` prop.
      build.onResolve({ filter: /(?:^|[\\/])(?:FlowEditor|FlowPage)(?:\.tsx)?$/ }, (args: any) => {
        const name = /FlowEditor/.test(args.path) ? "FlowEditor" : "FlowPage";
        const file = resolve(name === "FlowEditor" ? "apps/web/components/editor/flow/FlowEditor.tsx" : "apps/web/components/reader/FlowPage.tsx");
        return args.namespace === "feat046-measure" ? { path: file } : { path: name, namespace: "feat046-measure" };
      });
      build.onLoad({ filter: /.*/, namespace: "feat046-measure" }, (args: any) => {
        const file = resolve(args.path === "FlowEditor" ? "apps/web/components/editor/flow/FlowEditor.tsx" : "apps/web/components/reader/FlowPage.tsx");
        return { loader: "jsx", resolveDir: rootPath, contents: `
          import * as real from ${JSON.stringify(file)};
          import { createElement } from "react";
          export * from ${JSON.stringify(file)};
          export function ${args.path}(props) {
            const measure = props.measure ?? globalThis.__feat046Measure;
            return createElement(real.${args.path} ?? real.default, { ...props, measure });
          }
          export default ${args.path};` };
      });
    } }],
  });
  ui = rootRequire(join(bundleDirectory, "web.cjs"));
}, 180_000);

afterEach(async () => {
  await unmount();
  ui?.useEditorStore.getState().reset();
  dom?.sessionStorage.clear();
  (globalThis as any).__feat046Account = null;
  (globalThis as any).__feat046Measure = standardMeasure;
  confirms = [];
  confirmAnswer = false;
  pointTarget = null;
});

afterAll(async () => {
  if (dom) await dom.happyDOM.close();
  for (const [key, descriptor] of globals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
  if (previousEditorUrl === undefined) delete process.env.MANIFEST_NEON_EDITOR_URL;
  else process.env.MANIFEST_NEON_EDITOR_URL = previousEditorUrl;
  if (server) { server.closeAllConnections(); await new Promise<void>(done => server.close(() => done())); }
  await Promise.all([auth?.close(), pool?.end()]);
  if (bundleDirectory) {
    expect(dirname(resolve(bundleDirectory))).toBe(resolve(tmpdir()));
    rmSync(bundleDirectory, { recursive: true, force: true });
  }
});

function nextStub(path: string): string {
  switch (path) {
    case "next/navigation": return `
      export function notFound() { throw Object.assign(new Error("NEXT_NOT_FOUND"), { digest: "NEXT_NOT_FOUND" }); }
      export function redirect(url) { throw Object.assign(new Error("NEXT_REDIRECT " + url), { digest: "NEXT_REDIRECT" }); }
      export function useRouter() { return { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} }; }
      export function usePathname() { return "/"; }
      export function useSearchParams() { return new URLSearchParams(); }
      export function useParams() { return {}; }`;
    case "next/headers": return `
      export async function headers() { return new Headers(); }
      export async function cookies() { return { get() { return undefined; }, getAll() { return []; }, has() { return false; } }; }`;
    case "next/server": return `
      export class NextRequest extends Request { get nextUrl() { return new URL(this.url); } }
      export const NextResponse = { json: (body, init) => Response.json(body, init), redirect: (url, status) => Response.redirect(url, status), next: () => new Response(null) };`;
    case "next/link": return `
      import { createElement } from "react";
      export default function Link({ href, children, prefetch, replace, scroll, ...rest }) {
        return createElement("a", { href: typeof href === "string" ? href : String(href?.pathname ?? ""), ...rest }, children);
      }`;
    case "next/image": return `
      import { createElement } from "react";
      export default function Image({ src, fill, priority, ...rest }) { return createElement("img", { src: typeof src === "string" ? src : src?.src, ...rest }); }`;
    case "next/dynamic": return `export default function dynamic() { return () => null; }`;
    default: return "export {};";
  }
}

// ── Layout emulation: fixed element boxes and hit testing on the pointed element ─────────────────
function emulateLayout() {
  const box = () => ({ x: 0, y: 0, left: 0, top: 0, right: BOX.width, bottom: BOX.height, width: BOX.width, height: BOX.height, toJSON() { return this; } });
  const proto = (dom as any).Element.prototype;
  proto.getBoundingClientRect = function () { return box(); };
  proto.getClientRects = function () { return [box()]; };
  proto.setPointerCapture ??= function () {};
  proto.releasePointerCapture ??= function () {};
  proto.hasPointerCapture ??= function () { return false; };
  proto.scrollIntoView ??= function () {};
  for (const [key, value] of [["clientWidth", BOX.width], ["offsetWidth", BOX.width], ["scrollWidth", BOX.width],
    ["clientHeight", BOX.height], ["offsetHeight", BOX.height], ["scrollHeight", BOX.height]] as const) {
    Object.defineProperty((dom as any).HTMLElement.prototype, key, { configurable: true, get: () => value });
  }
  const firstText = (element: any) => {
    if (!element) return null;
    const walker = document.createTreeWalker(element, 4);
    return walker.nextNode();
  };
  document.elementFromPoint = () => pointTarget;
  document.elementsFromPoint = () => pointTarget ? [pointTarget] : [];
  document.caretPositionFromPoint = () => {
    const node = firstText(pointTarget);
    return node ? { offsetNode: node, offset: 0, getClientRect: box } : null;
  };
  document.caretRangeFromPoint = () => {
    const node = firstText(pointTarget);
    if (!node) return null;
    const range = document.createRange();
    range.setStart(node, 0);
    range.collapse(true);
    return range;
  };
}

// ── Page measurements, supplied through `measure` ────────────────────────────────────────────────
function nodeElements(root: any): any[] {
  let element = root.matches?.(".ProseMirror") ? root : root.querySelector?.(".ProseMirror") ?? root;
  const isNode = (candidate: any) => /^(P|H1|H2|H3|BLOCKQUOTE|FIGURE|IMG)$/.test(candidate.tagName) || !!candidate.querySelector("img");
  while (element.children.length === 1 && !isNode(element.children[0])) element = element.children[0];
  return [...element.children].filter((child: any) => !/\bProseMirror-(gapcursor|trailingBreak|separator|widget)\b/.test(String(child.className ?? "")));
}

function standardMeasure(root: any): FlowMeasure[] {
  return nodeElements(root).map((element, index) => {
    const image = element.matches("img") ? element : element.querySelector("img");
    const text = element.textContent ?? "";
    const kind = image && !text.trim() ? "image" as const : "text" as const;
    const huge = kind === "text" ? text.includes("zzz") : String(image?.getAttribute("alt") ?? "").includes("Tall");
    return { index, kind, height: huge ? HUGE : SHORT };
  });
}

// ── Neon commands (real handler) ─────────────────────────────────────────────────────────────────
async function call(actor: Actor | null, body: object, path = "/editor") {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (actor) headers.authorization = `Bearer ${actor.token}`;
  const response = await handler(new NativeRequest(base + path, { method: "POST", headers, body: JSON.stringify(body) }));
  return { status: response.status, payload: await response.json() as Json };
}
async function command<T = any>(actor: Actor, body: object, path = "/editor"): Promise<T> {
  const { status, payload } = await call(actor, body, path);
  if (status !== 200) throw Error(`${status}: ${payload.error ?? payload.message}`);
  return payload.data as T;
}
async function newActor(): Promise<Actor> {
  const signed = await auth.signIn();
  const username = "u" + randomUUID().replaceAll("-", "").slice(0, 12);
  await pool.query("insert into manifest.profiles (id, username, display_name) values ($1, $2, $3)", [signed.uid, username, "Local Writer"]);
  return { ...signed, username };
}
async function createDocument(owner: Actor, pageCount = 1) {
  const created = await command<{ document: Document; page: Page }>(owner, { kind: "create", format: "portrait", typographyPreset: "journal" });
  const pages = [created.page];
  while (pages.length < pageCount) pages.push(await command<Page>(owner, { kind: "append", documentId: created.document.id }));
  return { documentId: created.document.id, pages };
}
async function pagesOf(actor: Actor, documentId: string): Promise<Page[]> {
  return (await command<{ pages: Page[] }>(actor, { kind: "open", documentId })).pages;
}
async function saveFlow(owner: Actor, documentId: string, page: Page, flow: Json): Promise<Page> {
  return command<Page>(owner, { kind: "save", documentId, pageId: page.id, flow, expectedUpdatedAt: page.updatedAt, timeZone: "UTC" });
}
async function saveBlocks(owner: Actor, documentId: string, page: Page, blocks: Json[]): Promise<Page> {
  return command<Page>(owner, { kind: "save", documentId, pageId: page.id, blocks, expectedUpdatedAt: page.updatedAt, timeZone: "UTC" });
}
async function upload(owner: Actor, query: Record<string, string>, bytes: Buffer, contentType: string) {
  const response = await handler(new NativeRequest(`${base}/editor/images?${new URLSearchParams(query)}`, {
    method: "POST", headers: { "content-type": contentType, authorization: `Bearer ${owner.token}` }, body: new Uint8Array(bytes) }));
  const payload = await response.json() as Json;
  if (response.status !== 200) throw Error(`${response.status}: ${payload.error}`);
  return (payload.data ?? payload).storagePath as string;
}
const uploadToTray = (owner: Actor, documentId: string, bytes = png, type = "image/png") => upload(owner, { documentId, target: "tray" }, bytes, type);
const trayPaths = async (owner: Actor, documentId: string) => {
  const data = await command(owner, { kind: "trayList", documentId });
  return (Array.isArray(data) ? data : data?.photos ?? []).map((photo: Json) => photo.storagePath as string);
};
async function publish(owner: Actor, documentId: string) {
  await command(owner, { kind: "publication", documentId, nextState: "draft" });
  await command(owner, { kind: "publication", documentId, nextState: "public" });
}

// ── Flow content ─────────────────────────────────────────────────────────────────────────────────
const text = (value: string, marks?: Json[]) => marks ? { type: "text", text: value, marks } : { type: "text", text: value };
const paragraph = (value: string, attrs?: Json) => ({ type: "paragraph", ...(attrs ? { attrs } : {}), content: [text(value)] });
const floatImage = (attrs: Json) => ({ type: "floatImage", attrs });
const flowDoc = (...content: Json[]) => ({ type: "doc", content });
const tiptap = (value: string) => JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: value }] }] });
const flowOf = (page: Page | undefined): Json => (page?.content as Json)?.flow;
const nodeText = (node: Json): string => node?.type === "text" ? node.text ?? "" : (node?.content ?? []).map(nodeText).join("");
const texts = (flow: Json): string[] => (flow?.content ?? []).map(nodeText);
const inlineRuns = (node: Json): Json[] => (node?.content ?? []).flatMap((child: Json) => child.type === "text" ? [child] : inlineRuns(child));
const topNode = (flow: Json, needle: string): Json => (flow?.content ?? []).find((node: Json) => nodeText(node).includes(needle));
const runWith = (flow: Json, needle: string): Json => (flow?.content ?? []).flatMap(inlineRuns).find((run: Json) => run.text.includes(needle));
const markTypes = (flow: Json, needle: string) => (runWith(flow, needle)?.marks ?? []).map((mark: Json) => mark.type).sort();
const linkOf = (flow: Json, needle: string) => (runWith(flow, needle)?.marks ?? []).find((mark: Json) => mark.type === "link")?.attrs?.href;
const floats = (flow: Json): Json[] => (flow?.content ?? []).filter((node: Json) => node.type === "floatImage");
const segment = (path: string) => path.split("/").pop()!;
function expectFlowDoc(flow: Json) {
  expect(flow, "page has flow content").toBeDefined();
  const parsed = FlowDocSchema.safeParse(flow);
  expect(parsed.success, `saved flow content passes FlowDocSchema: ${JSON.stringify(flow)}`).toBe(true);
}

// ── React DOM ────────────────────────────────────────────────────────────────────────────────────
const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));
async function settle(ms = 30) { await react.act(async () => { await sleep(ms); }); }
async function render(element: any) {
  container = document.createElement("div");
  document.body.append(container);
  mounted = renderer.createRoot(container);
  await react.act(async () => mounted.render(element));
  await settle(60);
}
async function unmount() {
  if (mounted) await react.act(async () => mounted.unmount());
  mounted = undefined;
  container?.remove();
  container = undefined;
  if (document) document.body.innerHTML = "";
}
async function openEditor(actor: Actor, documentId: string) {
  (globalThis as any).__feat046Account = actor;
  await render(await ui.EditorPage({ params: Promise.resolve({ id: documentId }) }));
}
async function reopenEditor(actor: Actor, documentId: string) {
  await unmount();
  ui.useEditorStore.getState().reset();
  await openEditor(actor, documentId);
}
async function openReader(documentId: string) {
  (globalThis as any).__feat046Account = null;
  await render(await ui.ReaderPage({ params: Promise.resolve({ id: documentId }), searchParams: Promise.resolve({}) }));
}
async function waitUntil(assertion: () => void | Promise<void>, timeout = 10_000) {
  const deadline = Date.now() + timeout;
  let last: unknown;
  for (;;) {
    try { await assertion(); return; } catch (error) { last = error; }
    if (Date.now() > deadline) throw last;
    await settle(60);
  }
}

const all = (selector: string, root: any = document.body): any[] => [...root.querySelectorAll(selector)];
const nameOf = (element: any) => String(element.getAttribute("aria-label") ?? element.getAttribute("title") ?? element.textContent ?? "").trim();
function shown(element: any): boolean {
  if (!element?.isConnected) return false;
  for (let node = element; node && node !== document.documentElement; node = node.parentElement) {
    if (node.hidden || node.getAttribute("aria-hidden") === "true" || node.getAttribute("data-state") === "hidden" ||
      node.style?.display === "none" || node.style?.visibility === "hidden") return false;
  }
  return true;
}
const editables = () => all('[contenteditable="true"]').filter(shown);
const bodyText = () => document.body.textContent ?? "";
const buttonsIn = (root: any) => all('button, [role="button"], [role="menuitem"], [role="menuitemradio"], [role="radio"], [role="option"]', root).filter(shown);
const findButton = (pattern: RegExp, root: any = document.body) => buttonsIn(root).find(element => pattern.test(nameOf(element)));
function button(pattern: RegExp, root: any = document.body) {
  const found = findButton(pattern, root);
  expect(found, `a control named ${pattern} is shown`).toBeDefined();
  return found;
}
const isActive = (element: any) => element.getAttribute("aria-pressed") === "true" || element.getAttribute("aria-checked") === "true" ||
  element.getAttribute("data-active") === "true" || element.getAttribute("data-state") === "on" || /\b(is-)?active\b/.test(String(element.className ?? ""));
const selectionToolbar = () => all('[role="toolbar"]').filter(shown).find(bar => buttonsIn(bar).some(b => /^bold$/i.test(nameOf(b))));
const imageToolbar = () => all('[role="toolbar"]').filter(shown).find(bar => {
  const names = buttonsIn(bar).map(nameOf);
  return names.some(name => /center|centre/i.test(name)) && !names.some(name => /^bold$/i.test(name));
});

async function press(element: any) {
  await react.act(async () => {
    pointTarget = element;
    const init = { bubbles: true, cancelable: true, button: 0, clientX: 10, clientY: 10 };
    element.dispatchEvent(new dom.MouseEvent("mousedown", init));
    element.dispatchEvent(new dom.MouseEvent("mouseup", init));
    element.click();
    await sleep(0);
  });
  await settle();
}
async function showPage(number: number) {
  const control = findButton(new RegExp(`^Page ${number}$`));
  if (control) await press(control);
}

// Text positions inside the shown editors (or other roots).
function textNodes(root: any): any[] {
  const walker = document.createTreeWalker(root, 4);
  const nodes: any[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node);
  return nodes;
}
function locate(needle: string, roots: any[] = editables()) {
  for (const root of roots) {
    const nodes = textNodes(root);
    const starts: number[] = [];
    let joined = "";
    for (const node of nodes) { starts.push(joined.length); joined += node.data; }
    const at = joined.indexOf(needle);
    if (at < 0) continue;
    const point = (position: number, preferEnd: boolean) => {
      for (let index = 0; index < nodes.length; index++) {
        const end = starts[index]! + nodes[index].data.length;
        if (position < end || (position === end && (preferEnd || index === nodes.length - 1))) return { node: nodes[index], offset: position - starts[index]! };
      }
      return { node: nodes[nodes.length - 1], offset: nodes[nodes.length - 1].data.length };
    };
    return { root, start: point(at, false), end: point(at + needle.length, true) };
  }
  return undefined;
}
async function setSelection(root: any, start: { node: any; offset: number }, end: { node: any; offset: number }) {
  await react.act(async () => {
    root.focus?.();
    const selection = document.getSelection();
    const range = document.createRange();
    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset);
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new dom.Event("selectionchange"));
    root.dispatchEvent(new dom.MouseEvent("mouseup", { bubbles: true }));
    root.dispatchEvent(new dom.KeyboardEvent("keyup", { bubbles: true, key: "Shift" }));
    await sleep(0);
  });
  await settle();
}
async function selectText(needle: string, roots?: any[]) {
  const found = locate(needle, roots);
  expect(found, `"${needle}" is shown in the editor`).toBeDefined();
  await setSelection(found!.root, found!.start, found!.end);
  return found!.root;
}
async function placeCaretAfter(needle: string) {
  const found = locate(needle);
  expect(found, `"${needle}" is shown in an editable flow page`).toBeDefined();
  await setSelection(found!.root, found!.end, found!.end);
}
function caret() {
  const selection = document.getSelection();
  const node = selection?.anchorNode;
  return { text: String(node?.textContent ?? ""), offset: selection?.anchorOffset ?? -1, editable: node?.parentElement?.closest?.('[contenteditable="true"]') };
}
function keyEvent(type: string, key: string, extra: Json = {}) {
  const event = new dom.KeyboardEvent(type, { key, code: key.length === 1 ? `Key${key.toUpperCase()}` : key, bubbles: true, cancelable: true, ...extra });
  if (key.length === 1) {
    for (const [property, value] of [["charCode", type === "keypress" ? key.charCodeAt(0) : 0], ["keyCode", key.toUpperCase().charCodeAt(0)], ["which", key.charCodeAt(0)]] as const) {
      if (!(event as any)[property]) Object.defineProperty(event, property, { configurable: true, value });
    }
  }
  return event;
}
function inputEvent(type: string, data: string) {
  const Kind = (dom as any).InputEvent ?? dom.Event;
  const event = new Kind(type, { bubbles: true, cancelable: type === "beforeinput", inputType: "insertText", data });
  if ((event as any).data !== data) Object.defineProperty(event, "data", { configurable: true, value: data });
  if ((event as any).inputType !== "insertText") Object.defineProperty(event, "inputType", { configurable: true, value: "insertText" });
  return event;
}
/** The browser's own text insertion at the caret, after unhandled key and input events. */
function insertAtCaret(value: string) {
  const selection = document.getSelection();
  if (!selection?.rangeCount) return;
  const range = selection.getRangeAt(0);
  if (!range.collapsed) range.deleteContents();
  let node = range.startContainer;
  let offset = range.startOffset;
  if (node.nodeType !== 3) {
    const child = node.childNodes[offset];
    if (child?.nodeType === 3) { node = child; offset = 0; } else {
      const created = document.createTextNode("");
      if (child?.nodeName === "BR") node.replaceChild(created, child); else node.insertBefore(created, child ?? null);
      node = created;
      offset = 0;
    }
  }
  node.insertData(offset, value);
  const after = document.createRange();
  after.setStart(node, offset + value.length);
  after.collapse(true);
  selection.removeAllRanges();
  selection.addRange(after);
  document.dispatchEvent(new dom.Event("selectionchange"));
}
async function typeText(value: string) {
  for (const character of value) {
    await react.act(async () => {
      const target = document.activeElement?.isContentEditable || document.activeElement?.getAttribute?.("contenteditable") === "true"
        ? document.activeElement : caret().editable ?? editables()[0];
      const down = keyEvent("keydown", character);
      target.dispatchEvent(down);
      if (!down.defaultPrevented) {
        const before = inputEvent("beforeinput", character);
        target.dispatchEvent(before);
        if (!before.defaultPrevented) {
          const keypress = keyEvent("keypress", character);
          target.dispatchEvent(keypress);
          if (!keypress.defaultPrevented) {
            insertAtCaret(character);
            target.dispatchEvent(inputEvent("input", character));
          }
        }
      }
      target.dispatchEvent(keyEvent("keyup", character));
      await sleep(0);
    });
    await settle(5);
  }
  await settle();
}
async function shortcut(letter: string) {
  const mac = /Mac|iP(hone|[oa]d)/.test(String(dom.navigator.platform));
  await react.act(async () => {
    const target = caret().editable ?? editables()[0];
    target.dispatchEvent(keyEvent("keydown", letter, mac ? { metaKey: true } : { ctrlKey: true }));
    await sleep(0);
  });
  await settle();
}
async function pressKey(key: string) {
  await react.act(async () => {
    const target = caret().editable ?? editables()[0];
    target.dispatchEvent(keyEvent("keydown", key));
    target.dispatchEvent(keyEvent("keyup", key));
    await sleep(0);
  });
  await settle();
}
async function fill(input: any, value: string) {
  await react.act(async () => {
    Object.getOwnPropertyDescriptor(dom.HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new dom.Event("input", { bubbles: true }));
    input.dispatchEvent(new dom.Event("change", { bubbles: true }));
  });
  await settle();
}
function dataTransfer() {
  const data = new Map<string, string>();
  return {
    dropEffect: "move", effectAllowed: "all", files: [] as any[], items: [] as any[],
    get types() { return [...data.keys()]; },
    setData(type: string, value: string) { data.set(type, String(value)); },
    getData(type: string) { return data.get(type) ?? ""; },
    clearData(type?: string) { if (type) data.delete(type); else data.clear(); },
    setDragImage() {},
  };
}
function dragEvent(type: string, transfer: Json) {
  const event = new dom.Event(type, { bubbles: true, cancelable: true });
  for (const [key, value] of Object.entries({ dataTransfer: transfer, clientX: 10, clientY: 10, pageX: 10, pageY: 10, screenX: 10, screenY: 10, button: 0 })) {
    Object.defineProperty(event, key, { configurable: true, value });
  }
  return event;
}
/** Drag `source` and drop it on `target` (the text element under the pointer). */
async function dragAndDrop(source: any, target: any) {
  const transfer = dataTransfer();
  await press(source);
  await react.act(async () => {
    pointTarget = source;
    source.dispatchEvent(dragEvent("dragstart", transfer));
    pointTarget = target;
    target.dispatchEvent(dragEvent("dragenter", transfer));
    target.dispatchEvent(dragEvent("dragover", transfer));
    target.dispatchEvent(dragEvent("drop", transfer));
    source.dispatchEvent(dragEvent("dragend", transfer));
    await sleep(0);
  });
  await settle(60);
}
/** Pointer drag of a handle by dx pixels. */
async function dragBy(handle: any, dx: number) {
  const fire = (type: string, x: number) => {
    const init = { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: x, clientY: 10, pointerId: 1 };
    const Pointer = (dom as any).PointerEvent ?? dom.MouseEvent;
    handle.dispatchEvent(new Pointer(`pointer${type}`, init));
    handle.dispatchEvent(new dom.MouseEvent(`mouse${type}`, init));
  };
  await react.act(async () => {
    pointTarget = handle;
    fire("down", 100);
    fire("move", 100 + dx / 2);
    fire("move", 100 + dx);
    fire("up", 100 + dx);
    await sleep(0);
  });
  await settle(60);
}
const elementWithText = (needle: string) => {
  const found = locate(needle);
  expect(found, `"${needle}" is shown`).toBeDefined();
  return found!.start.node.parentElement;
};

// Float image rendering.
const editorImage = (path: string) => editables().flatMap(root => all("img", root)).find(img => String(img.getAttribute("src") ?? "").includes(segment(path)));
function topLevelOf(element: any) {
  let node = element;
  while (node.parentElement && !node.parentElement.matches('.ProseMirror, [contenteditable="true"], [data-reader-page]') &&
    node.parentElement.children.length === 1) node = node.parentElement;
  while (node.parentElement && !node.parentElement.matches('.ProseMirror, [contenteditable="true"], [data-reader-page]')) {
    if (nodeElements(node.parentElement).includes(node)) break;
    node = node.parentElement;
  }
  return node;
}
function floatSide(img: any): string {
  for (let node = img; node && !node.matches('.ProseMirror, [contenteditable="true"], [data-reader-page]'); node = node.parentElement) {
    const style = dom.getComputedStyle(node);
    const side = String(node.style?.float || node.style?.cssFloat || style.float || (style as any).cssFloat || "").trim();
    if (side === "left" || side === "right") return side;
  }
  return "none";
}
function percentWidth(img: any): number | undefined {
  let found: number | undefined;
  for (let node = img; node && !node.matches('.ProseMirror, [contenteditable="true"], [data-reader-page]'); node = node.parentElement) {
    const width = String(node.style?.width || dom.getComputedStyle(node).width || "");
    if (/%$/.test(width.trim())) found = parseFloat(width);
  }
  return found;
}

// ═════════════════════════════════════════════════════════════════════════════════════════════════

it("[REQ-155.a] the selection toolbar applies and shows bold, italic, underline, headings, quote, highlight paragraph, alignment and link on flow content, shortcuts toggle marks, and the saved flow content reopens unchanged", async () => {
  const owner = await newActor();
  const { documentId, pages } = await createDocument(owner);
  await saveFlow(owner, documentId, pages[0]!, flowDoc(
    paragraph("Start here."), paragraph("Marks target words"),
    paragraph("Heading one text"), paragraph("Heading two text"), paragraph("Heading three text"), paragraph("Quote target text"),
    paragraph("Gold highlight text"), paragraph("Ember highlight text"), paragraph("Sage highlight text"), paragraph("Stone highlight text"),
    paragraph("Center aligned text"), paragraph("Right aligned text"), paragraph("Left aligned text", { textAlign: "right" }),
    paragraph("Link target text"), paragraph("Shortcut toggle check"),
  ));
  await openEditor(owner, documentId);

  // Typing places text at the caret.
  await placeCaretAfter("Start here.");
  await typeText(" Typed words");
  await waitUntil(() => expect(editables().some(root => root.textContent.includes("Start here. Typed words"))).toBe(true), 3000);

  // Selecting shows the toolbar; collapsing hides it.
  await selectText("Marks");
  await waitUntil(() => expect(selectionToolbar(), "selection toolbar (role=toolbar with Bold) is shown for a range").toBeDefined(), 3000);
  await placeCaretAfter("Marks target");
  await waitUntil(() => expect(selectionToolbar(), "a collapsed selection hides the selection toolbar").toBeUndefined(), 3000);

  async function apply(needle: string, pattern: RegExp, opener?: RegExp) {
    await selectText(needle);
    await waitUntil(() => expect(selectionToolbar()).toBeDefined(), 3000);
    let control = findButton(pattern, selectionToolbar());
    if (!control && opener) { await press(button(opener, selectionToolbar())); control = findButton(pattern); }
    expect(control, `selection toolbar control ${pattern}`).toBeDefined();
    await press(control);
    await selectText(needle);
    await waitUntil(() => expect(selectionToolbar()).toBeDefined(), 3000);
    if (opener && !findButton(pattern, selectionToolbar())) await press(button(opener, selectionToolbar()));
    expect(isActive(button(pattern)), `${pattern} shows as active when the selection carries it`).toBe(true);
  }
  await apply("Marks", /^bold$/i);
  await apply("Marks", /^italic$/i);
  await apply("Marks", /^underline$/i);
  await selectText("target words");
  await waitUntil(() => expect(selectionToolbar()).toBeDefined(), 3000);
  expect(isActive(button(/^bold$/i, selectionToolbar())), "bold is not active on unformatted text").toBe(false);
  await apply("Heading one", /^(heading 1|h1)$/i, /^heading$/i);
  await apply("Heading two", /^(heading 2|h2)$/i, /^heading$/i);
  await apply("Heading three", /^(heading 3|h3)$/i, /^heading$/i);
  await apply("Quote target", /^(quote|blockquote)$/i);
  for (const color of ["Gold", "Ember", "Sage", "Stone"]) await apply(`${color} highlight`, new RegExp(`${color}`, "i"), /^highlight/i);
  await apply("Center aligned", /^(align )?(center|centre)$/i);
  await apply("Right aligned", /^(align )?right$/i);
  await apply("Left aligned", /^(align )?left$/i);

  await selectText("Link target");
  await waitUntil(() => expect(selectionToolbar()).toBeDefined(), 3000);
  await press(button(/^(add |insert )?link$/i, selectionToolbar()));
  await submitLink("https://example.com/page");
  await selectText("Link target");
  await waitUntil(() => expect(selectionToolbar()).toBeDefined(), 3000);
  expect(isActive(button(/^(add |insert )?link$/i, selectionToolbar())), "link shows as active").toBe(true);

  // Keyboard shortcuts toggle the same marks.
  await selectText("Shortcut");
  await shortcut("b");
  await shortcut("i");
  await shortcut("u");
  await selectText("check");
  await shortcut("b");
  await shortcut("b");

  const saved = async () => {
    const flow = flowOf((await pagesOf(owner, documentId))[0]);
    expectFlowDoc(flow);
    expect(texts(flow)[0]).toBe("Start here. Typed words");
    expect(markTypes(flow, "Marks")).toEqual(["bold", "italic", "underline"]);
    expect(runWith(flow, "Marks")?.text).toBe("Marks");
    expect(markTypes(flow, "target words")).toEqual([]);
    for (const [level, needle] of [[1, "Heading one text"], [2, "Heading two text"], [3, "Heading three text"]] as const) {
      expect(topNode(flow, needle)).toMatchObject({ type: "heading", attrs: expect.objectContaining({ level }) });
    }
    expect(topNode(flow, "Quote target text")?.type).toBe("blockquote");
    for (const color of ["gold", "ember", "sage", "stone"]) {
      const capital = color[0]!.toUpperCase() + color.slice(1);
      expect(topNode(flow, `${capital} highlight text`)).toMatchObject({ type: "highlightParagraph", attrs: expect.objectContaining({ color }) });
    }
    expect(topNode(flow, "Center aligned text")?.attrs?.textAlign).toBe("center");
    expect(topNode(flow, "Right aligned text")?.attrs?.textAlign).toBe("right");
    expect(topNode(flow, "Left aligned text")?.attrs?.textAlign ?? "left").toBe("left");
    expect(linkOf(flow, "Link target")).toBe("https://example.com/page");
    expect(markTypes(flow, "Shortcut")).toEqual(["bold", "italic", "underline"]);
    expect(markTypes(flow, "check")).toEqual([]);
    return flow;
  };
  await waitUntil(saved, 15_000);

  // Reopening shows the same text and formatting.
  await reopenEditor(owner, documentId);
  await waitUntil(() => expect(editables().some(root => root.textContent.includes("Start here. Typed words"))).toBe(true), 3000);
  const within = (needle: string, selector: string) => !!elementWithText(needle).closest(selector);
  expect(within("Marks", "strong, b") && within("Marks", "em, i") && within("Marks", "u"), "Marks is bold, italic and underlined").toBe(true);
  expect(within("Heading one text", "h1") && within("Heading two text", "h2") && within("Heading three text", "h3")).toBe(true);
  expect(within("Quote target text", "blockquote")).toBe(true);
  for (const color of ["Gold", "Ember", "Sage", "Stone"]) {
    let tagged = false;
    for (let node = elementWithText(`${color} highlight text`); node && !node.matches('[contenteditable="true"]'); node = node.parentElement) {
      const tag = node.outerHTML.slice(0, node.outerHTML.indexOf(">"));
      if (tag.toLowerCase().includes(color.toLowerCase())) tagged = true;
    }
    expect(tagged, `${color} highlight paragraph is shown in ${color.toLowerCase()}`).toBe(true);
  }
  const alignOf = (needle: string) => {
    for (let node = elementWithText(needle); node && !node.matches('[contenteditable="true"]'); node = node.parentElement) {
      const value = node.style?.textAlign || dom.getComputedStyle(node).textAlign;
      if (value && value !== "start") return value;
    }
    return "left";
  };
  expect([alignOf("Center aligned text"), alignOf("Right aligned text"), alignOf("Left aligned text")]).toEqual(["center", "right", "left"]);
  expect(elementWithText("Link target").closest("a")?.getAttribute("href")).toBe("https://example.com/page");
}, 120_000);

async function submitLink(address: string) {
  const linkInput = () => all("input").filter(shown).find(input => input.getAttribute("aria-label") !== "Document title" &&
    /link|url|address|href/i.test([input.getAttribute("aria-label"), input.getAttribute("placeholder"), input.getAttribute("name"),
      ...[...(input.labels ?? [])].map((label: any) => label.textContent)].join(" ")));
  await waitUntil(() => expect(linkInput(), "the link control shows an address input").toBeDefined(), 3000);
  const input = linkInput();
  await fill(input, address);
  await react.act(async () => {
    input.dispatchEvent(keyEvent("keydown", "Enter"));
    input.form?.dispatchEvent(new dom.Event("submit", { bubbles: true, cancelable: true }));
    await sleep(0);
  });
  await settle();
  const apply = input.isConnected && !linkError() ? findButton(/^(apply|save|set link|add link|done|ok)$/i) : undefined;
  if (apply) await press(apply);
}
function linkError() {
  const alert = all('[role="alert"]').filter(shown).find(element => element.textContent.trim());
  if (alert) return alert.textContent as string;
  const match = /(only|use|allowed)[^.]*(http|mailto)|invalid (link|address|url)|unsafe|not allowed/i.exec(bodyText());
  return match?.[0];
}

it("[REQ-155.b] the link control accepts only http, https and mailto addresses, rejects others with a visible error and no saved link, and removing a link keeps its text", async () => {
  const owner = await newActor();
  const { documentId, pages } = await createDocument(owner);
  await saveFlow(owner, documentId, pages[0]!, flowDoc(
    paragraph("Unsafe target words."), paragraph("Other target words."), paragraph("Mail target words."),
    { type: "paragraph", content: [text("Existing link words", [{ type: "link", attrs: { href: "https://keep.example/" } }]), text(" stay.")] },
  ));
  await openEditor(owner, documentId);

  for (const [needle, address] of [["Unsafe target", "javascript:alert(1)"], ["Other target", "ftp://files.example/report"]]) {
    await selectText(needle!);
    await waitUntil(() => expect(selectionToolbar()).toBeDefined(), 3000);
    await press(button(/^(add |insert )?link$/i, selectionToolbar()));
    await submitLink(address!);
    await waitUntil(() => expect(linkError(), `${address} is rejected with a visible error`).toBeTruthy(), 3000);
    expect(all("a", editables()[0] ?? document.body).filter(a => !/^(https?:|mailto:)/.test(a.getAttribute("href") ?? "")), "no unsafe link is shown").toEqual([]);
  }

  await selectText("Mail target");
  await waitUntil(() => expect(selectionToolbar()).toBeDefined(), 3000);
  await press(button(/^(add |insert )?link$/i, selectionToolbar()));
  await submitLink("mailto:ada@example.com");
  await waitUntil(() => expect(elementWithText("Mail target").closest("a")?.getAttribute("href")).toBe("mailto:ada@example.com"), 3000);

  await selectText("Existing link words");
  await waitUntil(() => expect(selectionToolbar()).toBeDefined(), 3000);
  let remove = findButton(/^(remove link|unlink)$/i);
  if (!remove) { await press(button(/^(add |insert |edit )?link$/i, selectionToolbar())); remove = button(/^(remove link|unlink|remove)$/i); }
  await press(remove);
  await waitUntil(() => expect(elementWithText("Existing link words").closest("a")).toBeNull(), 3000);

  await waitUntil(async () => {
    const flow = flowOf((await pagesOf(owner, documentId))[0]);
    expectFlowDoc(flow);
    expect(JSON.stringify(flow)).not.toMatch(/javascript:|ftp:/);
    expect(linkOf(flow, "Unsafe target")).toBeUndefined();
    expect(linkOf(flow, "Other target")).toBeUndefined();
    expect(linkOf(flow, "Mail target")).toBe("mailto:ada@example.com");
    expect(texts(flow)).toContain("Existing link words stay.");
    expect(linkOf(flow, "Existing link words")).toBeUndefined();
  }, 15_000);
}, 90_000);

it("[REQ-156.a] the photo tray panel uploads and lists photos in order, limits five, inserts float images by drop and by click at the caret, marks placed photos and only removes unplaced ones", async () => {
  const owner = await newActor();
  const { documentId, pages } = await createDocument(owner);
  await saveFlow(owner, documentId, pages[0]!, flowDoc(paragraph("Tray first paragraph."), paragraph("Tray second paragraph."), paragraph("Tray third paragraph.")));
  await openEditor(owner, documentId);

  const labelOf = (element: any) => element.getAttribute("aria-label") ??
    String(element.getAttribute("aria-labelledby") ?? "").split(/\s+/).map((id: string) => document.getElementById(id)?.textContent ?? "").join(" ");
  const trayPanel = () => all("[aria-label], [aria-labelledby]").filter(shown)
    .find(element => !/^(BUTTON|INPUT|IMG)$/.test(element.tagName) && /photo tray/i.test(labelOf(element)));
  async function openTray() {
    if (!trayPanel()) { const toggle = findButton(/photo tray|^photos?$/i); if (toggle) await press(toggle); }
    const panel = trayPanel();
    expect(panel, "a photo tray panel labelled 'Photo tray' is shown").toBeDefined();
    return panel;
  }
  const uploadControl = (panel: any) => panel.querySelector('input[type="file"]');
  const shownPaths = (panel: any) => all("img", panel).map(img => String(img.getAttribute("src") ?? ""));
  const itemFor = (panel: any, path: string) => {
    const img = all("img", panel).find(image => String(image.getAttribute("src") ?? "").includes(segment(path)));
    return img ? img.closest('li, [role="listitem"]') ?? img.parentElement : undefined;
  };
  const itemLabel = (item: any) => [item.textContent, ...all("[aria-label], [title]", item).map(nameOf), item.getAttribute("aria-label") ?? ""].join(" ");
  const placed = (item: any) => /\bplaced\b/i.test(itemLabel(item)) && !/\b(not placed|unplaced)\b/i.test(itemLabel(item));
  async function uploadThroughPanel(panel: any, bytes: Buffer, type: string) {
    const input = uploadControl(panel);
    expect(input, "the photo tray has an upload control").toBeTruthy();
    const file = new File([bytes], type === "image/png" ? "photo.png" : "photo.jpg", { type });
    await react.act(async () => {
      Object.defineProperty(input, "files", { configurable: true, value: Object.assign([file], { item: () => file }) });
      input.dispatchEvent(new dom.Event("change", { bubbles: true }));
      await sleep(0);
    });
    await settle(60);
  }

  let panel = await openTray();
  const uploads: [Buffer, string][] = [[png, "image/png"], [jpeg, "image/jpeg"], [png, "image/png"]];
  for (const [index, [bytes, type]] of uploads.entries()) {
    await uploadThroughPanel(panel, bytes, type);
    await waitUntil(async () => expect(await trayPaths(owner, documentId)).toHaveLength(index + 1), 5000);
  }
  const [first, second, third] = await trayPaths(owner, documentId);
  await waitUntil(() => expect(shownPaths(trayPanel()).map(src => [first, second, third].findIndex(path => src.includes(segment(path!))))).toEqual([0, 1, 2]), 5000);
  panel = trayPanel();

  // Drop the first photo on the second paragraph.
  await dragAndDrop(all("img", itemFor(panel, first!))[0], elementWithText("Tray second paragraph."));
  await waitUntil(() => expect(editorImage(first!), "the dropped photo is shown as a float image").toBeDefined(), 3000);
  // Click the second photo with the caret after the first paragraph.
  await placeCaretAfter("Tray first paragraph.");
  const secondItem = itemFor(trayPanel(), second!);
  await press(secondItem.querySelector("button") ?? all("img", secondItem)[0]);
  await waitUntil(() => expect(editorImage(second!), "the clicked photo is inserted as a float image").toBeDefined(), 3000);

  await waitUntil(async () => {
    const flow = flowOf((await pagesOf(owner, documentId))[0]);
    expectFlowDoc(flow);
    expect(floats(flow).map(node => node.attrs.storagePath).sort()).toEqual([first, second].sort());
    const types = (flow.content as Json[]).map(node => node.type === "floatImage" ? node.attrs.storagePath : nodeText(node));
    expect(types.indexOf(second), "clicked photo sits at the caret, after the first paragraph").toBe(types.indexOf("Tray first paragraph.") + 1);
    const dropped = types.indexOf(first);
    const target = types.indexOf("Tray second paragraph.");
    expect([target - 1, target + 1], "dropped photo sits at the drop position beside the second paragraph").toContain(dropped);
  }, 15_000);

  // Placed marks; an unplaced photo is removed; a placed one is not.
  await waitUntil(() => {
    expect(placed(itemFor(trayPanel(), first!)), "dropped photo is marked Placed").toBe(true);
    expect(placed(itemFor(trayPanel(), second!)), "clicked photo is marked Placed").toBe(true);
    expect(placed(itemFor(trayPanel(), third!)), "unplaced photo has no Placed mark").toBe(false);
  }, 5000);
  await press(button(/remove|delete/i, itemFor(trayPanel(), third!)));
  await waitUntil(async () => expect(await trayPaths(owner, documentId)).toEqual([first, second]), 5000);
  await waitUntil(() => expect(itemFor(trayPanel(), third!)).toBeFalsy(), 3000);
  const placedRemove = findButton(/remove|delete/i, itemFor(trayPanel(), first!));
  if (placedRemove && !placedRemove.disabled && placedRemove.getAttribute("aria-disabled") !== "true") {
    await press(placedRemove);
    await settle(300);
  }
  expect(await trayPaths(owner, documentId), "a placed photo stays in the tray").toContain(first);
  expect(itemFor(trayPanel(), first!), "a placed photo stays in the panel").toBeTruthy();

  // Remove its float image from the page, then it can be removed from the panel.
  await press(editorImage(first!));
  const imageRemove = imageToolbar() ? findButton(/remove|delete/i, imageToolbar()) : undefined;
  if (imageRemove) await press(imageRemove); else { await pressKey("Backspace"); if (editorImage(first!)) await pressKey("Delete"); }
  await waitUntil(() => expect(editorImage(first!), "float image removed from the page").toBeUndefined(), 3000);
  await waitUntil(async () => expect(floats(flowOf((await pagesOf(owner, documentId))[0])).map(node => node.attrs.storagePath)).toEqual([second]), 15_000);
  await waitUntil(() => expect(placed(itemFor(trayPanel(), first!))).toBe(false), 5000);
  await press(button(/remove|delete/i, itemFor(trayPanel(), first!)));
  await waitUntil(async () => expect(await trayPaths(owner, documentId)).toEqual([second]), 5000);

  // Five photos at most: the panel's sixth attempt shows the API's limit error and adds nothing.
  await uploadThroughPanel(trayPanel(), png, "image/png");
  await uploadThroughPanel(trayPanel(), jpeg, "image/jpeg");
  await waitUntil(async () => expect(await trayPaths(owner, documentId)).toHaveLength(3), 5000);
  await waitUntil(() => expect(shownPaths(trayPanel())).toHaveLength(3), 5000);
  await uploadToTray(owner, documentId);
  await uploadToTray(owner, documentId, jpeg, "image/jpeg");
  const five = await trayPaths(owner, documentId);
  expect(five).toHaveLength(5);
  await uploadThroughPanel(trayPanel(), png, "image/png");
  await waitUntil(() => expect(bodyText()).toContain("The photo tray holds up to five photos."), 5000);
  expect(await trayPaths(owner, documentId), "no photo was added").toEqual(five);
  expect(shownPaths(trayPanel()).length).toBeLessThanOrEqual(5);

  await reopenEditor(owner, documentId);
  panel = await openTray();
  await waitUntil(() => expect(shownPaths(trayPanel()).map(src => five.findIndex(path => src.includes(segment(path))))).toEqual([0, 1, 2, 3, 4]), 5000);
  const control = uploadControl(trayPanel());
  const uploadButton = findButton(/upload|add photo/i, trayPanel());
  expect(Boolean(control?.disabled) || control === null, "the upload input is disabled at five photos").toBe(true);
  if (uploadButton) expect(uploadButton.disabled || uploadButton.getAttribute("aria-disabled") === "true", "the upload button is disabled at five photos").toBe(true);
}, 150_000);

it("[REQ-157.a] float images float left or right at a width percentage with text beside them, center on their own line, are aligned from the image toolbar, resized within 20–100 % and moved as one copy, and the changes survive reopening", async () => {
  const owner = await newActor();
  const { documentId, pages } = await createDocument(owner);
  const path = await uploadToTray(owner, documentId);
  await saveFlow(owner, documentId, pages[0]!, flowDoc(
    paragraph("Float lead paragraph."),
    floatImage({ storagePath: path, width: 40, align: "left", alt: "Harbour", blockId: "img-1" }),
    paragraph("Wrapping words beside the photo."),
    paragraph("Float closing paragraph."),
  ));
  await openEditor(owner, documentId);
  await waitUntil(() => expect(editorImage(path), "the float image is shown in the editor").toBeDefined(), 3000);

  const beside = () => {
    const node = topLevelOf(editorImage(path));
    const next = node.nextElementSibling;
    expect(next?.textContent).toContain("Wrapping words beside the photo.");
    expect(["both", "left", "right"]).not.toContain(dom.getComputedStyle(next).clear || next.style.clear);
  };
  expect(floatSide(editorImage(path))).toBe("left");
  expect(percentWidth(editorImage(path)), "width is a percentage of the page text width").toBe(40);
  beside();

  async function align(pattern: RegExp) {
    await press(editorImage(path));
    await waitUntil(() => expect(imageToolbar(), "the image toolbar is shown for a selected float image").toBeDefined(), 3000);
    await press(button(pattern, imageToolbar()));
  }
  await align(/right/i);
  await waitUntil(() => expect(floatSide(editorImage(path))).toBe("right"), 3000);
  beside();
  await align(/center|centre/i);
  await waitUntil(() => expect(floatSide(editorImage(path))).toBe("none"), 3000);
  expect(["inline", "inline-block"], "a centered image sits on its own line").not.toContain(dom.getComputedStyle(topLevelOf(editorImage(path))).display);
  await align(/right/i);
  await waitUntil(() => expect(floatSide(editorImage(path))).toBe("right"), 3000);

  // Corner handle resize, clamped to 20–100 %.
  await press(editorImage(path));
  const handle = () => all('[aria-label*="resize" i], [data-resize-handle], [data-handle], [class*="resize"], [class*="handle"]', topLevelOf(editorImage(path))).filter(shown)[0];
  expect(handle(), "a corner resize handle is shown on the selected float image").toBeDefined();
  await dragBy(handle(), 4000);
  await waitUntil(() => expect(percentWidth(editorImage(path))).toBe(100), 3000);
  await dragBy(handle(), -4000);
  await waitUntil(() => expect(percentWidth(editorImage(path))).toBe(20), 3000);

  // Drag to another text position: one copy, same photo, alt and blockId.
  await dragAndDrop(editorImage(path), elementWithText("Float closing paragraph."));
  const check = (flow: Json) => {
    expectFlowDoc(flow);
    expect(floats(flow)).toHaveLength(1);
    expect(floats(flow)[0].attrs).toMatchObject({ storagePath: path, alt: "Harbour", blockId: "img-1", align: "right", width: 20 });
    const order = (flow.content as Json[]).map(node => node.type === "floatImage" ? "image" : nodeText(node));
    const at = order.indexOf("image");
    expect(at, "moved after the wrapping paragraph").toBeGreaterThan(order.indexOf("Wrapping words beside the photo."));
    expect([at - 1, at + 1], "moved beside the closing paragraph").toContain(order.indexOf("Float closing paragraph."));
  };
  await waitUntil(async () => check(flowOf((await pagesOf(owner, documentId))[0])), 15_000);
  expect(editables().flatMap(root => all("img", root)).filter(img => String(img.getAttribute("src")).includes(segment(path)))).toHaveLength(1);

  await reopenEditor(owner, documentId);
  await waitUntil(() => expect(editorImage(path)).toBeDefined(), 3000);
  expect(floatSide(editorImage(path))).toBe("right");
  expect(percentWidth(editorImage(path))).toBe(20);
  const shownOrder = nodeElements(editables()[0]).map(node => node.querySelector("img") || node.matches("img") ? "image" : node.textContent);
  expect(shownOrder.indexOf("image")).toBeGreaterThan(shownOrder.findIndex(entry => String(entry).includes("Wrapping words")));
}, 120_000);

it("[REQ-158.a] typing past the page height moves the overflowing nodes to the start of the next page, appends a page when none follows, saves both pages without changing the content, and keeps the caret with its text", async () => {
  const owner = await newActor();
  const { documentId, pages } = await createDocument(owner, 2);
  await saveFlow(owner, documentId, pages[0]!, flowDoc(paragraph("Alpha opening line."), paragraph("Bravo middle line.")));
  await saveFlow(owner, documentId, pages[1]!, flowDoc(paragraph("Charlie next page.")));
  // The split the editor must apply, per paginateFlow: the grown node keeps page 1, the next node moves.
  expect(paginateFlow([{ index: 0, height: HUGE, kind: "text" }, { index: 1, height: SHORT, kind: "text" }], 1000))
    .toEqual([{ items: [{ index: 0 }] }, { items: [{ index: 1 }] }]);
  await openEditor(owner, documentId);

  await placeCaretAfter("Alpha opening line.");
  await typeText(" zzz");
  await waitUntil(async () => {
    const saved = await pagesOf(owner, documentId);
    expect(saved.map(page => texts(flowOf(page)))).toEqual([["Alpha opening line. zzz"], ["Bravo middle line.", "Charlie next page."]]);
    saved.forEach(page => expectFlowDoc(flowOf(page)));
  }, 15_000);
  const stay = caret();
  expect(stay.text, "caret stays in the text it was in").toBe("Alpha opening line. zzz");
  expect(stay.offset).toBe("Alpha opening line. zzz".length);

  // No next page: a new page is appended and the caret moves with its text.
  await showPage(2);
  await placeCaretAfter("Charlie next page.");
  await typeText(" zzz");
  await waitUntil(async () => {
    const saved = await pagesOf(owner, documentId);
    expect(saved.map(page => texts(flowOf(page)))).toEqual([["Alpha opening line. zzz"], ["Bravo middle line."], ["Charlie next page. zzz"]]);
    expect(saved.flatMap(page => flowOf(page).content), "concatenated flow content is unchanged by the move")
      .toEqual([paragraph("Alpha opening line. zzz"), paragraph("Bravo middle line."), paragraph("Charlie next page. zzz")]
        .map(node => expect.objectContaining({ type: node.type, content: node.content })));
  }, 15_000);
  const moved = caret();
  expect(moved.text, "caret moved to the next page with its text").toBe("Charlie next page. zzz");
  expect(moved.offset).toBe("Charlie next page. zzz".length);
  expect(moved.editable?.textContent ?? "", "caret is on the new page").not.toContain("Bravo middle line.");
}, 90_000);

it("[REQ-159.a] the signed-out public reader renders flow content with the editor's float images, text and shared markup, shows the same page splits for the same measurements, and cannot list the photo tray", async () => {
  const owner = await newActor();
  const { documentId, pages } = await createDocument(owner);
  const path = await uploadToTray(owner, documentId);
  const flow = flowDoc(
    { type: "heading", attrs: { level: 2 }, content: [text("Reader heading words")] },
    { type: "paragraph", content: [text("Reader bold", [{ type: "bold" }]), text(" opening words.")] },
    floatImage({ storagePath: path, width: 35, align: "right", alt: "Reader photo" }),
    paragraph("Reader wrap words."),
    { type: "highlightParagraph", attrs: { color: "sage" }, content: [text("Reader sage words.")] },
  );
  await saveFlow(owner, documentId, pages[0]!, flow);
  await publish(owner, documentId);

  const view = (roots: any[]) => ({
    text: roots.map(root => root.textContent).join(" ").replace(/\s+/g, " "),
    images: roots.flatMap(root => all("img", root)).filter(img => String(img.getAttribute("src") ?? "").includes(segment(path)))
      .map(img => ({ side: floatSide(img), width: percentWidth(img) })),
  });
  await openEditor(owner, documentId);
  await waitUntil(() => expect(editables().some(root => root.textContent.includes("Reader wrap words."))).toBe(true), 3000);
  const editorView = view(editables());
  const editorTags = nodeElements(editables()[0]).map(node => node.tagName);
  await unmount();

  await openReader(documentId);
  const readerPages = () => all("[data-reader-page]");
  await waitUntil(() => expect(readerPages()[0]?.textContent ?? "").toContain("Reader wrap words."), 3000);
  const readerView = view(readerPages().slice(0, 1));
  expect(readerView.images).toEqual([{ side: "right", width: 35 }]);
  expect(readerView.images).toEqual(editorView.images);
  for (const needle of ["Reader heading words", "Reader bold opening words.", "Reader wrap words.", "Reader sage words."]) {
    expect(readerView.text).toContain(needle);
    expect(editorView.text).toContain(needle);
  }

  // Shared extensions: the reader shows renderFlowHTML's markup, and the editor renders the same node markup.
  let editor: Record<string, unknown> = {};
  try { editor = await import(/* @vite-ignore */ new URL("../../packages/editor/src/index.ts", import.meta.url).href); } catch { editor = {}; }
  expect(typeof editor.renderFlowHTML, "renderFlowHTML is exported from packages/editor").toBe("function");
  const normalised = document.createElement("div");
  normalised.innerHTML = (editor.renderFlowHTML as (doc: Json) => string)(flow);
  expect(readerPages()[0].innerHTML, "the reader shows renderFlowHTML markup").toContain(normalised.innerHTML);
  expect(editorTags, "editor and reader markup have the same nodes").toEqual([...normalised.children].map((node: any) => node.tagName));

  // A signed-out reader sees placed photos but cannot list the tray.
  expect((await handler(new NativeRequest(`${base}/editor/images/${path}`))).status, "placed photo is readable signed out").toBe(200);
  expect((await call(null, { kind: "trayList", documentId })).status).toBe(401);
  expect(all('input[type="file"]')).toEqual([]);
  expect(all("[aria-label]").filter(element => /photo tray/i.test(element.getAttribute("aria-label")))).toEqual([]);
  await unmount();

  // Same measurements, same page splits: one stored page splits per paginateFlow.
  const split = await createDocument(owner);
  await saveFlow(owner, split.documentId, split.pages[0]!, flowDoc(paragraph("Reader first words."), paragraph("Reader spill zzz words."), paragraph("Reader tail words.")));
  await publish(owner, split.documentId);
  expect(paginateFlow([{ index: 0, height: SHORT, kind: "text" }, { index: 1, height: HUGE, kind: "text" }, { index: 2, height: SHORT, kind: "text" }], 1000)
    .map(page => page.items.map(item => item.index))).toEqual([[0], [1], [2]]);
  await openReader(split.documentId);
  await waitUntil(() => {
    const [firstPage, secondPage] = readerPages();
    expect(firstPage?.textContent ?? "").toContain("Reader first words.");
    expect(firstPage?.textContent ?? "").not.toContain("Reader spill zzz words.");
    expect(secondPage?.textContent ?? "").toContain("Reader spill zzz words.");
    expect(secondPage?.textContent ?? "").not.toContain("Reader tail words.");
  }, 3000);
}, 90_000);

const blockPage = (path: string) => [
  { id: "heading", type: "text", x: 10, y: 5, width: 80, alignment: "center", headingLevel: 2, content: tiptap("Block heading words") },
  { id: "body", type: "text", x: 10, y: 20, width: 80, alignment: "left", content: tiptap("Block body words") },
  { id: "photo", type: "image", x: 10, y: 40, width: 40, height: 20, storagePath: path, alt: "Block photo" },
  { id: "empty-zone", type: "image", x: 10, y: 70, width: 40, height: 20, alt: "Empty harbour zone" },
];
async function blockDocument(owner: Actor) {
  const { documentId, pages } = await createDocument(owner);
  const path = await upload(owner, { documentId, pageId: pages[0]!.id }, png, "image/png");
  await saveBlocks(owner, documentId, pages[0]!, blockPage(path));
  const page = (await pagesOf(owner, documentId))[0]!;
  return { documentId, page, blocks: page.content.blocks as Json[] };
}
const flowShown = () => editables().some(root => root.textContent.includes("Block heading words") && root.textContent.includes("Block body words"));
const undoControl = () => findButton(/^undo/i);

it("[REQ-160.a] a block page opens as blocksToFlow flow content with an Undo notice naming dropped image zones; it saves on the first save, Undo restores the blocks with a new revision, and Undo is gone after reopening", async () => {
  const owner = await newActor();
  const converted = await blockDocument(owner);
  const expected = blocksToFlow(converted.blocks as never);
  expect(expected.dropped).toEqual(["empty-zone"]);
  await openEditor(owner, converted.documentId);
  await waitUntil(() => expect(flowShown(), "the block page is shown as one flow page").toBe(true), 3000);
  const undo = undoControl();
  expect(undo, "the conversion notice offers Undo").toBeDefined();
  let notice = undo;
  for (let level = 0; level < 5 && notice && !/Empty harbour zone|empty-zone/.test(notice.textContent); level++) notice = notice.parentElement;
  expect(notice?.textContent ?? "", "the notice names the dropped image zone").toMatch(/Empty harbour zone|empty-zone/);

  let flowRevision = "";
  await waitUntil(async () => {
    const page = (await pagesOf(owner, converted.documentId))[0]!;
    expect(flowOf(page), "converted flow content is saved").toEqual(expected.doc);
    flowRevision = page.updatedAt;
  }, 15_000);

  await press(undoControl());
  expect(confirms, "Undo without edits does not ask").toEqual([]);
  await waitUntil(async () => {
    const page = (await pagesOf(owner, converted.documentId))[0]!;
    expect(page.content.blocks).toEqual(converted.blocks);
    expect(flowOf(page)).toBeUndefined();
    expect(page.updatedAt, "restored with a new revision").not.toBe(flowRevision);
  }, 15_000);
  await waitUntil(() => {
    expect(flowShown(), "the page is back in the block editor").toBe(false);
    expect(editables().some(root => root.textContent.includes("Block body words"))).toBe(true);
    expect(undoControl()).toBeUndefined();
  }, 3000);

  // Undo is not offered after reopening.
  await unmount();
  const reopened = await blockDocument(owner);
  await openEditor(owner, reopened.documentId);
  await waitUntil(() => expect(flowShown()).toBe(true), 3000);
  await waitUntil(async () => expect(flowOf((await pagesOf(owner, reopened.documentId))[0])).toEqual(blocksToFlow(reopened.blocks as never).doc), 15_000);
  await reopenEditor(owner, reopened.documentId);
  await waitUntil(() => expect(flowShown()).toBe(true), 3000);
  expect(undoControl(), "Undo is not offered after reopening").toBeUndefined();
}, 120_000);

it("[EC-1] comments anchored to a converted block still resolve in the reader because the converted node keeps the blockId", async () => {
  const owner = await newActor();
  const converted = await blockDocument(owner);
  await publish(owner, converted.documentId);
  const commenter = await newActor();
  await command(commenter, { kind: "addComment", documentId: converted.documentId, pageId: converted.page.id, blockId: "body", body: "Anchored remark" }, "/editor/interact");
  await openEditor(owner, converted.documentId);
  await waitUntil(async () => expect(flowOf((await pagesOf(owner, converted.documentId))[0])?.content?.some((node: Json) => node.attrs?.blockId === "body")).toBe(true), 15_000);
  await unmount();

  await openReader(converted.documentId);
  await waitUntil(() => expect(bodyText()).toContain("Block body words"), 3000);
  const words = locate("Block body words", all("[data-reader-page]"));
  expect(words).toBeDefined();
  let control: any;
  for (let node = words!.start.node.parentElement; node && !control && !node.matches("[data-reader-page]"); node = node.parentElement) {
    control = all("button", node).find(element => /comment/i.test(nameOf(element)));
  }
  expect(control, "the converted paragraph has a comment control").toBeDefined();
  await press(control);
  await waitUntil(() => expect(bodyText()).toContain("Anchored remark"), 5000);
}, 90_000);

it("[EC-2] page overflow before a block page inserts a new flow page between them and leaves the block page unconverted", async () => {
  const owner = await newActor();
  const { documentId, pages } = await createDocument(owner, 2);
  await saveFlow(owner, documentId, pages[0]!, flowDoc(paragraph("Alpha opening line."), paragraph("Bravo middle line.")));
  const blocks = [{ id: "blk", type: "text", x: 5, y: 5, width: 80, alignment: "left", content: tiptap("Block page words") }];
  await saveBlocks(owner, documentId, pages[1]!, blocks);
  const blockBefore = (await pagesOf(owner, documentId))[1]!;
  await openEditor(owner, documentId);
  await placeCaretAfter("Alpha opening line.");
  await typeText(" zzz");
  await waitUntil(async () => {
    const saved = await pagesOf(owner, documentId);
    expect(saved).toHaveLength(3);
    expect(saved[0]!.id).toBe(pages[0]!.id);
    expect(texts(flowOf(saved[0]))).toEqual(["Alpha opening line. zzz"]);
    expect(texts(flowOf(saved[1]))).toEqual(["Bravo middle line."]);
    expect(saved[2]!.id, "the block page follows the new page").toBe(pages[1]!.id);
    expect(saved[2]!.content.blocks).toEqual(blockBefore.content.blocks);
    expect(flowOf(saved[2]), "the block page is not converted").toBeUndefined();
  }, 15_000);
}, 60_000);

it("[EC-3] a save conflict during page overflow keeps both pages' unsent flow content and shows the conflict recovery without losing or duplicating content", async () => {
  const owner = await newActor();
  const { documentId, pages } = await createDocument(owner, 2);
  await saveFlow(owner, documentId, pages[0]!, flowDoc(paragraph("Alpha opening line."), paragraph("Bravo middle line.")));
  const second = await saveFlow(owner, documentId, pages[1]!, flowDoc(paragraph("Charlie next page.")));
  await openEditor(owner, documentId);
  // Another session changes page 2 behind the editor.
  const remote = flowDoc(paragraph("Charlie next page."), paragraph("Remote edit words."));
  await saveFlow(owner, documentId, second, remote);

  await placeCaretAfter("Alpha opening line.");
  await typeText(" zzz");
  await waitUntil(() => expect(all('[role="status"]').some(status => status.getAttribute("data-state") === "conflict"), "the save conflict recovery is shown").toBe(true), 15_000);
  const saved = await pagesOf(owner, documentId);
  expect(flowOf(saved[1]), "the other session's page is not overwritten").toEqual(remote);
  const kept = ui.useEditorStore.getState().pages.map((page: Json) => texts(page.content?.flow));
  expect(kept, "both pages keep their unsent flow content").toEqual([["Alpha opening line. zzz"], ["Bravo middle line.", "Charlie next page."]]);
  const drafts = Array.from({ length: dom.sessionStorage.length }, (_, index) => dom.sessionStorage.getItem(dom.sessionStorage.key(index)!) ?? "").join("\n");
  expect(drafts, "unsent moved content is kept for recovery").toContain("Bravo middle line.");
  expect(kept.flat().filter((entry: string) => entry === "Bravo middle line."), "moved content is not duplicated").toHaveLength(1);
}, 60_000);

it("[EC-4] a float image taller than a page stays alone on its own page and does not move again on later keystrokes", async () => {
  const owner = await newActor();
  const { documentId, pages } = await createDocument(owner);
  const path = await uploadToTray(owner, documentId);
  await saveFlow(owner, documentId, pages[0]!, flowDoc(paragraph("Intro words."), floatImage({ storagePath: path, width: 60, align: "center", alt: "Tall harbour" })));
  await openEditor(owner, documentId);
  await placeCaretAfter("Intro words.");
  await typeText(" a");
  let imagePage: Page | undefined;
  await waitUntil(async () => {
    const saved = await pagesOf(owner, documentId);
    expect(saved).toHaveLength(2);
    expect(texts(flowOf(saved[0]))).toEqual(["Intro words. a"]);
    expect(flowOf(saved[1]).content).toEqual([expect.objectContaining({ type: "floatImage", attrs: expect.objectContaining({ storagePath: path }) })]);
    imagePage = saved[1];
  }, 15_000);
  await typeText("bcde");
  await waitUntil(async () => expect(texts(flowOf((await pagesOf(owner, documentId))[0]))).toEqual(["Intro words. abcde"]), 15_000);
  await settle(3500);
  const after = await pagesOf(owner, documentId);
  expect(after, "no further pages are created").toHaveLength(2);
  expect(after[1]!.id).toBe(imagePage!.id);
  expect(after[1]!.updatedAt, "the image page is not saved again").toBe(imagePage!.updatedAt);
  expect(caret().text).toBe("Intro words. abcde");
}, 60_000);

it("[EC-5] pasting HTML keeps only FlowDocSchema marks and nodes and drops scripts, styles, unknown nodes and unsafe link addresses", async () => {
  const owner = await newActor();
  const { documentId, pages } = await createDocument(owner);
  await saveFlow(owner, documentId, pages[0]!, flowDoc(paragraph("Paste here.")));
  await openEditor(owner, documentId);
  await placeCaretAfter("Paste here.");
  const html = '<p>Pasted <strong>strong words</strong> and <a href="javascript:alert(1)">unsafe link</a> and <a href="https://safe.example/">safe link</a></p>' +
    '<script>globalThis.__feat046Pasted = true</script><style>.pasted{color:red}</style>' +
    '<table><tbody><tr><td>Cell words</td></tr></tbody></table><p><s>struck words</s> <span style="color:red" data-x="1">span words</span></p>';
  await react.act(async () => {
    const target = caret().editable ?? editables()[0];
    const event = new dom.Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: {
      types: ["text/html", "text/plain"], files: [], items: [],
      getData: (type: string) => type === "text/html" ? html : type === "text/plain" ? "Pasted strong words" : "",
    } });
    target.dispatchEvent(event);
    await sleep(0);
  });
  await settle(60);
  expect(all("a", editables()[0] ?? document.body).map(a => a.getAttribute("href"))).not.toContain("javascript:alert(1)");
  await waitUntil(async () => {
    const flow = flowOf((await pagesOf(owner, documentId))[0]);
    expectFlowDoc(flow);
    const json = JSON.stringify(flow);
    expect(json).toContain("strong words");
    expect(markTypes(flow, "strong words")).toEqual(["bold"]);
    expect(linkOf(flow, "safe link")).toBe("https://safe.example/");
    expect(linkOf(flow, "unsafe link")).toBeUndefined();
    expect(json).not.toMatch(/javascript:|__feat046Pasted|color:red|"strike"|"table"|data-x/);
  }, 15_000);
  expect((globalThis as any).__feat046Pasted, "pasted scripts do not run").toBeUndefined();
}, 60_000);

it("[EC-6] viewer and commenter collaborators see flow content read-only with no selection toolbar or photo tray controls", async () => {
  const owner = await newActor();
  const { documentId, pages } = await createDocument(owner);
  await saveFlow(owner, documentId, pages[0]!, flowDoc(paragraph("Shared flow words.")));
  // The owner sees the photo tray controls.
  await openEditor(owner, documentId);
  await waitUntil(() => expect(editables().some(root => root.textContent.includes("Shared flow words."))).toBe(true), 3000);
  if (!all('input[type="file"]').length) { const toggle = findButton(/photo tray|^photos?$/i); if (toggle) await press(toggle); }
  expect(all('input[type="file"]').length, "the owner has photo tray controls").toBeGreaterThan(0);
  await unmount();

  for (const role of ["viewer", "commenter"]) {
    const collaborator = await newActor();
    await command(owner, { kind: "invite", documentId, username: collaborator.username, role });
    ui.useEditorStore.getState().reset();
    await openEditor(collaborator, documentId);
    await waitUntil(() => expect(bodyText(), `${role} sees the flow content`).toContain("Shared flow words."), 3000);
    expect(editables().filter(root => root.textContent.includes("Shared flow words.")), `${role} sees it read-only`).toEqual([]);
    const words = locate("Shared flow words.", [document.body]);
    await setSelection(document.body, words!.start, words!.end);
    expect(selectionToolbar(), `${role} has no selection toolbar`).toBeUndefined();
    expect(all('input[type="file"]'), `${role} has no photo upload`).toEqual([]);
    expect(buttonsIn(document.body).filter(element => /photo|tray/i.test(nameOf(element))), `${role} has no photo tray controls`).toEqual([]);
    await unmount();
  }
}, 60_000);

it("[EC-7] Undo after the converted content was edited asks to confirm discarding those edits", async () => {
  const owner = await newActor();
  const converted = await blockDocument(owner);
  await openEditor(owner, converted.documentId);
  await waitUntil(() => expect(flowShown()).toBe(true), 3000);
  await placeCaretAfter("Block body words");
  await typeText(" edited");
  await waitUntil(() => expect(editables().some(root => root.textContent.includes("Block body words edited"))).toBe(true), 3000);

  const dialog = () => all('[role="alertdialog"], [role="dialog"]').filter(shown).find(element => /discard/i.test(element.textContent));
  const asked = () => confirms.some(message => /discard|edit/i.test(message)) || !!dialog();
  confirmAnswer = false;
  await press(undoControl() ?? button(/^undo/i));
  await waitUntil(() => expect(asked(), "Undo asks for confirmation that the edits will be discarded").toBe(true), 3000);
  if (dialog()) await press(button(/cancel|keep/i, dialog()));
  await settle(300);
  expect(editables().some(root => root.textContent.includes("Block body words edited")), "cancelling keeps the edits").toBe(true);
  expect(flowShown()).toBe(true);

  confirms = [];
  confirmAnswer = true;
  await press(undoControl() ?? button(/^undo/i));
  if (dialog()) await press(buttonsIn(dialog()).find(element => /discard|undo|confirm|continue/i.test(nameOf(element)) && !/cancel|keep/i.test(nameOf(element))));
  await waitUntil(async () => {
    const page = (await pagesOf(owner, converted.documentId))[0]!;
    expect(page.content.blocks, "confirming restores the original blocks").toEqual(converted.blocks);
    expect(flowOf(page)).toBeUndefined();
  }, 15_000);
  expect(bodyText()).not.toContain("Block body words edited");
}, 60_000);

// ── Issues found in the Chromium review ──────────────────────────────────────────────────────────

/**
 * The browser moves the caret natively (arrow keys, Home/End, a click); its `selectionchange` arrives later, so the
 * document selection changes here without that event reaching the page.
 */
async function moveCaretNatively(change: (selection: any) => void) {
  const hold = (event: any) => { event.stopImmediatePropagation(); };
  await react.act(async () => {
    dom.addEventListener("selectionchange", hold, true);
    document.addEventListener("selectionchange", hold, true);
    try { change(document.getSelection()); } finally {
      dom.removeEventListener("selectionchange", hold, true);
      document.removeEventListener("selectionchange", hold, true);
    }
    await sleep(0);
  });
}
const savedTexts = async (owner: Actor, documentId: string) => (await pagesOf(owner, documentId)).map(page => texts(flowOf(page)));

it("[ISS-101] text typed after the caret moves (Ctrl+A then ArrowRight, arrow keys, End) goes to the browser's current caret and nothing else in the flow content is replaced or deleted", async () => {
  const owner = await newActor();
  const { documentId, pages } = await createDocument(owner);
  await saveFlow(owner, documentId, pages[0]!, flowDoc(paragraph("First caret words."), paragraph("Second caret words.")));
  await openEditor(owner, documentId);
  await waitUntil(() => expect(editables().some(root => root.textContent.includes("Second caret words."))).toBe(true), 3000);

  // Ctrl+A, then ArrowRight collapses the selection to the end; typing appends there and replaces nothing.
  await placeCaretAfter("First caret");
  await shortcut("a");
  await pressKey("ArrowRight");
  const end = locate("Second caret words.")!;
  await moveCaretNatively(selection => selection.collapse(end.end.node, end.end.offset));
  await typeText("l");
  await waitUntil(async () => expect(await savedTexts(owner, documentId), "typed at the collapsed caret; nothing replaced")
    .toEqual([["First caret words.", "Second caret words.l"]]), 15_000);

  // The caret is placed in the first paragraph, then moved by ArrowDown and End: typing goes to the new caret.
  await placeCaretAfter("First caret words.");
  await pressKey("ArrowDown");
  await pressKey("End");
  const moved = locate("Second caret words.l")!;
  await moveCaretNatively(selection => selection.collapse(moved.end.node, moved.end.offset));
  await typeText(" typed");
  await waitUntil(async () => expect(await savedTexts(owner, documentId), "typed at the browser's current caret, not the earlier one")
    .toEqual([["First caret words.", "Second caret words.l typed"]]), 15_000);
  expect(editables().some(root => root.textContent.includes("Second caret words.l typed"))).toBe(true);
}, 60_000);

it("[ISS-102] dragging a float image's corner resize handle changes its width, snapped to whole percentages within 20–100 %, and the new width is saved", async () => {
  const owner = await newActor();
  const { documentId, pages } = await createDocument(owner);
  const path = await uploadToTray(owner, documentId);
  await saveFlow(owner, documentId, pages[0]!, flowDoc(
    paragraph("Resize lead paragraph."),
    floatImage({ storagePath: path, width: 40, align: "left", alt: "Harbour", blockId: "img-r" }),
    paragraph("Resize wrap words."),
  ));
  await openEditor(owner, documentId);
  await waitUntil(() => expect(editorImage(path), "the float image is shown in the editor").toBeDefined(), 3000);
  const savedWidth = async () => floats(flowOf((await pagesOf(owner, documentId))[0]))[0]?.attrs?.width;
  /** The handle belongs to the image's float figure (the agreed `figure[data-float-image]` rendering), not to the page around it. */
  const figureOf = (img: any) => img?.closest('figure[data-float-image], [data-float-image], figure') ?? topLevelOf(img);
  const handle = () => all('[aria-label*="resize" i], [data-resize-handle], [data-handle], [class*="resize"], [class*="handle"]', figureOf(editorImage(path))).filter(shown)[0];
  /** Hit testing: the pointer at the handle lands on the topmost element painted there (the last, deepest child). */
  const pointed = (element: any) => { let node = element; while (node.lastElementChild) node = node.lastElementChild; return node; };

  await press(editorImage(path));
  expect(handle(), "a corner resize handle is shown on the selected float image").toBeDefined();
  await dragBy(pointed(handle()), 50);
  await waitUntil(async () => {
    const width = await savedWidth();
    expect(width, "the corner drag changes the saved width").not.toBe(40);
    expect(Number.isInteger(width), "the width snaps to a whole percentage").toBe(true);
    expect(width).toBeGreaterThan(40);
    expect(width).toBeLessThan(100);
  }, 15_000);
  expect(percentWidth(editorImage(path)), "the shown width is the saved width").toBe(await savedWidth());

  await press(editorImage(path));
  await dragBy(pointed(handle()), 4000);
  await waitUntil(async () => expect(await savedWidth(), "a wide drag clamps to 100 %").toBe(100), 15_000);
  await reopenEditor(owner, documentId);
  await waitUntil(() => expect(percentWidth(editorImage(path))).toBe(100), 3000);
}, 60_000);

it("[ISS-103] typing that pushes a paragraph past the page bottom keeps paragraph order across the current and next page and never splices typed text into another paragraph", async () => {
  // A paragraph measures 100 per started line of 20 characters; the page height is 1000 (ten lines).
  (globalThis as any).__feat046Measure = (root: any): FlowMeasure[] => nodeElements(root)
    .map((element, index) => ({ index, kind: "text", height: 100 * Math.max(1, Math.ceil(String(element.textContent ?? "").length / 20)) }));
  const owner = await newActor();
  const { documentId, pages } = await createDocument(owner, 1);
  const before = ["Para 01.", "Para 02.", "Para 03.", "Para 04.", "Para 05.", "Para 06.", "Para 07.", "Para 08.", "Para 09."];
  await saveFlow(owner, documentId, pages[0]!, flowDoc(...before.map(words => paragraph(words))));
  await openEditor(owner, documentId);
  await placeCaretAfter("Para 09.");
  // The paragraph outgrows the page while the writer keeps typing; requests to the editor API take as long as a real network.
  const fetchBefore = (globalThis as any).fetch;
  (globalThis as any).fetch = async (url: any, init: any) => { await sleep(800); return fetchBefore(url, init); };
  const typed = " grows past the bottom of this page and keeps going";
  try {
    await typeText(typed);
    await waitUntil(async () => {
      const saved = await savedTexts(owner, documentId);
      expect(saved.flat(), "paragraphs keep their order across pages, each with its own text").toEqual([...before.slice(0, 8), `Para 09.${typed}`]);
      expect(saved[0], "the current page keeps the paragraphs that fit").toEqual(before.slice(0, 8));
      expect(saved[1], "the grown paragraph is whole on the next page").toEqual([`Para 09.${typed}`]);
    }, 20_000);
  } finally { (globalThis as any).fetch = fetchBefore; }
  expect(caret().text, "the caret moved with its paragraph").toBe(`Para 09.${typed}`);
}, 90_000);
