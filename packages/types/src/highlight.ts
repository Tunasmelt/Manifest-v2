import { z } from "zod";

export const HighlightColorSchema = z.enum(["yellow", "green", "pink", "blue"]);
export type HighlightColor = z.infer<typeof HighlightColorSchema>;

export const HighlightSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  documentId: z.string().uuid(),
  pageId: z.string().uuid(),
  startOffset: z.number().int().nonnegative(),
  endOffset: z.number().int().positive(),
  color: HighlightColorSchema,
  createdAt: z.string().datetime(),
});
export type Highlight = z.infer<typeof HighlightSchema>;
