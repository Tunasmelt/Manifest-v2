// FEAT-045 flow content: conversion from blocks, word count and page overflow.
// Structural types mirror packages/types/src/flow.ts; packages/core depends on zod only (COMP-01).

type TextAlign = "left" | "center" | "right" | "justify";
type HighlightColor = "gold" | "ember" | "sage" | "stone";

export type FlowMarkValue =
  | { type: "bold" } | { type: "italic" } | { type: "underline" }
  | { type: "link"; attrs: { href: string; [key: string]: unknown } };
export type FlowInlineValue = { type: "text"; text: string; marks?: FlowMarkValue[] } | { type: "hardBreak" };
type TextAttrs = { blockId?: string; textAlign?: TextAlign };
export type FlowParagraphValue = { type: "paragraph"; attrs?: TextAttrs; content?: FlowInlineValue[] };
export type FlowNodeValue =
  | FlowParagraphValue
  | { type: "heading"; attrs: TextAttrs & { level: 1 | 2 | 3 }; content?: FlowInlineValue[] }
  | { type: "blockquote"; attrs?: { blockId?: string }; content: FlowParagraphValue[] }
  | { type: "highlightParagraph"; attrs: TextAttrs & { color: HighlightColor }; content?: FlowInlineValue[] }
  | { type: "floatImage"; attrs: { storagePath: string; width: number; align: "left" | "right" | "center"; alt?: string; blockId?: string } };
export type FlowDocValue = { type: "doc"; content: FlowNodeValue[] };

interface TextNode { type: string; text?: unknown; content?: unknown }

function nodeText(node: unknown): string {
  if (node === null || typeof node !== "object") return "";
  const { type, text, content } = node as TextNode;
  if (type === "text" && typeof text === "string") return text;
  if (type === "hardBreak") return " ";
  if (!Array.isArray(content)) return "";
  // Marks may split one word across adjacent text nodes of the same paragraph.
  const inline = type === "paragraph" || type === "heading" || type === "highlightParagraph";
  return content.map(nodeText).join(inline ? "" : " ");
}

/** The plain text of flow content; float images add no text. */
export function flowText(doc: { content: readonly unknown[] }): string {
  return doc.content.map(nodeText).join(" ");
}

export function countFlowWords(doc: { content: readonly unknown[] }): number {
  return flowText(doc).match(/\S+/g)?.length ?? 0;
}

/** The text of each top-level node of flow content, in order; float images and empty nodes give none (FEAT-048). */
export function flowParagraphs(doc: { content: readonly unknown[] }): string[] {
  return doc.content.map((node) => nodeText(node).trim()).filter((text) => text.length > 0);
}

interface Placed { id: string; x: number; y: number; width: number }
/** The block shapes blocksToFlow reads; CanvasBlock from packages/types satisfies it. */
export type FlowSourceBlock =
  | Placed & { type: "text"; content: string; headingLevel?: 1 | 2 | 3; alignment: TextAlign }
  | Placed & { type: "image"; height: number; storagePath?: string; alt?: string }
  | Placed & { type: "quote"; content: string; attribution?: string }
  | Placed & { type: "highlight"; content: string; color?: HighlightColor };

const MARKS = new Set(["bold", "italic", "underline", "link"]);

function inlineOf(node: unknown): FlowInlineValue[] {
  if (node === null || typeof node !== "object") return [];
  const { type, text, marks, content } = node as TextNode & { marks?: unknown };
  if (type === "hardBreak") return [{ type: "hardBreak" }];
  if (type === "text") {
    if (typeof text !== "string" || !text) return [];
    const kept = (Array.isArray(marks) ? marks : []).filter((mark): mark is FlowMarkValue =>
      !!mark && typeof mark === "object" && MARKS.has((mark as { type?: unknown }).type as string) &&
      ((mark as { type: string }).type !== "link" || typeof (mark as { attrs?: { href?: unknown } }).attrs?.href === "string"));
    return [kept.length ? { type: "text", text, marks: kept } : { type: "text", text }];
  }
  return Array.isArray(content) ? content.flatMap(inlineOf) : [];
}

// Each paragraph-like node of a TipTap document becomes one run of inline content; containers are flattened.
function paragraphsOf(node: unknown): FlowInlineValue[][] {
  if (node === null || typeof node !== "object") return [];
  const { type, content } = node as TextNode;
  if (type === "paragraph" || type === "heading" || type === "codeBlock") return [inlineOf(node)];
  if (type === "text" || type === "hardBreak") return [inlineOf(node)];
  return Array.isArray(content) ? content.flatMap(paragraphsOf) : [];
}

function tiptapParagraphs(content: string): FlowInlineValue[][] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    // Older editor data can contain plain text, as in countWords.
    parsed = content ? { type: "paragraph", content: [{ type: "text", text: content }] } : null;
  }
  return paragraphsOf(parsed);
}

const withContent = <T extends object>(node: T, inline: FlowInlineValue[]) => inline.length ? { ...node, content: inline } : node;

