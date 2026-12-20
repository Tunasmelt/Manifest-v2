// @vitest-environment happy-dom
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

// FEAT-046: FlowSession keeps flow content in the editor store by replacing page objects, never by mutating the
// stored content. The real module is bundled with the web app's path aliases; only the server actions are replaced.

type Content = { blocks: unknown[]; flow?: unknown };
type StorePage = { id: string; position: number; updatedAt?: string; content: Content };
type Store = { getState(): { pages: StorePage[] }; setState(state: object): void };
type Session = {
  setFlow(pageId: string, flow: unknown, save?: boolean): void;
  convert(pageId: string): void;
  undoConversion(pageId: string): Promise<void>;
};

const webRequire = createRequire(resolve("apps/web/package.json"));
const functionsRequire = createRequire(resolve("functions/package.json"));
const savePageContent = vi.fn(async (..._args: unknown[]) => ({ updatedAt: "2026-01-03T00:00:00.000Z" }));
const saveFlow = vi.fn(async (..._args: unknown[]) => ({ updatedAt: "2026-01-02T00:00:00.000Z" }));
let directory: string;
let mod: { FlowSession: new (documentId: string, uid: string, actions: object) => Session; useEditorStore: Store };

beforeAll(async () => {
  (globalThis as Record<string, unknown>).__feat046SavePageContent = savePageContent;
  directory = mkdtempSync(join(tmpdir(), "manifest-feat046-session-"));
  const esbuild = functionsRequire("esbuild");
  await esbuild.build({
    stdin: {
      contents: 'export { FlowSession } from "./apps/web/components/editor/flow/FlowEditor";\nexport { useEditorStore } from "@manifest/db/stores/editor";',
      resolveDir: resolve("."), loader: "tsx",
    },
    outfile: join(directory, "session.cjs"), bundle: true, platform: "node", format: "cjs", jsx: "automatic",
    tsconfig: resolve("apps/web/tsconfig.json"), logLevel: "silent", loader: { ".css": "empty" },
    plugins: [{ name: "feat046-session", setup(build: any) {
      build.onResolve({ filter: /^react(?:-dom)?(?:\/.*)?$/ }, (args: any) => ({ path: webRequire.resolve(args.path), external: true }));
      build.onResolve({ filter: /^@\/lib\/actions\/documents$/ }, () => ({ path: "documents", namespace: "stub" }));
      build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ loader: "js", contents: `
        export const savePageContent = (...args) => globalThis.__feat046SavePageContent(...args);
        export const appendDocumentPage = async () => ({ error: "not used" });
        export const reorderPagePositions = async () => ({ error: "not used" });` }));
    } }],
  });
  mod = createRequire(import.meta.url)(join(directory, "session.cjs"));
}, 120_000);

afterAll(() => { rmSync(directory, { recursive: true, force: true }); });

const T = "2026-01-01T00:00:00.000Z";
const text = (id: string, content: string) => ({ id, type: "text", x: 0, y: 0, width: 100, height: 10, content: JSON.stringify(
  { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: content }] }] }) });
const flow = (words: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] });
const page = (id: string) => mod.useEditorStore.getState().pages.find((candidate) => candidate.id === id)!;
let session: Session;

beforeEach(() => {
  window.sessionStorage.clear();
  savePageContent.mockClear();
  saveFlow.mockClear();
  mod.useEditorStore.setState({
    documentId: "doc1",
    pages: [
      { id: "p1", position: 0, updatedAt: T, content: { blocks: [text("b1", "Block words")] } },
      { id: "p2", position: 1, updatedAt: T, content: { blocks: [], flow: flow("a") } },
    ],
  });
  session = new mod.FlowSession("doc1", "u1", { saveFlow, trayList: vi.fn(), trayUpload: vi.fn(), trayRemove: vi.fn() });
});

it("setFlow stores new flow content as a new page and content object, leaving the old ones unchanged", () => {
  const before = page("p2");
  const beforeContent = before.content;
  session.setFlow("p2", flow("ab"), false);
  expect(page("p2")).not.toBe(before);
  expect(page("p2").content).not.toBe(beforeContent);
  expect(page("p2").content.flow).toEqual(flow("ab"));
  expect(beforeContent).toEqual({ blocks: [], flow: flow("a") });
  expect(page("p1").content.blocks).toHaveLength(1);
});

it("conversion and Undo replace the stored content instead of mutating it", async () => {
  const blockContent = page("p1").content;
  session.convert("p1");
  const converted = page("p1").content;
  expect(converted).not.toBe(blockContent);
  expect(converted.flow).toBeTruthy();
  expect(blockContent.flow, "the block content object is unchanged").toBeUndefined();
  expect(blockContent.blocks).toHaveLength(1);

  await session.undoConversion("p1");
  expect(savePageContent).toHaveBeenCalledTimes(1);
  const restored = page("p1");
  expect(restored.content).not.toBe(converted);
  expect(restored.content.flow).toBeUndefined();
  expect(restored.content.blocks).toEqual(blockContent.blocks);
  expect(restored.updatedAt).toBe("2026-01-03T00:00:00.000Z");
  expect(converted.flow, "the converted content object is unchanged").toBeTruthy();
});
