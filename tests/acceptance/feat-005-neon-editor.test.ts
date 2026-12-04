import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";

const root = new URL("../../", import.meta.url);

const webEditorFiles = [
  "apps/web/components/editor/EditorShell.tsx",
  "apps/web/components/editor/canvas/Canvas.tsx",
  "apps/web/components/editor/sidebar/PageSidebar.tsx",
];
const mobileCanvasPreview = "apps/mobile/app/canvas-preview/[id].tsx";
const removedProps = ["preview", "textOnly"];

function source(path: string): Promise<string> {
  return readFile(new URL(path, root), "utf8");
}

function withoutComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

function propUses(text: string, prop: string): string[] {
  const patterns = [
    new RegExp(`(^|[\\s;{,(])${prop}\\??\\s*:`, "m"),
    new RegExp(`[{,]\\s*${prop}\\s*(=|,|\\})`),
    new RegExp(`<[A-Z][\\w.]*[^>]*\\s${prop}(=|\\s|/?>)`),
  ];
  return patterns.filter((pattern) => pattern.test(text)).map((pattern) => `${prop} ~ ${pattern.source}`);
}

function moduleSpecifiers(text: string): string[] {
  const specifiers = new Set<string>();
  const patterns = [
    /\bfrom\s+["']([^"']+)["']/g,
    /\bimport\s+["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) specifiers.add(match[1]!);
  }
  return [...specifiers];
}

function isFirebaseModule(specifier: string): boolean {
  return specifier === "firebase" || specifier.startsWith("firebase/") ||
    specifier.startsWith("@firebase/") ||
    specifier === "@/lib/firebase" || /(^|\/)lib\/firebase(\.tsx?)?$/.test(specifier) ||
    specifier === "@manifest/db/documents" || specifier === "@manifest/db/pages";
}

it("[ISS-1] the web editor shows the full canvas with no preview switch and the mobile canvas preview reads the Neon editor", async () => {
  const leftoverProps: Record<string, string[]> = {};
  for (const path of webEditorFiles) {
    const text = withoutComments(await source(path));
    const uses = removedProps.flatMap((prop) => propUses(text, prop));
    if (uses.length) leftoverProps[path] = uses;
  }

  const imports = moduleSpecifiers(withoutComments(await source(mobileCanvasPreview)));

  expect.soft(leftoverProps, "web editor components still declare or pass a preview/textOnly prop").toEqual({});
  expect.soft(imports, "mobile canvas preview must import the Neon editor client").toContain("@/lib/neon-editor");
  expect.soft(imports.filter(isFirebaseModule), "mobile canvas preview must not import Firebase or Firestore data modules").toEqual([]);
});
