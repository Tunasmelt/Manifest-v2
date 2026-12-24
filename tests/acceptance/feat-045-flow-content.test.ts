import { expect, it } from "vitest";
import type { CanvasBlock } from "@manifest/types";
import { CanvasContentSchema } from "../../packages/types/src/document";
import { countWords } from "../../packages/core/src/reading";

// FEAT-045 REQ-140 to REQ-142: flow content, block conversion and page overflow (pure).
// The flow modules are planned, so they load through a guarded dynamic import: a missing module
// surfaces as an assertion failure in each test instead of an import error for the whole file.

type Json = Record<string, any>;
interface ZodLike { safeParse(value: unknown): { success: boolean; data?: any } }

async function load(relativePath: string): Promise<Record<string, unknown>> {
  try {
    return await import(/* @vite-ignore */ new URL(relativePath, import.meta.url).href) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function flowTypes() {
  const module = await load("../../packages/types/src/flow.ts");
  expect(typeof (module.FlowDocSchema as ZodLike | undefined)?.safeParse, "FlowDocSchema is exported from packages/types/src/flow.ts").toBe("function");
  return { FlowDocSchema: module.FlowDocSchema as ZodLike };
}

async function flowCore() {
  const module = await load("../../packages/core/src/flow.ts");
  for (const name of ["blocksToFlow", "flowText", "countFlowWords", "paginateFlow"]) {
    expect(typeof module[name], `${name} is exported from packages/core/src/flow.ts`).toBe("function");
  }
  return module as {
    blocksToFlow(blocks: CanvasBlock[]): { doc: Json; dropped: string[] };
    flowText(doc: Json): string;
    countFlowWords(doc: Json): number;
    paginateFlow(nodes: FlowMeasure[], pageHeight: number): FlowPageSplit[];
  };
}

interface FlowMeasure { index: number; height: number; kind: "text" | "image"; lineBottoms?: number[] }
interface FlowPageSplit { items: { index: number; fromLine?: number; toLine?: number }[] }

const tiptap = (...paragraphs: Json[][]) => JSON.stringify({ type: "doc", content: paragraphs.map(content => ({ type: "paragraph", content })) });
const plain = (text: string) => [{ type: "text", text }];
const text = (value: string, marks?: Json[]) => marks ? { type: "text", text: value, marks } : { type: "text", text: value };
const paragraph = (...content: Json[]) => ({ type: "paragraph", content });
const floatImage = (attrs: Json) => ({ type: "floatImage", attrs });
const doc = (...content: Json[]) => ({ type: "doc", content });
const words = (value: string) => value.match(/\S+/g)?.length ?? 0;

function textOf(node: Json): string {
  if (!node || typeof node !== "object") return "";
  if (node.type === "text") return node.text ?? "";
  if (!Array.isArray(node.content)) return "";
  const inline = node.type === "paragraph" || node.type === "heading" || node.type === "highlightParagraph";
  return node.content.map(textOf).join(inline ? "" : " ");
}

function validDoc() {
  return doc(
    { type: "heading", attrs: { level: 1, textAlign: "center" }, content: [text("Title")] },
    { type: "heading", attrs: { level: 2 }, content: [text("Part")] },
    { type: "heading", attrs: { level: 3, textAlign: "right" }, content: [text("Section")] },
    { type: "paragraph", attrs: { textAlign: "left" }, content: [
      text("Bold", [{ type: "bold" }]), text(" italic", [{ type: "italic" }]),
      text(" underline", [{ type: "underline" }]), text(" link", [{ type: "link", attrs: { href: "https://example.com/" } }]),
    ] },
    { type: "blockquote", content: [paragraph(text("Quoted words")), paragraph(text("Ada"))] },
    ...["gold", "ember", "sage", "stone"].map(color => ({ type: "highlightParagraph", attrs: { color }, content: [text(color)] })),
    floatImage({ storagePath: "document-images/u/d/tray/a.png", width: 20, align: "left", alt: "Left" }),
    paragraph(text("Wraps beside the left image.")),
    floatImage({ storagePath: "document-images/u/d/tray/b.png", width: 100, align: "right" }),
    floatImage({ storagePath: "document-images/u/d/tray/c.png", width: 55, align: "center" }),
    paragraph(text("After the images.")),
  );
}

it("[REQ-140.a] FlowDocSchema accepts flow content of paragraphs, headings, quotes, highlight paragraphs and float images, rejects invalid nodes, and CanvasContentSchema accepts flow and block-only pages", async () => {
  const { FlowDocSchema } = await flowTypes();
  const good = validDoc();
  expect(FlowDocSchema.safeParse(good).success, "valid flow content").toBe(true);

  const withNode = (node: Json) => doc(paragraph(text("Before")), node);
  const rejected: [string, Json][] = [
    ["unknown node type", withNode({ type: "table", content: [] })],
    ["float image without a photo", withNode(floatImage({ width: 40, align: "left" }))],
    ["float image with an empty photo path", withNode(floatImage({ storagePath: "", width: 40, align: "left" }))],
    ["float image width 19 %", withNode(floatImage({ storagePath: "document-images/u/d/tray/a.png", width: 19, align: "left" }))],
    ["float image width 101 %", withNode(floatImage({ storagePath: "document-images/u/d/tray/a.png", width: 101, align: "left" }))],
    ["float image aligned justify", withNode(floatImage({ storagePath: "document-images/u/d/tray/a.png", width: 40, align: "justify" }))],
    ["float image aligned top", withNode(floatImage({ storagePath: "document-images/u/d/tray/a.png", width: 40, align: "top" }))],
  ];
  expect(rejected.map(([label, value]) => [label, FlowDocSchema.safeParse(value).success]))
    .toEqual(rejected.map(([label]) => [label, false]));

  const flowPage = CanvasContentSchema.safeParse({ blocks: [], flow: good });
  expect(flowPage.success).toBe(true);
  expect((flowPage as { data?: Json }).data?.flow, "CanvasContentSchema keeps flow").toEqual(good);
  expect(CanvasContentSchema.safeParse({ blocks: [], flow: rejected[0]![1] }).success, "CanvasContentSchema validates flow").toBe(false);

  const blockPage = { blocks: [
    { id: "body", type: "text", x: 5, y: 7, width: 80, alignment: "center", content: tiptap(plain("Existing body")) },
    { id: "zone", type: "image", x: 20, y: 72, width: 40, height: 18, alt: "Zone" },
  ] };
  const parsed = CanvasContentSchema.safeParse(blockPage);
  expect(parsed.success, "existing block-only page").toBe(true);
  expect((parsed as { data?: Json }).data).toEqual(blockPage);
});

function sampleBlocks(attribution?: string): CanvasBlock[] {
  return [
    { id: "img-wide", type: "image", x: 10, y: 80, width: 80, height: 15, storagePath: "document-images/u/d/p/wide.png", alt: "Wide photo" },
    { id: "hl", type: "highlight", x: 10, y: 50, width: 80, color: "ember", content: tiptap(plain("Glowing important words")) },
    { id: "img-right", type: "image", x: 60, y: 60, width: 30, height: 15, storagePath: "document-images/u/d/p/right.png", alt: "Right photo" },
    { id: "quote", type: "quote", x: 10, y: 30, width: 70, content: tiptap(plain("A quoted line of text")), ...(attribution ? { attribution } : {}) },
    { id: "body", type: "text", x: 10, y: 20, width: 80, alignment: "left",
      content: tiptap([text("Bold", [{ type: "bold" }]), text(" and plain words")], plain("A second paragraph here")) },
    { id: "img-left", type: "image", x: 5, y: 40, width: 30, height: 12, storagePath: "document-images/u/d/p/left.png", alt: "Left photo" },
    { id: "heading", type: "text", x: 10, y: 5, width: 80, alignment: "center", headingLevel: 2, content: tiptap(plain("Chapter one")) },
  ] as CanvasBlock[];
}

it("[REQ-141.a] blocksToFlow converts a page's blocks to flow content in reading order keeping text, formatting, quotes, highlight colours, float images and block IDs", async () => {
  const { blocksToFlow, flowText, countFlowWords } = await flowCore();
  const result = blocksToFlow(sampleBlocks("Ada Lovelace"));
  const nodes = result.doc.content as Json[];
  expect(result.doc.type).toBe("doc");
  expect(result.dropped).toEqual([]);

  // Every produced top-level node carries its source blockId; blocks read top to bottom.
  expect(nodes.every(node => typeof node.attrs?.blockId === "string"), JSON.stringify(nodes)).toBe(true);
  const order = nodes.map(node => node.attrs.blockId).filter((id, i, all) => id !== all[i - 1]);
  expect(order).toEqual(["heading", "body", "quote", "img-left", "hl", "img-right", "img-wide"]);

  const of = (id: string) => nodes.filter(node => node.attrs.blockId === id);
  expect(of("heading")).toEqual([expect.objectContaining({ type: "heading", attrs: expect.objectContaining({ level: 2, textAlign: "center" }) })]);
  expect(textOf(of("heading")[0]!)).toBe("Chapter one");

  const body = of("body");
  expect(body.map(node => node.type)).toEqual(["paragraph", "paragraph"]);
  expect(body[0]!.content).toEqual([text("Bold", [{ type: "bold" }]), text(" and plain words")]);
  expect(body[1]!.content).toEqual(plain("A second paragraph here"));
  expect(body.every(node => (node.attrs?.textAlign ?? "left") === "left")).toBe(true);

  const quote = of("quote");
  expect(quote.map(node => node.type)).toEqual(["blockquote"]);
  expect(textOf(quote[0]!).startsWith("A quoted line of text")).toBe(true);
  expect(textOf(quote[0]!).trimEnd().endsWith("Ada Lovelace")).toBe(true);

  expect(of("hl")).toEqual([expect.objectContaining({ type: "highlightParagraph", attrs: expect.objectContaining({ color: "ember" }) })]);
  expect(textOf(of("hl")[0]!)).toBe("Glowing important words");

  const image = (id: string) => of(id).map(node => ({ type: node.type, ...node.attrs }));
  expect(image("img-left")).toEqual([expect.objectContaining({ type: "floatImage", align: "left", width: 30, storagePath: "document-images/u/d/p/left.png", alt: "Left photo" })]);
  expect(image("img-right")).toEqual([expect.objectContaining({ type: "floatImage", align: "right", width: 30, storagePath: "document-images/u/d/p/right.png", alt: "Right photo" })]);
  expect(image("img-wide")).toEqual([expect.objectContaining({ type: "floatImage", align: "center", width: 80, storagePath: "document-images/u/d/p/wide.png", alt: "Wide photo" })]);

  // Word count is unchanged by conversion (blocks without a quote attribution, which countWords excludes).
  const blocks = sampleBlocks();
  const converted = blocksToFlow(blocks).doc;
  const expected = countWords(blocks as Parameters<typeof countWords>[0]);
  expect(expected).toBeGreaterThan(0);
  expect(countFlowWords(converted)).toBe(expected);
  expect(words(flowText(converted))).toBe(expected);
});

// Expands a split into (index, line) units with slice semantics: lines [fromLine ?? 0, toLine ?? lineCount).
function units(nodes: FlowMeasure[], pages: FlowPageSplit[]) {
  const lineCount = (index: number) => nodes.find(node => node.index === index)?.lineBottoms?.length ?? 1;
  return pages.flatMap(page => page.items.flatMap(item => {
    const from = item.fromLine ?? 0;
    const to = item.toLine ?? lineCount(item.index);
    return Array.from({ length: Math.max(0, to - from) }, (_, line) => `${item.index}:${from + line}`);
  }));
}
const inputUnits = (nodes: FlowMeasure[]) => nodes.flatMap(node =>
  Array.from({ length: node.lineBottoms?.length ?? 1 }, (_, line) => `${node.index}:${line}`));
const indexes = (pages: FlowPageSplit[]) => pages.map(page => page.items.map(item => item.index));

it("[REQ-142.a] paginateFlow splits flow content across pages by measured height without cutting content or changing its order (page overflow)", async () => {
  const { paginateFlow } = await flowCore();
  const check = (nodes: FlowMeasure[]) => {
    const pages = paginateFlow(nodes, 100);
    expect(units(nodes, pages), "concatenated output equals the input").toEqual(inputUnits(nodes));
    return pages;
  };

  // Whole nodes go on a page while they fit.
  const fitting: FlowMeasure[] = [{ index: 0, height: 30, kind: "text" }, { index: 1, height: 30, kind: "text" }, { index: 2, height: 40, kind: "text" }];
  const fitted = check(fitting);
  expect(indexes(fitted)).toEqual([[0, 1, 2]]);
  expect(fitted[0]!.items.every(item => item.fromLine === undefined && item.toLine === undefined)).toBe(true);

  // A node with line boxes splits at the last whole line that fits (40 left: lines ending at 10..40).
  const lined: FlowMeasure[] = [
    { index: 0, height: 60, kind: "text" },
    { index: 1, height: 70, kind: "text", lineBottoms: [10, 20, 30, 40, 50, 60, 70] },
  ];
  const split = check(lined);
  expect(indexes(split)).toEqual([[0, 1], [1]]);
  expect(split[0]!.items[1]!.toLine).toBe(4);
  expect(split[1]!.items[0]!.fromLine).toBe(4);

  // A node without line boxes that does not fit moves whole to the next page.
  const moved = check([{ index: 0, height: 60, kind: "text" }, { index: 1, height: 50, kind: "text" }]);
  expect(moved.map(page => page.items)).toEqual([[{ index: 0 }], [{ index: 1 }]]);

  // One taller than a full page sits alone on its own page.
  const tall = check([{ index: 0, height: 20, kind: "text" }, { index: 1, height: 150, kind: "image" }, { index: 2, height: 20, kind: "text" }]);
  expect(indexes(tall)).toEqual([[0], [1], [2]]);

  // A float image travels with the paragraph that follows it.
  const travelling = check([
    { index: 0, height: 70, kind: "text" },
    { index: 1, height: 10, kind: "image" },
    { index: 2, height: 40, kind: "text" },
  ]);
  expect(indexes(travelling)).toEqual([[0], [1, 2]]);
});

it("[EC-1] comments anchored to a block keep resolving after conversion because the converted node carries the original blockId", async () => {
  const { blocksToFlow } = await flowCore();
  const blocks = sampleBlocks("Ada");
  const nodes = blocksToFlow(blocks).doc.content as Json[];
  const anchors = new Set(nodes.map(node => node.attrs?.blockId));
  for (const block of blocks) expect(anchors.has(block.id), `a comment anchored to ${block.id} resolves`).toBe(true);
});

it("[EC-2] a page with no blocks converts to flow content of one empty paragraph", async () => {
  const { blocksToFlow } = await flowCore();
  const result = blocksToFlow([]);
  expect(result.dropped).toEqual([]);
  expect(result.doc.type).toBe("doc");
  expect(result.doc.content).toHaveLength(1);
  expect(result.doc.content[0].type).toBe("paragraph");
  expect(textOf(result.doc.content[0])).toBe("");
});

it("[EC-3] an image zone without an uploaded image is dropped from the converted flow content and reported", async () => {
  const { blocksToFlow } = await flowCore();
  const blocks = [
    { id: "body", type: "text", x: 5, y: 5, width: 80, alignment: "left", content: tiptap(plain("Text stays")) },
    { id: "empty-zone", type: "image", x: 10, y: 40, width: 40, height: 20, alt: "Never uploaded" },
  ] as CanvasBlock[];
  const result = blocksToFlow(blocks);
  expect(result.dropped).toEqual(["empty-zone"]);
  const nodes = result.doc.content as Json[];
  expect(nodes.some(node => node.type === "floatImage")).toBe(false);
  expect(nodes.some(node => node.attrs?.blockId === "empty-zone")).toBe(false);
  expect(nodes.map(textOf).join(" ")).toBe("Text stays");
});

it("[EC-4] overlapping blocks at the same top edge keep left-to-right order", async () => {
  const { blocksToFlow } = await flowCore();
  const blocks = [
    { id: "right", type: "text", x: 40, y: 10, width: 55, alignment: "left", content: tiptap(plain("Right words")) },
    { id: "middle", type: "highlight", x: 25, y: 10, width: 50, color: "gold", content: tiptap(plain("Middle words")) },
    { id: "left", type: "text", x: 5, y: 10, width: 50, alignment: "left", content: tiptap(plain("Left words")) },
  ] as CanvasBlock[];
  const nodes = blocksToFlow(blocks).doc.content as Json[];
  expect(nodes.map(node => node.attrs?.blockId)).toEqual(["left", "middle", "right"]);
  expect(nodes.map(textOf)).toEqual(["Left words", "Middle words", "Right words"]);
});