function floatAlign(block: { x: number; width: number }): "left" | "right" | "center" {
  if (block.width > 70) return "center";
  const centre = block.x + block.width / 2;
  return centre < 50 ? "left" : centre > 50 ? "right" : "center";
}

/** Convert a page's blocks to flow content in reading order: top to bottom, then left to right. */
export function blocksToFlow(blocks: readonly FlowSourceBlock[]): { doc: FlowDocValue; dropped: string[] } {
  const ordered = [...blocks].sort((a, b) => a.y - b.y || a.x - b.x);
  const content: FlowNodeValue[] = [];
  const dropped: string[] = [];
  for (const block of ordered) {
    const blockId = block.id;
    if (block.type === "image") {
      if (!block.storagePath) { dropped.push(blockId); continue; }
      content.push({ type: "floatImage", attrs: {
        storagePath: block.storagePath, width: Math.min(100, Math.max(20, block.width)), align: floatAlign(block),
        ...(block.alt !== undefined ? { alt: block.alt } : {}), blockId,
      } });
      continue;
    }
    const paragraphs = tiptapParagraphs(block.content);
    if (block.type === "text") {
      const runs = paragraphs.length ? paragraphs : [[]];
      for (const inline of runs) {
        content.push(block.headingLevel
          ? withContent({ type: "heading" as const, attrs: { blockId, level: block.headingLevel, textAlign: block.alignment } }, inline)
          : withContent({ type: "paragraph" as const, attrs: { blockId, textAlign: block.alignment } }, inline));
      }
    } else if (block.type === "quote") {
      const attribution = block.attribution?.trim();
      const runs = [...paragraphs, ...(attribution ? [[{ type: "text" as const, text: attribution }]] : [])];
      content.push({ type: "blockquote", attrs: { blockId },
        content: (runs.length ? runs : [[]]).map((inline) => withContent({ type: "paragraph" as const }, inline)) });
    } else {
      const inline = paragraphs.flatMap((run, index) => index ? [{ type: "hardBreak" as const }, ...run] : run);
      content.push(withContent({ type: "highlightParagraph" as const, attrs: { blockId, color: block.color ?? "gold" } }, inline));
    }
  }
  if (!content.length) content.push({ type: "paragraph" });
  return { doc: { type: "doc", content }, dropped };
}

/** A measured top-level node; lineBottoms are line box bottoms measured from the node's top. */
export interface FlowMeasure { index: number; height: number; kind: "text" | "image"; lineBottoms?: number[] }
/** One page of flow content; an item without fromLine/toLine is the whole node, lines are a slice [fromLine, toLine). */
export interface FlowPageSplit { items: { index: number; fromLine?: number; toLine?: number }[] }

/**
 * Split flow content across pages (page overflow). Whole nodes go on a page while they fit; a node with line boxes
 * splits after the last whole line that fits; a node without them moves whole, alone on a page when taller than one.
 * Float images travel with the node that follows them.
 */
export function paginateFlow(nodes: readonly FlowMeasure[], pageHeight: number): FlowPageSplit[] {
  const pages: FlowPageSplit[] = [{ items: [] }];
  let used = 0;
  const current = () => pages[pages.length - 1]!;
  const nextPage = () => {
    if (!current().items.length) return;
    pages.push({ items: [] });
    used = 0;
  };
  const place = (node: FlowMeasure) => {
    if (used + node.height > pageHeight) nextPage();
    current().items.push({ index: node.index });
    used += node.height;
  };

  for (let start = 0; start < nodes.length;) {
    // A group is any float images plus the node that follows them.
    let end = start;
    while (end < nodes.length - 1 && nodes[end]!.kind === "image") end++;
    const group = nodes.slice(start, end + 1);
    start = end + 1;
    const last = group[group.length - 1]!;
    const text = last.kind === "text" ? last : undefined;
    const images = text ? group.slice(0, -1) : group;
    const imageHeight = images.reduce((sum, node) => sum + node.height, 0);
    const total = imageHeight + (text?.height ?? 0);
    const lines = text?.lineBottoms?.length ? text.lineBottoms : undefined;

    if (used + total <= pageHeight) {
      for (const node of group) current().items.push({ index: node.index });
      used += total;
      continue;
    }
    if (!(lines && used + imageHeight + lines[0]! <= pageHeight)) nextPage();
    if (used + total <= pageHeight) {
      for (const node of group) current().items.push({ index: node.index });
      used += total;
      continue;
    }
    for (const image of images) place(image);
    if (!text) continue;
    if (!lines) { place(text); continue; }

    let from = 0;
    let offset = 0;
    for (;;) {
      let to = from;
      while (to < lines.length && lines[to]! - offset <= pageHeight - used) to++;
      if (to === from) {
        if (current().items.length) { nextPage(); continue; }
        to = from + 1; // A line taller than a page still has to go somewhere.
      }
      const slice = from ? { index: text.index, fromLine: from } : { index: text.index };
      if (to === lines.length) {
        current().items.push(slice);
        used += text.height - offset;
        break;
      }
      current().items.push({ ...slice, toLine: to });
      offset = lines[to - 1]!;
      from = to;
      nextPage();
    }
  }
  return pages.filter((page) => page.items.length);
}
