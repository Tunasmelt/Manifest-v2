"use client";

import type { CanvasFormat, TypographyPreset as ManifestTypographyPreset } from "@manifest/types";
import { useMemo, useEffect, useRef, useCallback } from "react";
import { readerBlockText, type CanvasContent, type CanvasBlock } from "@manifest/types";
import type { ReaderHighlightRow } from "@manifest/db/highlights";
import { canvasFormats } from "@manifest/config/theme";
import { HIGHLIGHT_COLOR_MAP } from "./HighlightPicker";
import { FlowPage } from "./FlowPage";

type Format          = CanvasFormat;
type TypographyPreset = ManifestTypographyPreset;
type Highlight       = ReaderHighlightRow;

type Props = {
  page:              { id: string; content: CanvasContent };
  format:            Format;
  typographyPreset:  TypographyPreset;
  fontSizeOverride?: number;
  highlights?:       Highlight[];
  /** First left page → apply drop cap to first text block */
  dropCap?:          boolean;
  /** map of block_id → comment count, for margin indicators */
  commentCounts?:    Record<string, number>;
  /** Called when user selects text in this page */
  onTextSelect?: (pageId: string, blockId: string, start: number, end: number, text: string, rect: DOMRect) => void;
  /** Called when user clicks an existing highlight mark */
  onHighlightClick?: (highlight: Highlight, rect: DOMRect) => void;
  /** Called when user clicks a comment indicator or "+ comment" button */
  onCommentClick?: ((pageId: string, blockId: string) => void) | undefined;
};

// Typography preset → CSS font-family variable
const PRESET_FONT_FAMILY: Record<NonNullable<TypographyPreset>, string> = {
  novel:    "var(--font-serif)",    // Source Serif 4
  journal:  "var(--font-display)",  // Fraunces
  magazine: "var(--font-magazine)", // Geist
};


