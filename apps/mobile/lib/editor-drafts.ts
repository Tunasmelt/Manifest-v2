import { PageSchema, type CanvasContent, type Page } from "@manifest/types";
import { z } from "zod";

interface DraftStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

const TextDraftSchema = PageSchema.pick({ id: true }).extend({
  text: z.string(),
  baseUpdatedAt: PageSchema.shape.updatedAt,
});

export type TextDraft = z.infer<typeof TextDraftSchema>;

// Keep edits and acknowledgements ordered even when the editor remounts.
let storageWrites = Promise.resolve();

function draftKey(uid: string, documentId: string): string {
  return `manifest:mobile-page-drafts:${JSON.stringify([uid, documentId])}`;
}

export async function readTextDrafts(storage: DraftStorage, uid: string, documentId: string): Promise<TextDraft[]> {
  await storageWrites;
  const value = await storage.getItem(draftKey(uid, documentId));
  const entries = parseJSON(value);
  if (!Array.isArray(entries)) return [];
  return entries.flatMap((entry) => {
    const result = TextDraftSchema.safeParse(entry);
    return result.success ? [result.data] : [];
  });
}

export function writeTextDrafts(storage: DraftStorage, uid: string, documentId: string, drafts: TextDraft[]): Promise<void> {
  const key = draftKey(uid, documentId);
  const value = drafts.length ? JSON.stringify(drafts) : null;
  const write = storageWrites.then(() => value === null ? storage.removeItem(key) : storage.setItem(key, value));
  storageWrites = write.catch(() => undefined);
  return write;
}

function parseJSON(value: string | null): unknown {
  try {
    return value === null ? null : JSON.parse(value);
  } catch {
    return null;
  }
}

export function textDraftStatus(draft: TextDraft, page?: Pick<Page, "content" | "updatedAt">): "saved" | "ready" | "conflict" {
  if (!page) return "conflict";
  if (getPageText(page.content) === extractTextNode(JSON.parse(plainToTipTap(draft.text)))) return "saved";
  return draft.baseUpdatedAt === page.updatedAt ? "ready" : "conflict";
}

export function extractTextNode(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const { type, text, content } = node as { type?: string; text?: string; content?: unknown[] };
  if (type === "hardBreak") return "\n";
  if (typeof text === "string") return text;
  if (!Array.isArray(content)) return "";
  return content.map(extractTextNode).join(type === "doc" ? "\n\n" : "");
}

export function plainToTipTap(text: string): string {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => {
      const lines = paragraph.split("\n");
      const content: unknown[] = [];
      lines.forEach((line, index) => {
        if (line) content.push({ type: "text", text: line });
        if (index < lines.length - 1) content.push({ type: "hardBreak" });
      });
      return { type: "paragraph", content };
    });

  return JSON.stringify({ type: "doc", content: paragraphs.length ? paragraphs : [{ type: "paragraph" }] });
}

export function getPageText(content: CanvasContent): string {
  const block = content.blocks.find((item) => item.type === "text");
  if (!block) return "";
  try {
    return extractTextNode(JSON.parse(block.content)).trim();
  } catch {
    return block.content; // Legacy plain text.
  }
}

export function buildPageContent(content: CanvasContent, text: string): CanvasContent {
  const existing = content.blocks.find((block) => block.type === "text");
  const nextText = plainToTipTap(text);
  if (existing) {
    return { blocks: content.blocks.map((block) => block === existing ? { ...existing, content: nextText } : block) };
  }
  return { blocks: [{
    id: "mobile-text",
    type: "text",
    content: nextText,
    x: 0, y: 0, width: 100,
    alignment: "left",
  }, ...content.blocks] };
}
