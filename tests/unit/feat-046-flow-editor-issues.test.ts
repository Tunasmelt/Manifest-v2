// @vitest-environment happy-dom
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

// FEAT-046 issues from the Chromium review, through the real FlowEditor and FlowSession (React DOM in happy-dom).
// Only the server actions are replaced; layout sizes are fixed for the page and the image frame.

type Json = any;
const webRequire = createRequire(resolve("apps/web/package.json"));
const functionsRequire = createRequire(resolve("functions/package.json"));
const docs = {
  appendDocumentPage: vi.fn(async (..._args: unknown[]): Promise<Json> => ({ error: "unused" })),
  reorderPagePositions: vi.fn(async (..._args: unknown[]): Promise<Json> => ({ ok: true })),
  savePageContent: vi.fn(async (..._args: unknown[]): Promise<Json> => ({ updatedAt: "2026-01-02T00:00:00.000Z" })),
};
let directory: string;
let mod: Json;
let react: Json;
let root: Json;
let host: HTMLElement;

beforeAll(async () => {
  (globalThis as Json).__feat046Docs = docs;
  directory = mkdtempSync(join(tmpdir(), "manifest-feat046-issues-"));
  await functionsRequire("esbuild").build({
    stdin: {
      contents: 'export { FlowEditor, FlowSession } from "./apps/web/components/editor/flow/FlowEditor";\n' +
        'export { useEditorStore } from "@manifest/db/stores/editor";',
      resolveDir: resolve("."), loader: "tsx",
    },
    outfile: join(directory, "flow.cjs"), bundle: true, platform: "node", format: "cjs", jsx: "automatic",
    tsconfig: resolve("apps/web/tsconfig.json"), logLevel: "silent", loader: { ".css": "empty" },
    plugins: [{ name: "feat046-issues", setup(build: Json) {
      build.onResolve({ filter: /^react(?:-dom)?(?:\/.*)?$/ }, (args: Json) => ({ path: webRequire.resolve(args.path), external: true }));
      build.onResolve({ filter: /^@\/lib\/actions\/documents$/ }, () => ({ path: "documents", namespace: "stub" }));
      build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ loader: "js", contents: ["appendDocumentPage", "reorderPagePositions", "savePageContent"]
        .map((name) => `export const ${name} = (...args) => globalThis.__feat046Docs.${name}(...args);`).join("\n") }));
    } }],
  });
  mod = createRequire(import.meta.url)(join(directory, "flow.cjs"));
  react = webRequire("react");
  for (const [key, value] of [["clientWidth", 500], ["clientHeight", 1000]] as const) {
    Object.defineProperty(HTMLElement.prototype, key, { configurable: true, get: () => value });
  }
}, 120_000);

afterAll(() => { rmSync(directory, { recursive: true, force: true }); });

const T = "2026-01-01T00:00:00.000Z";
const p = (words: string) => ({ type: "paragraph", content: [{ type: "text", text: words }] });
const doc = (...content: Json[]) => ({ type: "doc", content });
const nodeText = (node: Json): string => node?.type === "text" ? node.text : (node?.content ?? []).map(nodeText).join("");
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const settle = async (ms = 20) => { await react.act(async () => { await sleep(ms); }); };
let session: Json;

async function open(pages: Json[], measure?: (root: HTMLElement) => Json[]) {
  mod.useEditorStore.getState().reset?.();
  mod.useEditorStore.setState({ documentId: "doc1", pages, activePageIndex: 0 });
  const saveFlow = vi.fn(async () => ({ updatedAt: T }));
  session = new mod.FlowSession("doc1", "u1", { saveFlow, trayList: vi.fn(), trayUpload: vi.fn(), trayRemove: vi.fn() });
  host = document.createElement("div");
  document.body.append(host);
  root = webRequire("react-dom/client").createRoot(host);
  await react.act(async () => { root.render(react.createElement(mod.FlowEditor, { session, pageId: pages[0].id, editable: true, measure })); });
  await settle();
  return host.querySelector(".ProseMirror") as HTMLElement;
}
const texts = (pageId: string) => (session.flowOf(pageId)?.content ?? []).map(nodeText);

