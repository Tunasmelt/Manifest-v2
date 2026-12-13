import { z } from "zod";

// FEAT-045 flow content: one rich text document per page, with float images from the photo tray.

const BlockIdSchema = z.string().min(1).max(200).optional();

export const FlowTextAlignSchema = z.enum(["left", "center", "right", "justify"]);
export type FlowTextAlign = z.infer<typeof FlowTextAlignSchema>;

export const FlowMarkSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("bold") }),
  z.object({ type: z.literal("italic") }),
  z.object({ type: z.literal("underline") }),
  z.object({ type: z.literal("link"), attrs: z.object({ href: z.string().min(1).max(2048) }).passthrough() }),
]);
export type FlowMark = z.infer<typeof FlowMarkSchema>;

export const FlowInlineSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), text: z.string(), marks: z.array(FlowMarkSchema).optional() }),
  z.object({ type: z.literal("hardBreak") }),
]);
export type FlowInline = z.infer<typeof FlowInlineSchema>;

const TextAttrsSchema = z.object({ blockId: BlockIdSchema, textAlign: FlowTextAlignSchema.optional() });

export const FlowParagraphSchema = z.object({
  type: z.literal("paragraph"),
  attrs: TextAttrsSchema.optional(),
  content: z.array(FlowInlineSchema).optional(),
});

export const FlowHeadingSchema = z.object({
  type: z.literal("heading"),
  attrs: TextAttrsSchema.extend({ level: z.union([z.literal(1), z.literal(2), z.literal(3)]) }),
  content: z.array(FlowInlineSchema).optional(),
});

export const FlowBlockquoteSchema = z.object({
  type: z.literal("blockquote"),
  attrs: z.object({ blockId: BlockIdSchema }).optional(),
  content: z.array(FlowParagraphSchema).min(1),
});

export const FlowHighlightColorSchema = z.enum(["gold", "ember", "sage", "stone"]);

export const FlowHighlightParagraphSchema = z.object({
  type: z.literal("highlightParagraph"),
  attrs: TextAttrsSchema.extend({ color: FlowHighlightColorSchema }),
  content: z.array(FlowInlineSchema).optional(),
});

export const FloatImageAttrsSchema = z.object({
  storagePath: z.string().min(1).max(512),
  width: z.number().min(20).max(100),
  align: z.enum(["left", "right", "center"]),
  alt: z.string().max(500).optional(),
  blockId: BlockIdSchema,
});
export type FloatImageAttrs = z.infer<typeof FloatImageAttrsSchema>;

export const FlowFloatImageSchema = z.object({ type: z.literal("floatImage"), attrs: FloatImageAttrsSchema });

export const FlowNodeSchema = z.discriminatedUnion("type", [
  FlowParagraphSchema,
  FlowHeadingSchema,
  FlowBlockquoteSchema,
  FlowHighlightParagraphSchema,
  FlowFloatImageSchema,
]);
export type FlowNode = z.infer<typeof FlowNodeSchema>;

export const FlowDocSchema = z.object({ type: z.literal("doc"), content: z.array(FlowNodeSchema) });
export type FlowDoc = z.infer<typeof FlowDocSchema>;

/** A photo in a document's photo tray. */
export const TrayPhotoSchema = z.object({
  storagePath: z.string().min(1),
  contentType: z.enum(["image/jpeg", "image/png", "image/gif", "image/webp"]),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  createdAt: z.string().datetime(),
});
export type TrayPhoto = z.infer<typeof TrayPhotoSchema>;
