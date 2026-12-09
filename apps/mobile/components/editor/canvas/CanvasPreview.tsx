import { useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, useWindowDimensions } from "react-native";
import { Canvas, Fill, RoundedRect, Image as SkiaImage, Skia, useImage, type SkImage } from "@shopify/react-native-skia";
import { canvasFormats, colors } from "@manifest/config/theme";
import type { CanvasBlock, CanvasFormat } from "@manifest/types";
import { documentImageBytes, mobileMediaUrl } from "@/lib/storage";

// FEAT-006: Neon image zones are private; load the bytes with the Authorization header, then decode them.
function useDocumentImage(storagePath: string | undefined): SkImage | null {
  const [image, setImage] = useState<SkImage | null>(null);
  useEffect(() => {
    let active = true;
    setImage(null);
    if (!storagePath) return;
    documentImageBytes(storagePath).then(
      (bytes) => {
        if (active && bytes) setImage(Skia.Image.MakeImageFromEncoded(Skia.Data.fromBytes(bytes)));
      },
      () => undefined,
    );
    return () => { active = false; };
  }, [storagePath]);
  return image;
}

// ─────────────────────────────────────────────────────────────────────────────
// M8 Phase 1 — static, read-only Skia canvas.
//
// Renders the same `CanvasBlock[]` page-content model the web editor uses,
// at the correct format-locked aspect ratio, with no editing/dragging yet
// (that's phases 2–5 — see IMPLEMENTATION_PLAN.md Milestone 8).
//
// Layering: Skia draws the page background and per-block frames/images —
// it has no text-input capability, so block *content* (text/quote/highlight)
// is rendered as an absolutely-positioned RN <Text> overlay on top of the
// canvas. This mirrors the layering phase 3 (tentap text editing) will need
// anyway, so it isn't throwaway work.
// ─────────────────────────────────────────────────────────────────────────────

const PAGE_MARGIN = 16;

const TYPOGRAPHY_STYLE: Record<string, { fontStyle: "normal" | "italic"; fontWeight: "400" | "500" }> = {
  novel:    { fontStyle: "normal", fontWeight: "400" },
  journal:  { fontStyle: "italic", fontWeight: "400" },
  magazine: { fontStyle: "normal", fontWeight: "500" },
};

type Props = {
  format: CanvasFormat;
  blocks: CanvasBlock[];
  typographyPreset?: string;
  /** Caps the rendered width — defaults to (screen width − 2×margin). */
  maxWidth?: number;
};

export function CanvasPreview({ format, blocks, typographyPreset = "novel", maxWidth }: Props) {
  const { width: screenWidth } = useWindowDimensions();
  const { width: formatW, height: formatH } = canvasFormats[format];

  const canvasWidth  = Math.min(maxWidth ?? screenWidth - PAGE_MARGIN * 2, screenWidth - PAGE_MARGIN * 2);
  const canvasHeight = canvasWidth * (formatH / formatW);

  const typeStyle = TYPOGRAPHY_STYLE[typographyPreset] ?? TYPOGRAPHY_STYLE.novel!;

  return (
    <View style={[styles.wrapper, { width: canvasWidth, height: canvasHeight }]}>
      <Canvas style={StyleSheet.absoluteFill}>
        <Fill color={colors.paper} />
        {blocks
          .filter((b) => b.type === "image")
          .map((block) => (
            <ImageZoneLayer key={block.id} block={block} canvasWidth={canvasWidth} canvasHeight={canvasHeight} />
          ))}
      </Canvas>

      {/* Text/quote/highlight content overlays — see file header for why. */}
      {blocks
        .filter((b) => b.type !== "image")
        .map((block) => (
          <ContentOverlay
            key={block.id}
            block={block}
            canvasWidth={canvasWidth}
            canvasHeight={canvasHeight}
            typeStyle={typeStyle}
          />
        ))}

      {blocks.length === 0 && (
        <View style={styles.emptyState} pointerEvents="none">
          <Text style={styles.emptyStateText}>This page is blank</Text>
        </View>
      )}
    </View>
  );
}

// ── Image zones (Skia layer) ────────────────────────────────────────────────