function textNode(rootElement: HTMLElement, needle: string): Text {
  const walker = document.createTreeWalker(rootElement, 4);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) if ((node as Text).data.includes(needle)) return node as Text;
  throw Error(`no text ${needle}`);
}
function key(type: string, value: string, extra: Json = {}) {
  const event = new KeyboardEvent(type, { key: value, bubbles: true, cancelable: true, ...extra });
  if (value.length === 1 && type === "keypress") Object.defineProperty(event, "charCode", { value: value.charCodeAt(0) });
  return event;
}
/** One typed character: keydown, then keypress (the editor inserts it). */
async function type(target: HTMLElement, value: string) {
  for (const character of value) {
    await react.act(async () => {
      target.dispatchEvent(key("keydown", character));
      target.dispatchEvent(key("keypress", character));
      await sleep(0);
    });
  }
  await settle();
}
/** The browser moves the caret itself; its selectionchange has not arrived yet. */
async function moveCaretNatively(node: Text, offset: number) {
  const hold = (event: Event) => { event.stopImmediatePropagation(); };
  document.addEventListener("selectionchange", hold, true);
  try { document.getSelection()!.collapse(node, offset); } finally { document.removeEventListener("selectionchange", hold, true); }
}
async function placeCaret(node: Text, offset: number) {
  await react.act(async () => {
    (node.parentElement!.closest('[contenteditable="true"]') as HTMLElement).focus();
    document.getSelection()!.collapse(node, offset);
    document.dispatchEvent(new Event("selectionchange"));
    await sleep(0);
  });
}

beforeEach(() => {
  (globalThis as Json).IS_REACT_ACT_ENVIRONMENT = true;
  for (const fn of Object.values(docs)) fn.mockClear();
});
afterEach(async () => {
  await react.act(async () => { root?.unmount(); });
  host?.remove();
});

it("ISS-101: a typed character goes to the browser's current caret, not to a stale editor selection", async () => {
  const view = await open([{ id: "p1", position: 0, updatedAt: T, content: { blocks: [], flow: doc(p("First words."), p("Second words.")) } }]);
  await placeCaret(textNode(view, "First"), 5);
  await react.act(async () => { view.dispatchEvent(key("keydown", "a", { ctrlKey: true })); await sleep(0); });
  const second = textNode(view, "Second");
  await moveCaretNatively(second, second.data.length);
  await type(view, "!");
  expect(texts("p1")).toEqual(["First words.", "Second words.!"]);
});

it("ISS-101: reading the document selection keeps a selected float image selected (the selection around it is the editor's own)", async () => {
  const image = { type: "floatImage", attrs: { storagePath: "u1/doc1/tray/a.png", width: 40, align: "left", alt: "A", blockId: "img-1" } };
  const view = await open([{ id: "p1", position: 0, updatedAt: T, content: { blocks: [], flow: doc(p("Lead."), image, p("Wrap.")) } }]);
  const img = view.querySelector("img")!;
  await react.act(async () => {
    img.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    document.dispatchEvent(new Event("selectionchange"));
    await sleep(0);
  });
  expect(view.querySelector("figure")!.classList.contains("ProseMirror-selectednode"), "the float image stays selected").toBe(true);
  expect(view.querySelector("[data-resize-handle]"), "its resize handle is shown").toBeTruthy();
});

it("ISS-103: keys typed while a new page is being appended stay in their paragraph; paragraphs keep their order across pages", async () => {
  // 100 per started line of 20 characters; the page is 1000 high (ten lines).
  const measure = (rootElement: HTMLElement) => [...rootElement.children]
    .map((element, index) => ({ index, kind: "text", height: 100 * Math.max(1, Math.ceil((element.textContent ?? "").length / 20)) }));
  const before = ["Para 01.", "Para 02.", "Para 03.", "Para 04.", "Para 05.", "Para 06.", "Para 07.", "Para 08.", "Para 09."];
  let appended!: (value: Json) => void;
  docs.appendDocumentPage.mockImplementation(() => new Promise((done) => { appended = done; }));
  const view = await open([{ id: "p1", position: 0, updatedAt: T, content: { blocks: [], flow: doc(...before.map(p)) } }], measure as never);
  const last = textNode(view, "Para 09.");
  await placeCaret(last, last.data.length);

  const grown = "Para 09. grows past the bottom of the page and more";
  await type(view, " grows past the bottom of the page"); // 42 characters: three lines, past the page
  await type(view, " and more");
  expect(docs.appendDocumentPage, "one new page is asked for").toHaveBeenCalledTimes(1);
  expect(texts("p1"), "while the page is appended, typed text stays in its paragraph").toEqual([...before.slice(0, 8), grown]);

  await react.act(async () => { appended({ page: { id: "p2", position: 1, updatedAt: T, content: { blocks: [] } } }); await sleep(10); });
  await settle();
  expect(mod.useEditorStore.getState().pages.map((page: Json) => page.id)).toEqual(["p1", "p2"]);
  expect(texts("p1"), "the current page keeps the paragraphs that fit").toEqual(before.slice(0, 8));
  expect(texts("p2"), "the grown paragraph is whole on the new page").toEqual([grown]);
  expect(mod.useEditorStore.getState().activePageIndex, "the caret moves to the new page").toBe(1);
});
