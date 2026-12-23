// @vitest-environment happy-dom
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";

// FEAT-046 REQ-159: in the reader, a flow page's splits are its reader pages ([data-reader-page]); the sheet that holds
// them is rendered as a sheet by ReaderShell, and FlowPage never changes its ancestors' attributes. The real
// components are bundled with the web app's path aliases; only the server actions are replaced.

const webRequire = createRequire(resolve("apps/web/package.json"));
const functionsRequire = createRequire(resolve("functions/package.json"));
let directory: string;
let ui: { ReaderShell: Function; FlowPage: Function };
let react: { createElement: Function; act(callback: () => Promise<void>): Promise<void> };
let root: { render(node: unknown): void; unmount(): void } | null = null;

beforeAll(async () => {
  directory = mkdtempSync(join(tmpdir(), "manifest-feat046-reader-"));
  const esbuild = functionsRequire("esbuild");
  await esbuild.build({
    stdin: {
      contents: 'export { ReaderShell } from "./apps/web/components/reader/ReaderShell";\nexport { FlowPage } from "./apps/web/components/reader/FlowPage";',
      resolveDir: resolve("."), loader: "tsx",
    },
    outfile: join(directory, "reader.cjs"), bundle: true, platform: "node", format: "cjs", jsx: "automatic",
    tsconfig: resolve("apps/web/tsconfig.json"), logLevel: "silent", loader: { ".css": "empty" },
    plugins: [{ name: "feat046-reader", setup(build: any) {
      build.onResolve({ filter: /^react(?:-dom)?(?:\/.*)?$/ }, (args: any) => ({ path: webRequire.resolve(args.path), external: true }));
      build.onResolve({ filter: /^@\/lib\/actions\/[\w-]+$/ }, (args: any) => ({ path: resolve("apps/web/lib/actions", `${args.path.split("/").pop()}.ts`), namespace: "stub" }));
      build.onLoad({ filter: /.*/, namespace: "stub" }, (args: any) => {
        const names = [...readFileSync(args.path, "utf8").matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(\w+)/g)].map((match) => match[1]);
        return { loader: "js", contents: names.map((name) => `export const ${name} = async () => ({});`).join("\n") };
      });
    } }],
  });
  ui = createRequire(import.meta.url)(join(directory, "reader.cjs"));
  react = webRequire("react");
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
}, 120_000);

afterEach(async () => {
  if (root) await react.act(async () => { root!.unmount(); });
  root = null;
  document.body.innerHTML = "";
});

afterAll(() => { rmSync(directory, { recursive: true, force: true }); });

const flow = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Flow words" }] }] };
const block = { id: "b1", type: "text", x: 0, y: 0, width: 100, height: 10, content: "Block words" };

async function render(element: unknown) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = webRequire("react-dom/client").createRoot(host);
  await react.act(async () => { root!.render(element); });
  return host;
}

it("FlowPage leaves its ancestors' attributes alone", async () => {
  const host = await render(react.createElement("div", { "data-reader-page": "", id: "outer" },
    react.createElement(ui.FlowPage, { page: { id: "p1", flow } })));
  const outer = host.querySelector("#outer")!;
  expect(outer.hasAttribute("data-reader-page")).toBe(true);
  expect(outer.hasAttribute("data-reader-sheet")).toBe(false);
  expect(outer.querySelector("[data-reader-page]")?.textContent).toContain("Flow words");
});

it("ReaderShell renders a flow page's sheet without data-reader-page, so the flow splits are the reader pages", async () => {
  const host = await render(react.createElement(ui.ReaderShell, {
    document: { id: "d1", title: "T", content_state: "public", typography_preset: "novel", format: "portrait" },
    pages: [{ id: "p1", content: { blocks: [], flow } }, { id: "p2", content: { blocks: [block] } }],
    isOwner: false, draftToken: null, userId: null, initialHighlights: [], isBookmarked: false,
  }));
  const sheet = host.querySelector(".flow-reader")!.parentElement!.closest("[data-reader-sheet]");
  expect(sheet, "the flow page's sheet is marked as a sheet").not.toBeNull();
  expect(sheet!.hasAttribute("data-reader-page")).toBe(false);
  const pages = [...host.querySelectorAll("[data-reader-page]")];
  expect(pages[0]!.textContent).toContain("Flow words");
  expect(pages[0]!.closest(".flow-reader")).not.toBeNull();
  expect(pages.at(-1)!.textContent).toContain("Block words");
  expect(pages.at(-1)!.hasAttribute("data-reader-sheet")).toBe(false);
});
