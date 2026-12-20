// @vitest-environment happy-dom
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

// FEAT-046: block autosave leaves flow pages alone; FlowSession saves them. A page whose content has flow, before or
// after a change, is not queued as a block save. The real hook is bundled with the web app's path aliases; only the
// server action is replaced.

type StorePage = { id: string; position: number; updatedAt?: string; content: { blocks: unknown[]; flow?: unknown } };
type Store = { getState(): { pages: StorePage[]; setPages(pages: StorePage[]): void }; setState(state: object): void };

const webRequire = createRequire(resolve("apps/web/package.json"));
const functionsRequire = createRequire(resolve("functions/package.json"));
const savePageContent = vi.fn(async (..._args: unknown[]) => ({ updatedAt: "2026-01-02T00:00:00.000Z" }));
let directory: string;
let mod: { useAutosave(documentId: string, uid: string): void; useEditorStore: Store };
let react: { createElement: Function; act(callback: () => Promise<void>): Promise<void> };
let root: { render(node: unknown): void; unmount(): void };

beforeAll(async () => {
  (globalThis as Record<string, unknown>).__feat046SavePageContent = savePageContent;
  directory = mkdtempSync(join(tmpdir(), "manifest-feat046-autosave-"));
  const esbuild = functionsRequire("esbuild");
  await esbuild.build({
    stdin: {
      contents: 'export { useAutosave } from "./apps/web/hooks/use-autosave";\nexport { useEditorStore } from "@manifest/db/stores/editor";',
      resolveDir: resolve("."), loader: "ts",
    },
    outfile: join(directory, "autosave.cjs"), bundle: true, platform: "node", format: "cjs",
    tsconfig: resolve("apps/web/tsconfig.json"), logLevel: "silent",
    plugins: [{ name: "feat046-autosave", setup(build: any) {
      build.onResolve({ filter: /^react(?:-dom)?(?:\/.*)?$/ }, (args: any) => ({ path: webRequire.resolve(args.path), external: true }));
      build.onResolve({ filter: /^@\/lib\/actions\/documents$/ }, () => ({ path: "documents", namespace: "stub" }));
      build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
        loader: "js", contents: "export const savePageContent = (...args) => globalThis.__feat046SavePageContent(...args);",
      }));
    } }],
  });
  mod = createRequire(import.meta.url)(join(directory, "autosave.cjs"));
  react = webRequire("react");
}, 120_000);

afterAll(() => { rmSync(directory, { recursive: true, force: true }); });

const T = "2026-01-01T00:00:00.000Z";
const text = (id: string, content: string) => ({ id, type: "text", x: 0, y: 0, width: 100, height: 10, content });
const flow = (words: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] });
const draftIds = () =>
  (JSON.parse(window.sessionStorage.getItem('manifest:page-drafts:["u1","doc1"]') ?? "[]") as { id: string }[]).map(({ id }) => id);
const edit = (id: string, content: StorePage["content"]) => {
  const { pages, setPages } = mod.useEditorStore.getState();
  setPages(pages.map((page) => (page.id === id ? { ...page, content } : page)));
};

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  window.sessionStorage.clear();
  savePageContent.mockClear();
  mod.useEditorStore.setState({
    documentId: "doc1",
    pages: [
      { id: "p1", position: 0, updatedAt: T, content: { blocks: [text("b1", "one")] } },
      { id: "p2", position: 1, updatedAt: T, content: { blocks: [], flow: flow("a") } },
    ],
  });
  function Host() { mod.useAutosave("doc1", "u1"); return null; }
  root = webRequire("react-dom/client").createRoot(document.createElement("div"));
  await react.act(async () => { root.render(react.createElement(Host)); });
});

afterEach(async () => {
  await react.act(async () => { root.unmount(); });
  vi.useRealTimers();
});

it("does not queue a flow page's content change as a block save", async () => {
  edit("p2", { blocks: [], flow: flow("ab") });
  expect(draftIds()).toEqual([]);
  await react.act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(savePageContent).not.toHaveBeenCalled();
});

it("leaves a page alone when flow content replaces its blocks or blocks replace its flow content", async () => {
  edit("p1", { blocks: [], flow: flow("converted") });
  edit("p2", { blocks: [text("b2", "restored")] });
  expect(draftIds()).toEqual([]);
  await react.act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(savePageContent).not.toHaveBeenCalled();
});

it("still saves a block page's edits", async () => {
  edit("p1", { blocks: [text("b1", "two")] });
  expect(draftIds()).toEqual(["p1"]);
  await react.act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(savePageContent).toHaveBeenCalledTimes(1);
  expect(savePageContent.mock.calls[0]![0]).toBe("p1");
});