function ImageZoneLayer({
  block,
  canvasWidth,
  canvasHeight,
}: {
  block: Extract<CanvasBlock, { type: "image" }>;
  canvasWidth: number;
  canvasHeight: number;
}) {
  const legacyUrl = !block.storagePath && block.imageUrl ? mobileMediaUrl(block.imageUrl) : null;
  const legacy = useImage(legacyUrl);
  const stored = useDocumentImage(block.storagePath);
  const image = stored ?? legacy;

  const x = (block.x / 100) * canvasWidth;
  const y = (block.y / 100) * canvasHeight;
  const w = (block.width / 100) * canvasWidth;
  const h = (block.height / 100) * canvasHeight;

  if (image) {
    return <SkiaImage image={image} x={x} y={y} width={w} height={h} fit="cover" />;
  }

  // Placeholder while loading, or when the block has no image yet.
  return (
    <RoundedRect x={x} y={y} width={w} height={h} r={4} color={colors.ink4} style="stroke" strokeWidth={1} />
  );
}

// ── Text / quote / highlight content (RN overlay) ────────────────────────────

const HIGHLIGHT_DOTS: Record<string, string> = {
  gold:  colors.gold,
  ember: colors.ember,
  sage:  colors.sage,
  stone: colors.paperMuted,
};

function ContentOverlay({
  block,
  canvasWidth,
  canvasHeight,
  typeStyle,
}: {
  block: Extract<CanvasBlock, { type: "text" | "quote" | "highlight" }>;
  canvasWidth: number;
  canvasHeight: number;
  typeStyle: { fontStyle: "normal" | "italic"; fontWeight: "400" | "500" };
}) {
  const text = useMemo(() => extractPlainText(block.content), [block.content]);

  const left  = (block.x / 100) * canvasWidth;
  const top   = (block.y / 100) * canvasHeight;
  const width = (block.width / 100) * canvasWidth;

  const isQuote     = block.type === "quote";
  const isHighlight = block.type === "highlight";
  const accentColor = isHighlight ? HIGHLIGHT_DOTS[block.color ?? "gold"] : colors.gold;

  return (
    <View
      style={[
        { position: "absolute", left, top, width },
        isQuote && styles.quoteFrame,
        isHighlight && [styles.highlightFrame, { borderLeftColor: accentColor }],
      ]}
    >
      <Text
        style={[
          styles.blockText,
          { fontStyle: typeStyle.fontStyle, fontWeight: typeStyle.fontWeight },
          isQuote && styles.quoteText,
        ]}
      >
        {text || "…"}
      </Text>
    </View>
  );
}

// ── Shared TipTap-JSON → plain-text extraction ──────────────────────────────
// Same logic as apps/web/components/editor/canvas/Canvas.tsx's extractText /
// the mobile editor's extractTextNode — duplicated rather than imported
// because neither lives in a shared package yet (see M8 scoping note on
// promoting reflow.ts; the same applies here).

function extractPlainText(contentJson: string): string {
  try {
    return collectText(JSON.parse(contentJson)).trim();
  } catch {
    return contentJson;
  }
}

function collectText(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const n = node as { type?: string; text?: string; content?: unknown[] };
  if (n.type === "hardBreak") return "\n";
  if (n.text) return n.text;
  if (Array.isArray(n.content)) {
    const sep = n.type === "paragraph" ? "\n\n" : " ";
    return n.content.map(collectText).join(sep);
  }
  return "";
}

// ── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  wrapper: {
    alignSelf:    "center",
    backgroundColor: colors.paper,
    borderRadius: 2,
    overflow:     "hidden",
    shadowColor:  "#000",
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation:    6,
  },
  emptyState: {
    ...StyleSheet.absoluteFillObject,
    alignItems:     "center",
    justifyContent: "center",
  },
  emptyStateText: {
    color:    "rgba(107,107,107,0.4)",
    fontSize: 13,
  },
  blockText: {
    color:    colors.creamInk,
    fontSize: 15,
    lineHeight: 22,
  },
  quoteFrame: {
    borderLeftWidth: 2,
    borderLeftColor: colors.gold,
    paddingLeft:     12,
  },
  quoteText: {
    fontStyle: "italic",
  },
  highlightFrame: {
    borderLeftWidth: 2,
    paddingLeft:     12,
  },
});
