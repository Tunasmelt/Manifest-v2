import { z } from "zod";
import { FlowDocSchema } from "./flow";

export const ContentStateSchema = z.enum(["private", "draft", "public"]);
export type ContentState = z.infer<typeof ContentStateSchema>;

export const CanvasFormatSchema = z.enum(["portrait", "landscape", "square"]);
export type CanvasFormat = z.infer<typeof CanvasFormatSchema>;

export const TypographyPresetSchema = z.enum(["novel", "journal", "magazine"]);
export type TypographyPreset = z.infer<typeof TypographyPresetSchema>;

export const TextBlockSchema = z.object({
  type: z.literal("text"),
  id: z.string(),
  x: z.number(),
  y: z.number(),
  width: z.number(),
  content: z.string(), // TipTap JSON string
  headingLevel: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  alignment: z.enum(["left", "center", "right", "justify"]),
});
export type TextBlock = z.infer<typeof TextBlockSchema>;

export const WrapModeSchema = z.enum(["Inline", "Tight", "Around", "Behind"]);
export type WrapMode = z.infer<typeof WrapModeSchema>;

export const ImageZoneBlockSchema = z.object({
  type: z.literal("image"),
  id: z.string(),
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
  storagePath: z.string().optional(),
  imageUrl: z.string().url().optional(),
  imageWidth: z.number().int().positive().optional(),
  imageHeight: z.number().int().positive().optional(),
  alt: z.string().optional(),
  wrapMode: WrapModeSchema.optional(),
});
export type ImageZoneBlock = z.infer<typeof ImageZoneBlockSchema>;

export const QuoteBlockSchema = z.object({
  type: z.literal("quote"),
  id: z.string(),
  x: z.number(),
  y: z.number(),
  width: z.number(),
  content: z.string(), // TipTap JSON string for the quote body
  attribution: z.string().optional(),
});
export type QuoteBlock = z.infer<typeof QuoteBlockSchema>;

export const HighlightBlockColorSchema = z.enum(["gold", "ember", "sage", "stone"]);
export type HighlightBlockColor = z.infer<typeof HighlightBlockColorSchema>;

export const HighlightBlockSchema = z.object({
  type: z.literal("highlight"),
  id: z.string(),
  x: z.number(),
  y: z.number(),
  width: z.number(),
  content: z.string(), // TipTap JSON string
  color: HighlightBlockColorSchema.optional(),
});
export type HighlightBlock = z.infer<typeof HighlightBlockSchema>;

export const CanvasBlockSchema = z.discriminatedUnion("type", [
  TextBlockSchema,
  ImageZoneBlockSchema,
  QuoteBlockSchema,
  HighlightBlockSchema,
]);
export type CanvasBlock = z.infer<typeof CanvasBlockSchema>;

// FEAT-045: when flow is present it is the page content and blocks is empty.
export const CanvasContentSchema = z.object({
  blocks: z.array(CanvasBlockSchema),
  flow: FlowDocSchema.optional(),
});
export type CanvasContent = z.infer<typeof CanvasContentSchema>;

export const PageSchema = z.object({
  id: z.string().uuid(),
  documentId: z.string().uuid(),
  position: z.number().int().nonnegative(),
  content: CanvasContentSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Page = z.infer<typeof PageSchema>;

export const DocumentSchema = z.object({
  id: z.string().uuid(),
  ownerId: z.string().min(1),
  authorSummary: z.object({
    username: z.string(),
    displayName: z.string(),
    avatarUrl: z.string().url().optional(),
  }).optional(),
  title: z.string(),
  format: CanvasFormatSchema,
  typographyPreset: TypographyPresetSchema,
  contentState: ContentStateSchema,
  collaborators: z.record(z.string(), z.enum(["viewer", "commenter", "editor"])).optional(),
  draftToken: z.string().uuid().optional(),
  scheduledPublishAt: z.string().datetime().optional(),
  publishedAt: z.string().datetime().optional(),
  mood: z.string().optional(),
  excerpt: z.string().optional(),
  bookmarkCount: z.number().int().nonnegative().optional(),
  commentCount: z.number().int().nonnegative().optional(),
  highlightCount: z.number().int().nonnegative().optional(),
  pollVoteCount: z.number().int().nonnegative().optional(),
  wordCount: z.number().int().nonnegative(),
  pageCount: z.number().int().positive(),
  readTimeMinutes: z.number().int().nonnegative().optional(),
  coverImageUrl: z.string().url().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Document = z.infer<typeof DocumentSchema>;
