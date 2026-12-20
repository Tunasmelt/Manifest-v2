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

/** Pointer drag of `target` by dx pixels; `between` runs after the first move (e.g. the browser starting a native drag). */
async function dragBy(target: Element, dx: number, between?: () => void) {
  const fire = (type: string, x: number) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: 1, clientX: x, clientY: 10, pointerId: 1 }));
  await react.act(async () => { fire("pointerdown", 100); fire("pointermove", 100 + dx / 2); between?.(); fire("pointerup", 100 + dx); await sleep(0); });
  await settle();
}
/** The topmost element painted at the handle, as hit testing that ignores pseudo-elements sees it: its last, deepest child. */
const deepest = (element: Element) => { let node = element; while (node.lastElementChild) node = node.lastElementChild; return node; };
const floatWidth = (pageId: string) => (session.flowOf(pageId)?.content ?? []).find((node: Json) => node.type === "floatImage")?.attrs?.width;
const floatPage = () => [{ id: "p1", position: 0, updatedAt: T, content: { blocks: [], flow: doc(p("Lead."),
  { type: "floatImage", attrs: { storagePath: "u1/doc1/tray/a.png", width: 40, align: "left", alt: "A", blockId: "img-1" } }, p("Wrap.")) } }];
async function selectImage(view: HTMLElement) {
  await react.act(async () => { view.querySelector("img")!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 })); await sleep(0); });
}

it("ISS-102: the selected float image's corner handle is shown inside its figure, keeping figure > frame > img one element per level", async () => {
  const view = await open(floatPage());
  const figure = view.querySelector("figure")!;
  expect(figure.querySelector("[data-resize-handle]"), "no handle while not selected").toBeNull();
  await selectImage(view);
  const handle = figure.querySelector("[data-resize-handle]")!;
  expect(handle.getAttribute("aria-label")).toMatch(/resize/i);
  expect(handle.classList.contains("flow-float-resize"), "the class that paints the corner square").toBe(true);
  expect(figure.children).toHaveLength(1);
  expect(handle.children).toHaveLength(1);
  expect(document.querySelector("style[data-flow-float-resize]")?.textContent, "the corner square is painted above the photo").toMatch(/flow-float-resize::after[^}]*z-index/);
});

it("ISS-102: dragging the painted corner (pointer on the frame) resizes live and saves a whole percentage, clamped to 100", async () => {
  const view = await open(floatPage());
  await selectImage(view);
  const figure = view.querySelector("figure")!;
  const handle = figure.querySelector("[data-resize-handle]")!;
  await dragBy(handle, 50); // 50 of a 500 wide page: +10 %
  expect(floatWidth("p1")).toBe(50);
  expect(figure.style.width, "the shown width is the saved width").toBe("50%");
  await dragBy(figure.querySelector("[data-resize-handle]")!, 4000);
  expect(floatWidth("p1"), "clamped at 100 %").toBe(100);
});

it("ISS-102: a pointer gesture on the selected photo that ends without becoming a move changes the saved width", async () => {
  const view = await open(floatPage());
  await selectImage(view);
  await dragBy(deepest(view.querySelector("[data-resize-handle]")!), 50);
  expect(floatWidth("p1")).toBe(50);
});

it("ISS-102: a gesture on the photo that the browser turns into a drag (move) does not resize; an unselected image does not resize", async () => {
  const view = await open(floatPage());
  const img = view.querySelector("img")!;
  await dragBy(img, 50);
  expect(floatWidth("p1"), "not selected: no resize").toBe(40);
  await selectImage(view);
  await dragBy(img, 50, () => { img.dispatchEvent(new Event("dragstart", { bubbles: true, cancelable: true })); });
  expect(floatWidth("p1"), "the drag is a move, not a resize").toBe(40);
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
