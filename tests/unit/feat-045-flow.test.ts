import { expect, it } from "vitest";
import { CanvasContentSchema, FlowDocSchema } from "../../packages/types/src";

it("FlowDocSchema accepts a paragraph carrying a blockId and rejects a float image narrower than 20 %", () => {
  const paragraph = { type: "paragraph", attrs: { blockId: "b1", textAlign: "justify" }, content: [{ type: "text", text: "Hi" }] };
  expect(FlowDocSchema.safeParse({ type: "doc", content: [paragraph] }).success).toBe(true);
  const narrow = { type: "floatImage", attrs: { storagePath: "document-images/a.png", width: 10, align: "left" } };
  expect(FlowDocSchema.safeParse({ type: "doc", content: [narrow] }).success).toBe(false);
  expect(CanvasContentSchema.safeParse({ blocks: [], flow: { type: "doc", content: [paragraph] } }).success).toBe(true);
});

it("countFlowWords joins marked text inside a paragraph and separates paragraphs, quotes and hard breaks", async () => {
  const { countFlowWords, flowText } = await import("../../packages/core/src/flow");
  const doc = { type: "doc" as const, content: [
    { type: "paragraph" as const, content: [{ type: "text" as const, text: "un" }, { type: "text" as const, text: "broken", marks: [{ type: "bold" as const }] }, { type: "hardBreak" as const }, { type: "text" as const, text: "word" }] },
    { type: "blockquote" as const, content: [{ type: "paragraph" as const, content: [{ type: "text" as const, text: "quoted" }] }, { type: "paragraph" as const, content: [{ type: "text" as const, text: "Ada" }] }] },
    { type: "floatImage" as const, attrs: { storagePath: "document-images/a.png", width: 40, align: "left" as const } },
  ] };
  expect(flowText(doc).match(/\S+/g)).toEqual(["unbroken", "word", "quoted", "Ada"]);
  expect(countFlowWords(doc)).toBe(4);
});

it("blocksToFlow turns a highlight of two paragraphs into one highlightParagraph and a justified text block keeps its alignment", async () => {
  const { blocksToFlow } = await import("../../packages/core/src/flow");
  const tiptap = (...texts: string[]) => JSON.stringify({ type: "doc", content: texts.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })) });
  const { doc, dropped } = blocksToFlow([
    { id: "h", type: "highlight", x: 0, y: 20, width: 50, content: tiptap("one", "two") },
    { id: "t", type: "text", x: 0, y: 10, width: 50, alignment: "justify", content: tiptap("body") },
  ]);
  expect(dropped).toEqual([]);
  expect(doc.content).toEqual([
    { type: "paragraph", attrs: { blockId: "t", textAlign: "justify" }, content: [{ type: "text", text: "body" }] },
    { type: "highlightParagraph", attrs: { blockId: "h", color: "gold" },
      content: [{ type: "text", text: "one" }, { type: "hardBreak" }, { type: "text", text: "two" }] },
  ]);
});

it("paginateFlow splits a lined node across three pages and forces one line onto an empty page", async () => {
  const { paginateFlow } = await import("../../packages/core/src/flow");
  const pages = paginateFlow([
    { index: 0, height: 90, kind: "text" },
    { index: 1, height: 250, kind: "text", lineBottoms: [20, 40, 60, 80, 100, 120, 140, 160, 180, 200, 250] },
  ], 100);
  expect(pages).toEqual([
    { items: [{ index: 0 }] },
    { items: [{ index: 1, toLine: 5 }] },
    { items: [{ index: 1, fromLine: 5, toLine: 10 }] },
    { items: [{ index: 1, fromLine: 10 }] },
  ]);
});

it("countWords counts a page's flow content when present and its blocks otherwise", async () => {
  const { countWords } = await import("../../packages/core/src/reading");
  const flow = { type: "doc" as const, content: [{ type: "paragraph" as const, content: [{ type: "text" as const, text: "three flowing words" }] }] };
  expect(countWords({ blocks: [], flow })).toBe(3);
  expect(countWords({ blocks: [{ type: "text", content: "two words" }] })).toBe(2);
});