export function ReaderCanvas({
  page,
  format,
  typographyPreset,
  fontSizeOverride = 18,
  highlights = [],
  dropCap = false,
  commentCounts = {},
  onTextSelect,
  onHighlightClick,
  onCommentClick,
}: Props) {
  const dims        = canvasFormats[format ?? "portrait"];
  const aspectRatio = dims.width / dims.height;
  const preset      = typographyPreset ?? "novel";
  const fontFamily  = PRESET_FONT_FAMILY[preset];

  // Index highlights by page_id for fast lookup
  const pageHighlights = useMemo(
    () => highlights.filter((h) => h.page_id === page.id),
    [highlights, page.id]
  );

  // Find first text block index (for drop cap)
  const firstTextIdx = useMemo(
    () => page.content.blocks.findIndex((b) => b.type === "text"),
    [page.content.blocks]
  );

  // FEAT-046: a page with flow content shows the editor's markup, split into reader pages.
  if (page.content.flow) {
    return (
      <div style={{ fontFamily, fontSize: `${fontSizeOverride}px`, lineHeight: 1.65, width: "100%", height: "100%" }}>
        <FlowPage page={{ id: page.id, flow: page.content.flow }} onCommentClick={onCommentClick} commentCounts={commentCounts} />
      </div>
    );
  }

  return (
    <div
      className="relative w-full max-h-full overflow-hidden"
      style={{ aspectRatio: String(aspectRatio) }}
    >
      {page.content.blocks.map((block, idx) => (
        <ReaderBlock
          key={block.id}
          block={block}
          fontFamily={fontFamily}
          fontSizeOverride={fontSizeOverride}
          highlights={pageHighlights.filter((highlight) => !highlight.unanchored && (highlight.block_id
            ? highlight.block_id === block.id
            : block.type === "text" && readerBlockText(block.content).slice(highlight.start_offset, highlight.end_offset) === highlight.selected_text))}
          applyDropCap={dropCap && idx === firstTextIdx && block.type === "text"}
          pageId={page.id}
          commentCount={commentCounts[block.id] ?? 0}
          onTextSelect={onTextSelect}
          onHighlightClick={onHighlightClick}
          onCommentClick={onCommentClick}
        />
      ))}

      {page.content.blocks.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center">
          <p style={{ fontSize: 13, opacity: 0.2, fontFamily: "var(--font-sans)" }}>
            Empty page
          </p>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Block router
// ─────────────────────────────────────────────────────────────────────────────

function ReaderBlock({
  block,
  fontFamily,
  fontSizeOverride,
  highlights,
  applyDropCap,
  pageId,
  commentCount,
  onTextSelect,
  onHighlightClick,
  onCommentClick,
}: {
  block:             CanvasBlock;
  fontFamily:        string;
  fontSizeOverride:  number;
  highlights:        Highlight[];
  applyDropCap:      boolean;
  pageId:            string;
  commentCount:      number;
  onTextSelect?:     Props["onTextSelect"];
  onHighlightClick?: Props["onHighlightClick"];
  onCommentClick?:   Props["onCommentClick"];
}) {
  const style: React.CSSProperties = {
    position: "absolute",
    left:     `${block.x}%`,
    top:      `${block.y}%`,
    width:    `${block.width}%`,
  };

  if (block.type === "text") {
    return (
      <ReaderTextBlock
        block={block}
        fontFamily={fontFamily}
        fontSizeOverride={fontSizeOverride}
        highlights={highlights}
        applyDropCap={applyDropCap}
        pageId={pageId}
        commentCount={commentCount}
        style={style}
        onTextSelect={onTextSelect}
        onHighlightClick={onHighlightClick}
        onCommentClick={onCommentClick}
      />
    );
  }

  // Neon image zones carry only storagePath and are read through the same-origin proxy (FEAT-006).
  const imageSrc = block.type === "image"
    ? block.imageUrl ?? (block.storagePath ? `/api/images/${block.storagePath}` : undefined)
    : undefined;
  if (block.type === "image" && imageSrc) {
    return (
      <div className="absolute overflow-hidden" style={{ ...style, height: `${block.height}%` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imageSrc} alt={block.alt ?? ""} className="w-full h-full object-cover" loading="lazy" />
      </div>
    );
  }

  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Text block — renders TipTap JSON + applies highlight marks via DOM
// ─────────────────────────────────────────────────────────────────────────────

function ReaderTextBlock({
  block,
  fontFamily,
  fontSizeOverride,
  highlights,
  applyDropCap,
  pageId,
  commentCount,
  style,
  onTextSelect,
  onHighlightClick,
  onCommentClick,
}: {
  block:             Extract<CanvasBlock, { type: "text" }>;
  fontFamily:        string;
  fontSizeOverride:  number;
  highlights:        Highlight[];
  applyDropCap:      boolean;
  pageId:            string;
  commentCount:      number;
  style:             React.CSSProperties;
  onTextSelect?:     Props["onTextSelect"];
  onHighlightClick?: Props["onHighlightClick"];
  onCommentClick?:   Props["onCommentClick"];
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const html = useMemo(() => tiptapJsonToHtml(block.content), [block.content]);

  // Apply highlight marks to DOM after render
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Remove any previously applied marks (re-apply fresh)
    removeHighlightMarks(container);

    if (highlights.length === 0) return;

    // Sort by start offset to apply in order (reduces DOM offset drift)
    const sorted = [...highlights].sort((a, b) => a.start_offset - b.start_offset);
    for (const h of sorted) {
      applyHighlightToDOM(
        container,
        h.start_offset,
        h.end_offset,
        HIGHLIGHT_COLOR_MAP[h.color],
        h.id
      );
    }
  }, [html, highlights]);

  // Handle text selection
  const handleMouseUp = useCallback(() => {
    if (!onTextSelect || !containerRef.current) return;

    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    if (!containerRef.current.contains(range.startContainer) || !containerRef.current.contains(range.endContainer)) return;

    const offsets = getSelectionOffsets(containerRef.current, range);
    if (!offsets) return;
    const selectedText = (containerRef.current.textContent ?? "").slice(offsets.start, offsets.end);
    if (!selectedText.trim()) return;
    onTextSelect(pageId, block.id, offsets.start, offsets.end, selectedText, range.getBoundingClientRect());
  }, [onTextSelect, pageId, block.id]);

  // Handle click on existing highlight
  const handleClick = useCallback((e: React.MouseEvent) => {
    if (!onHighlightClick) return;
    const target = e.target as HTMLElement;
    const mark = target.closest("mark[data-highlight-id]") as HTMLElement | null;
    if (!mark) return;

    const highlightId = mark.dataset.highlightId;
    const h = highlights.find((x) => x.id === highlightId);
    if (!h) return;

    e.stopPropagation();
    const rect = mark.getBoundingClientRect();
    onHighlightClick(h, rect);
  }, [onHighlightClick, highlights]);

  return (
    <div
      className={["absolute group", applyDropCap ? "reader-dropcap" : ""].join(" ").trim()}
      style={{ ...style }}
    >
      <div
        ref={containerRef}
        style={{
          fontFamily,
          fontSize:   `${fontSizeOverride}px`,
          lineHeight: 1.65,
        }}
        onMouseUp={handleMouseUp}
        onClick={handleClick}
        // eslint-disable-next-line react/no-danger
        dangerouslySetInnerHTML={{ __html: html }}
      />

      {/* Margin comment button — visible on group hover or when count > 0 */}
      {onCommentClick && (
        <button
          onClick={(e) => { e.stopPropagation(); onCommentClick(pageId, block.id); }}
          title={commentCount > 0 ? `${commentCount} comment${commentCount === 1 ? "" : "s"}` : "Add comment"}
          style={{
            position:      "absolute",
            right:         "-28px",
            top:           0,
            width:         20,
            height:        20,
            borderRadius:  99,
            border:        "1px solid rgba(212,162,76,0.35)",
            background:    commentCount > 0 ? "rgba(212,162,76,0.15)" : "rgba(20,17,15,0.70)",
            color:         commentCount > 0 ? "#D4A24C" : "#5C5648",
            fontSize:      9,
            fontFamily:    "var(--font-mono)",
            fontWeight:    600,
            display:       "flex",
            alignItems:    "center",
            justifyContent: "center",
            cursor:        "pointer",
            opacity:       commentCount > 0 ? 1 : 0,
            transition:    "opacity 0.15s",
            lineHeight:    1,
          }}
          className="group-hover:!opacity-100"
        >
          {commentCount > 0 ? commentCount : "+"}
        </button>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Highlight DOM utilities
// ─────────────────────────────────────────────────────────────────────────────

/** Walk all text nodes inside root, returning each with its cumulative start offset. */
function getTextNodesWithOffsets(
  root: HTMLElement
): Array<{ node: Text; start: number }> {
  const result: Array<{ node: Text; start: number }> = [];
  let offset = 0;

  function walk(node: Node): void {
    if (node.nodeType === Node.TEXT_NODE) {
      result.push({ node: node as Text, start: offset });
      offset += (node as Text).length;
    } else {
      node.childNodes.forEach(walk);
    }
  }

  walk(root);
  return result;
}

/** Remove all data-highlight-id marks from root, restoring their text nodes. */
function removeHighlightMarks(root: HTMLElement): void {
  root.querySelectorAll("mark[data-highlight-id]").forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    // Move children out before removing the mark element
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
  });
  // Normalize merges adjacent text nodes created by the unwrapping above
  root.normalize();
}

/** Apply a single highlight mark to [startOffset, endOffset) in root's text. */
function applyHighlightToDOM(
  root: HTMLElement,
  startOffset: number,
  endOffset: number,
  color: string,
  highlightId: string
): void {
  if (startOffset >= endOffset) return;

  const textNodes = getTextNodesWithOffsets(root);
  if (textNodes.length === 0) return;

  let startNode: Text | null   = null;
  let startNodeOffset           = 0;
  let endNode: Text | null     = null;
  let endNodeOffset             = 0;

  for (const { node, start } of textNodes) {
    const nodeEnd = start + node.length;

    if (startNode === null && nodeEnd > startOffset) {
      startNode       = node;
      startNodeOffset = Math.max(0, startOffset - start);
    }
    if (endNode === null && nodeEnd >= endOffset) {
      endNode       = node;
      endNodeOffset = Math.min(node.length, endOffset - start);
    }
    if (startNode && endNode) break;
  }

  if (!startNode || !endNode) return;

  const range = document.createRange();
  try {
    range.setStart(startNode, startNodeOffset);
    range.setEnd(endNode, endNodeOffset);
  } catch {
    return; // Offset out of bounds
  }

  if (range.collapsed) return;

  const mark = document.createElement("mark");
  mark.dataset.highlightId = highlightId;
  mark.style.backgroundColor = `${color}3A`; // ~23% opacity
  mark.style.borderRadius    = "2px";
  mark.style.cursor          = "pointer";

  try {
    // Works when range is within a single element
    range.surroundContents(mark);
  } catch {
    // Range spans element boundaries — extract and re-insert
    try {
      const fragment = range.extractContents();
      mark.appendChild(fragment);
      range.insertNode(mark);
    } catch {
      // Cannot apply — skip silently (DOM may be in unexpected state)
    }
  }
}

/** Compute plain-text character offsets for the current browser selection within container. */
export function getSelectionOffsets(
  container: HTMLElement,
  range: Range
): { start: number; end: number } | null {
  if (!container.contains(range.startContainer)) return null;

  const textNodes = getTextNodesWithOffsets(container);
  let start = -1;
  let end   = -1;

  for (const { node, start: nodeStart } of textNodes) {
    if (node === range.startContainer) start = nodeStart + range.startOffset;
    if (node === range.endContainer)   end   = nodeStart + range.endOffset;
    if (start !== -1 && end !== -1) break;
  }

  if (start === -1 || end === -1 || end <= start) return null;
  return { start, end };
}

// ─────────────────────────────────────────────────────────────────────────────
// TipTap JSON → HTML renderer (safe, whitelist-only)
// ─────────────────────────────────────────────────────────────────────────────

function tiptapJsonToHtml(json: string): string {
  try {
    const doc = JSON.parse(json) as TipTapNode;
    return renderNode(doc);
  } catch {
    return `<p>${escapeHtml(json)}</p>`;
  }
}

type TipTapNode = {
  type:     string;
  text?:    string;
  content?: TipTapNode[];
  marks?:   { type: string; attrs?: Record<string, unknown> }[];
  attrs?:   Record<string, unknown>;
};

const SAFE_TEXT_ALIGNS   = new Set(["left", "center", "right", "justify"]);
const SAFE_HEADING_LEVELS = new Set([1, 2, 3, 4, 5, 6]);

function safeAlign(value: unknown): string {
  const v = String(value ?? "");
  return SAFE_TEXT_ALIGNS.has(v) ? v : "left";
}

function renderNode(node: TipTapNode): string {
  switch (node.type) {
    case "doc":
      return (node.content ?? []).map(renderNode).join("");

    case "paragraph": {
      const align = safeAlign(node.attrs?.textAlign);
      const inner = (node.content ?? []).map(renderNode).join("") || "<br/>";
      return `<p style="text-align:${align};margin:0 0 0.6em">${inner}</p>`;
    }

    case "heading": {
      const rawLevel = (node.attrs?.level as number) ?? 1;
      const level    = SAFE_HEADING_LEVELS.has(rawLevel) ? rawLevel : 1;
      const align    = safeAlign(node.attrs?.textAlign);
      const inner    = (node.content ?? []).map(renderNode).join("");
      return `<h${level} style="text-align:${align};margin:0 0 0.4em;font-family:var(--font-display);font-style:italic">${inner}</h${level}>`;
    }

    case "blockquote": {
      const inner = (node.content ?? []).map(renderNode).join("");
      return `<blockquote class="reader-pull-quote">${inner}</blockquote>`;
    }

    case "bulletList":
      return `<ul style="margin:0 0 0.6em;padding-left:1.4em">${(node.content ?? []).map(renderNode).join("")}</ul>`;

    case "orderedList":
      return `<ol style="margin:0 0 0.6em;padding-left:1.4em">${(node.content ?? []).map(renderNode).join("")}</ol>`;

    case "listItem":
      return `<li style="margin-bottom:0.25em">${(node.content ?? []).map(renderNode).join("")}</li>`;

    case "hardBreak":
      return "<br/>";

    case "text": {
      let text = escapeHtml(node.text ?? "");
      for (const mark of node.marks ?? []) {
        switch (mark.type) {
          case "bold":       text = `<strong>${text}</strong>`;      break;
          case "italic":     text = `<em>${text}</em>`;              break;
          case "underline":  text = `<u>${text}</u>`;                break;
          case "strike":     text = `<s>${text}</s>`;                break;
          case "code":       text = `<code style="font-family:var(--font-mono);font-size:0.88em;background:rgba(255,255,255,0.07);padding:0.1em 0.3em;border-radius:3px">${text}</code>`; break;
        }
      }
      return text;
    }

    default:
      return (node.content ?? []).map(renderNode).join("");
  }
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
