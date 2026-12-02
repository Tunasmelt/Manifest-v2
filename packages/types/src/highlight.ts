import { z } from "zod";

export const HighlightColorSchema = z.enum(["yellow", "green", "pink", "blue"]);
export type HighlightColor = z.infer<typeof HighlightColorSchema>;

export const HighlightSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().min(1),
  documentId: z.string().uuid(),
  pageId: z.string().uuid(),
  blockId: z.string().min(1).optional(),
  quote: z.string().min(1).optional(),
  startOffset: z.number().int().nonnegative(),
  endOffset: z.number().int().positive(),
  color: HighlightColorSchema,
  createdAt: z.string().datetime(),
});
export type Highlight = z.infer<typeof HighlightSchema>;

export type HighlightInput = Omit<Highlight, "id" | "userId" | "createdAt" | "blockId" | "quote"> & {
  blockId: string;
  quote: string;
};

export type ReaderHighlight = Highlight & {
  anchor: { startOffset: number; endOffset: number } | null;
};

/** The same UTF-16 text offsets as a DOM walk over the rendered block's text nodes. */
export function readerBlockText(content: string): string {
  const collect = (value: unknown): string => {
    if (!value || typeof value !== "object") return "";
    const node = value as { type?: unknown; text?: unknown; content?: unknown };
    if (node.type === "text" && typeof node.text === "string") return node.text;
    return Array.isArray(node.content) ? node.content.map(collect).join("") : "";
  };
  try {
    return collect(JSON.parse(content)).replace(/\r\n?/g, "\n");
  } catch {
    return content.replace(/\r\n?/g, "\n");
  }
}
