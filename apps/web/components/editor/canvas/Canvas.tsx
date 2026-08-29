"use client";

import { useRef, useCallback, useEffect, useState } from "react";
import { useEditorStore } from "@manifest/db/stores/editor";
import { TextBlock } from "./TextBlock";
import { ImageZoneBlock } from "./ImageZoneBlock";
import { QuoteBlock } from "./QuoteBlock";
import { HighlightBlock } from "./HighlightBlock";
import { reflowTextBlocks } from "./reflow";
import { AIAssistPanel } from "@/components/editor/AIAssistPanel";
import type {
  CanvasBlock,
  HighlightBlock as THighlightBlock,
  ImageZoneBlock as TImageZoneBlock,
  QuoteBlock as TQuoteBlock,
  TextBlock as TTextBlock,
  TypographyPreset,
  WrapMode,
} from "@manifest/types";
import type { Database } from "@manifest/db/types";
import { canvasFormats } from "@manifest/config/theme";

type Format = Database["public"]["Tables"]["documents"]["Row"]["format"];

const ZOOM_LEVELS = [50, 75, 100, 125, 150] as const;

const DEFAULT_TEXT: Omit<CanvasBlock & { type: "text" }, "id"> = {
  type:      "text",
  x:         5,
  y:         5,
  width:     90,
  content:   JSON.stringify({ type: "doc", content: [{ type: "paragraph" }] }),
  alignment: "left",
};

const DEFAULT_IMAGE: Omit<CanvasBlock & { type: "image" }, "id"> = {
  type:   "image",
  x:      25,
  y:      25,
  width:  50,
  height: 40,
};

const DEFAULT_QUOTE: Omit<CanvasBlock & { type: "quote" }, "id"> = {
  type:    "quote",
  x:       10,
  y:       10,
  width:   80,
  content: JSON.stringify({ type: "doc", content: [{ type: "paragraph" }] }),
};

const DEFAULT_HIGHLIGHT: Omit<CanvasBlock & { type: "highlight" }, "id"> = {
  type:    "highlight",
  x:       10,
  y:       10,
  width:   80,
  content: JSON.stringify({ type: "doc", content: [{ type: "paragraph" }] }),
  color:   "gold",
};

type Props = {
  format:           Format;
  typographyPreset: TypographyPreset;
  documentId:       string;
};

export function Canvas({ format, typographyPreset, documentId }: Props) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(100);
  const [showAI, setShowAI]         = useState(false);

  const {
    pages,
    activePageIndex,
    selectedBlockId,
    addBlock,
    updateBlock,
    removeBlock,
    setSelectedBlockId,
  } = useEditorStore();

  const activePage = pages[activePageIndex] ?? null;
  const blocks     = activePage?.content.blocks ?? [];

  const selectedBlock = blocks.find((b) => b.id === selectedBlockId) ?? null;

  const activePageRef = useRef(activePage);
  activePageRef.current = activePage;

  // ── Zoom helpers ──────────────────────────────────────────────────────────
  function zoomIn() {
    setZoom((z) => {
      const idx = ZOOM_LEVELS.indexOf(z as typeof ZOOM_LEVELS[number]);
      return idx < ZOOM_LEVELS.length - 1 ? ZOOM_LEVELS[idx + 1]! : z;
    });
  }
  function zoomOut() {
    setZoom((z) => {
      const idx = ZOOM_LEVELS.indexOf(z as typeof ZOOM_LEVELS[number]);
      return idx > 0 ? ZOOM_LEVELS[idx - 1]! : z;
    });
  }
  function cycleZoom() {
    setZoom((z) => {
      const idx = ZOOM_LEVELS.indexOf(z as typeof ZOOM_LEVELS[number]);
      return ZOOM_LEVELS[(idx + 1) % ZOOM_LEVELS.length]!;
    });
  }

  // ── Add blocks ────────────────────────────────────────────────────────────
  const handleAddTextBlock = useCallback(() => {
    const page = activePageRef.current;
    if (!page) return;
    const id     = crypto.randomUUID();
    const offset = page.content.blocks.filter((b) => b.type === "text").length * 3;
    addBlock(page.id, { ...DEFAULT_TEXT, id, y: Math.min(DEFAULT_TEXT.y + offset, 60) } as CanvasBlock);
  }, [addBlock]);

  const handleAddImageZone = useCallback(() => {
    const page = activePageRef.current;
    if (!page) return;
    const id     = crypto.randomUUID();
    const offset = page.content.blocks.filter((b) => b.type === "image").length * 4;
    addBlock(page.id, {
      ...DEFAULT_IMAGE,
      id,
      x: Math.min(DEFAULT_IMAGE.x + offset, 45),
      y: Math.min(DEFAULT_IMAGE.y + offset, 45),
    } as CanvasBlock);
  }, [addBlock]);

  const handleAddQuoteBlock = useCallback(() => {
    const page = activePageRef.current;
    if (!page) return;
    const id     = crypto.randomUUID();
    const offset = page.content.blocks.filter((b) => b.type === "quote").length * 4;
    addBlock(page.id, { ...DEFAULT_QUOTE, id, y: Math.min(DEFAULT_QUOTE.y + offset, 60) } as CanvasBlock);
  }, [addBlock]);

  const handleAddHighlightBlock = useCallback(() => {
    const page = activePageRef.current;
    if (!page) return;
    const id     = crypto.randomUUID();
    const offset = page.content.blocks.filter((b) => b.type === "highlight").length * 4;
    addBlock(page.id, { ...DEFAULT_HIGHLIGHT, id, y: Math.min(DEFAULT_HIGHLIGHT.y + offset, 60) } as CanvasBlock);
  }, [addBlock]);

  // ── Keyboard shortcuts ────────────────────────────────────────────────────
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      if (
        target.closest(".ProseMirror") ||
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable
      ) return;

      if (e.key === "Escape") {
        setSelectedBlockId(null);
        setShowAI(false);
        return;
      }

      if ((e.key === "Delete" || e.key === "Backspace") && selectedBlockId && activePageRef.current) {
        e.preventDefault();
        removeBlock(activePageRef.current.id, selectedBlockId);
        return;
      }

      if ((e.key === "t" || e.key === "T") && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault(); handleAddTextBlock(); return;
      }
      if ((e.key === "i" || e.key === "I") && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault(); handleAddImageZone(); return;
      }
      if ((e.key === "q" || e.key === "Q") && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault(); handleAddQuoteBlock(); return;
      }
      if ((e.key === "h" || e.key === "H") && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault(); handleAddHighlightBlock(); return;
      }

      // Zoom shortcuts
      if ((e.key === "=" || e.key === "+") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault(); zoomIn(); return;
      }
      if (e.key === "-" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault(); zoomOut(); return;
      }
      if (e.key === "0" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault(); setZoom(100); return;
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [selectedBlockId, handleAddTextBlock, handleAddImageZone, handleAddQuoteBlock, handleAddHighlightBlock, removeBlock, setSelectedBlockId]);

  // ── Reflow ────────────────────────────────────────────────────────────────
  const prevImageHashRef = useRef<string>("");
  useEffect(() => {
    if (!activePage) return;
    const images = blocks.filter((b) => b.type === "image");
    const imageHash = JSON.stringify(images.map((img) => ({
      id: img.id, x: img.x, y: img.y,
      w: (img as { width: number }).width,
      h: (img as { height: number }).height,
    })));
    if (imageHash === prevImageHashRef.current) return;
    prevImageHashRef.current = imageHash;
    const reflowed = reflowTextBlocks(blocks);
    const changed = reflowed.some((b, i) => {
      const orig = blocks[i];
      return orig && (b.x !== orig.x || (b as { width: number }).width !== (orig as { width: number }).width);
    });
    if (!changed) return;
    reflowed.forEach((b, i) => {
      const orig = blocks[i];
      if (!orig || b.type !== "text") return;
      if (b.x !== orig.x || (b as { width: number }).width !== (orig as { width: number }).width) {
        updateBlock(activePage.id, b.id, { x: b.x, width: (b as { width: number }).width } as unknown as Partial<TTextBlock>);
      }
    });
  }, [blocks, activePage, updateBlock]);

  function handleCanvasClick(e: React.MouseEvent) {
    if (e.target === canvasRef.current) setSelectedBlockId(null);
  }

  const { width: w, height: h } = canvasFormats[format];
  const totalPages               = pages.length;
  const zoomFactor               = zoom / 100;

  // The AI assist panel needs the selected block's TipTap content
  const aiBlockContent = selectedBlock && "content" in selectedBlock
    ? (selectedBlock as { content: string }).content
    : JSON.stringify({ type: "doc", content: [{ type: "paragraph" }] });

  return (
    <div className="flex h-full overflow-hidden" style={{ background: "#14110F" }}>

      {/* ══ Left tool rail (60px) ══════════════════════════════════════════ */}
      <aside
        className="flex flex-col items-center py-3 gap-1 shrink-0"
        style={{ width: 60, background: "#1C1815", borderRight: "1px solid #332C25" }}
      >
        <ToolButton active={false} title="Add text (T)" onClick={handleAddTextBlock}>
          <TypeIcon />
        </ToolButton>
        <ToolButton active={false} title="Add image (I)" onClick={handleAddImageZone}>
          <ImageIcon />
        </ToolButton>

        <div style={{ width: 32, height: 1, background: "#332C25", margin: "4px 0" }} />

        <ToolButton active={false} title="Add quote block (Q)" onClick={handleAddQuoteBlock}>
          <QuoteIcon />
        </ToolButton>
        <ToolButton active={false} title="Add callout block (H)" onClick={handleAddHighlightBlock}>
          <HighlightIcon />
        </ToolButton>

        <div style={{ width: 32, height: 1, background: "#332C25", margin: "4px 0" }} />

        <ToolButton active={format === "portrait"}  title="Portrait format"  onClick={() => {}}>
          <PagePortIcon />
        </ToolButton>
        <ToolButton active={format === "landscape"} title="Landscape format" onClick={() => {}}>
          <PageLandIcon />
        </ToolButton>
        <ToolButton active={format === "square"}    title="Square format"    onClick={() => {}}>
          <PageSqIcon />
        </ToolButton>

        <div style={{ width: 32, height: 1, background: "#332C25", margin: "4px 0" }} />

        <ToolButton active={false} title="Typography" onClick={() => {}}>
          <AaIcon />
        </ToolButton>
        <ToolButton active={showAI} title="AI assist (Claude)" onClick={() => setShowAI((v) => !v)}>
          <SparkleIcon />
        </ToolButton>
      </aside>

      {/* ══ Canvas scroll area ═════════════════════════════════════════════ */}
      <div className="flex-1 flex flex-col overflow-hidden relative">
        <div className="flex-1 overflow-auto canvas-dot-grid dark-scroll">
          <div className="flex items-start justify-center py-10 px-8 min-h-full relative">

            {/* Format chip */}
            <div
              className="absolute top-4 left-4 flex items-center gap-1.5 px-2.5 py-1 rounded-full"
              style={{
                background:    "rgba(255,255,255,0.05)",
                border:        "0.5px solid #332C25",
                color:         "#D4A24C",
                fontFamily:    "var(--font-mono)",
                fontSize:      10,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
              }}
            >
              {canvasFormats[format].label}
            </div>

            {/* Canvas surface */}
            <div
              ref={canvasRef}
              className="relative shrink-0"
              style={{
                background:   "#FAFAF8",
                borderRadius: 2,
                boxShadow:    "0 20px 60px rgba(0,0,0,0.6)",
                width:        `min(calc((100vw - 460px) * ${zoomFactor}), ${860 * zoomFactor}px)`,
                aspectRatio:  `${w} / ${h}`,
                transition:   "width 0.2s ease",
              }}
              onClick={handleCanvasClick}
            >
              {blocks.map((block) => {
                if (block.type === "text") {
                  return (
                    <TextBlock
                      key={block.id}
                      block={block}
                      pageId={activePage!.id}
                      canvasRef={canvasRef}
                      typographyPreset={typographyPreset}
                      isSelected={selectedBlockId === block.id}
                    />
                  );
                }
                if (block.type === "image") {
                  return (
                    <ImageZoneBlock
                      key={block.id}
                      block={block}
                      pageId={activePage!.id}
                      documentId={documentId}
                      canvasRef={canvasRef}
                      isSelected={selectedBlockId === block.id}
                    />
                  );
                }
                if (block.type === "quote") {
                  return (
                    <QuoteBlock
                      key={block.id}
                      block={block}
                      pageId={activePage!.id}
                      canvasRef={canvasRef}
                      isSelected={selectedBlockId === block.id}
                    />
                  );
                }
                if (block.type === "highlight") {
                  return (
                    <HighlightBlock
                      key={block.id}
                      block={block}
                      pageId={activePage!.id}
                      canvasRef={canvasRef}
                      isSelected={selectedBlockId === block.id}
                    />
                  );
                }
                return null;
              })}

              {blocks.length === 0 && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 pointer-events-none">
                  <EmptyIllustration />
                  <p style={{ color: "rgba(107,107,107,0.4)", fontSize: 13, fontFamily: "var(--font-sans)", margin: 0 }}>
                    Use the tool rail to add text or an image
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Status bar */}
        <div
          className="flex items-center justify-between px-4 shrink-0"
          style={{ height: 28, background: "#1C1815", borderTop: "1px solid #332C25" }}
        >
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "#5C5648", letterSpacing: "0.1em" }}>
            P. {activePageIndex + 1} / {totalPages}
          </span>

          {/* Zoom control */}
          <div className="flex items-center gap-1">
            <button
              onClick={zoomOut}
              disabled={zoom <= 50}
              title="Zoom out (⌘−)"
              style={{
                width: 18, height: 18, display: "flex", alignItems: "center", justifyContent: "center",
                background: "none", border: "none", cursor: zoom <= 50 ? "default" : "pointer",
                color: zoom <= 50 ? "#3D352C" : "#5C5648", fontSize: 14, lineHeight: 1, borderRadius: 4,
              }}
              onMouseEnter={(e) => { if (zoom > 50) (e.currentTarget as HTMLElement).style.background = "#26211C"; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = "none"; }}
            >
              −
            </button>

            <button
              onClick={cycleZoom}
              title="Cycle zoom (⌘0 to reset)"
              style={{
                fontFamily:    "var(--font-mono)",
                fontSize:      10,
                color:         "#5C5648",
                letterSpacing: "0.1em",
                minWidth:      36,
                textAlign:     "center",
                background:    "none",
                border:        "none",
                cursor:        "pointer",
                borderRadius:  4,
                padding:       "2px 4px",
              }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = "#26211C"; (e.currentTarget as HTMLElement).style.color = "#C4BBA9"; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = "none"; (e.currentTarget as HTMLElement).style.color = "#5C5648"; }}
            >
              {zoom}%
            </button>

            <button
              onClick={zoomIn}
              disabled={zoom >= 150}
              title="Zoom in (⌘+)"
              style={{
                width: 18, height: 18, display: "flex", alignItems: "center", justifyContent: "center",
                background: "none", border: "none", cursor: zoom >= 150 ? "default" : "pointer",
                color: zoom >= 150 ? "#3D352C" : "#5C5648", fontSize: 14, lineHeight: 1, borderRadius: 4,
              }}
              onMouseEnter={(e) => { if (zoom < 150) (e.currentTarget as HTMLElement).style.background = "#26211C"; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = "none"; }}
            >
              +
            </button>
          </div>
        </div>
      </div>

      {/* ══ Right inspector ════════════════════════════════════════════════ */}
      {selectedBlock && (
        <Inspector
          block={selectedBlock}
          pageId={activePage!.id}
          typographyPreset={typographyPreset}
          totalWords={countWords(blocks)}
          format={format}
        />
      )}

      {/* ══ AI Assist panel ════════════════════════════════════════════════ */}
      <AIAssistPanel
        open={showAI}
        onClose={() => setShowAI(false)}
        blockContent={aiBlockContent}
        onInsert={(json) => {
          if (selectedBlock && activePage) {
            updateBlock(activePage.id, selectedBlock.id, { content: json });
          }
        }}
      />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Inspector Panel
// ─────────────────────────────────────────────────────────────────────────────

function Inspector({
  block,
  pageId,
  typographyPreset,
  totalWords,
  format,
}: {
  block: CanvasBlock;
  pageId: string;
  typographyPreset: TypographyPreset;
  totalWords: number;
  format: string;
}) {
  const { updateBlock, removeBlock, setSelectedBlockId } = useEditorStore();
  const [altText, setAltText] = useState(
    block.type === "image" ? (block.alt ?? "") : ""
  );

  useEffect(() => {
    if (block.type === "image") setAltText(block.alt ?? "");
  }, [block]);

  const WRAP_MODES: WrapMode[] = ["Inline", "Tight", "Around", "Behind"];
  const currentWrap: WrapMode =
    block.type === "image" && block.wrapMode ? block.wrapMode : "Tight";

  const w = (block as { width?: number }).width  ?? 50;
  const h = (block as { height?: number }).height ?? 30;
  const x = block.x;
  const y = block.y;

  const blockLabel =
    block.type === "text"      ? "Text block"     :
    block.type === "image"     ? "Image block"    :
    block.type === "quote"     ? "Quote block"    :
    block.type === "highlight" ? "Callout block"  : "Block";

  function update(field: string, raw: string) {
    const val = Math.max(0, Math.min(100, parseFloat(raw) || 0));
    updateBlock(pageId, block.id, { [field]: val } as unknown as Partial<TTextBlock>);
  }

  function handleDeleteBlock() {
    removeBlock(pageId, block.id);
    setSelectedBlockId(null);
  }

  const etr = Math.max(1, Math.ceil(totalWords / 200));

  return (
    <aside
      className="flex flex-col shrink-0 overflow-y-auto dark-scroll"
      style={{ width: 280, background: "#1C1815", borderLeft: "1px solid #332C25" }}
    >
      <InspectorSection label={blockLabel}>
        <div className="grid grid-cols-2 gap-2">
          <InspectorField label="W" value={w.toFixed(0)} unit="%" onChange={(v) => update("width", v)} />
          <InspectorField label="H" value={h.toFixed(0)} unit="%" onChange={(v) => update("height", v)} readOnly={block.type !== "image"} />
          <InspectorField label="X" value={x.toFixed(0)} unit="%" onChange={(v) => update("x", v)} />
          <InspectorField label="Y" value={y.toFixed(0)} unit="%" onChange={(v) => update("y", v)} />
        </div>
        <button
          onClick={handleDeleteBlock}
          style={{
            marginTop: 12, width: "100%", padding: "6px 0", borderRadius: 8,
            background: "rgba(199,90,58,0.08)", border: "0.5px solid rgba(199,90,58,0.25)",
            color: "#C75A3A", fontFamily: "var(--font-mono)", fontSize: 10,
            letterSpacing: "0.1em", textTransform: "uppercase" as const,
            cursor: "pointer", transition: "background 0.1s",
          }}
          onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.background = "rgba(199,90,58,0.16)")}
          onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.background = "rgba(199,90,58,0.08)")}
        >
          Delete block
        </button>
      </InspectorSection>

      {block.type === "image" && (
        <>
          <InspectorSection label="Alt text">
            <input
              type="text"
              value={altText}
              onChange={(e) => setAltText(e.target.value)}
              onBlur={(e) => {
                updateBlock(pageId, block.id, { alt: altText } as unknown as Partial<TImageZoneBlock>);
                (e.currentTarget as HTMLElement).style.borderColor = "#332C25";
              }}
              onKeyDown={(e) => { if (e.key === "Enter") (e.currentTarget as HTMLElement).blur(); }}
              placeholder="Describe the image…"
              style={{
                width: "100%", background: "#26211C", border: "0.5px solid #332C25",
                borderRadius: 6, padding: "5px 8px", fontFamily: "var(--font-sans)",
                fontSize: 11.5, color: "#C4BBA9", outline: "none",
              }}
              onFocus={(e) => ((e.currentTarget as HTMLElement).style.borderColor = "#D4A24C")}
            />
            <p style={{ fontSize: 9.5, color: "#5C5648", fontFamily: "var(--font-mono)", marginTop: 5, letterSpacing: "0.06em" }}>
              For accessibility and SEO
            </p>
          </InspectorSection>

          <InspectorSection label="Text wrap">
            <div className="grid grid-cols-2 gap-1">
              {WRAP_MODES.map((mode) => (
                <WrapModeButton
                  key={mode}
                  label={mode}
                  active={currentWrap === mode}
                  onClick={() => updateBlock(pageId, block.id, { wrapMode: mode } as Partial<TImageZoneBlock>)}
                />
              ))}
            </div>
            <p style={{ fontSize: 10, color: "#5C5648", fontFamily: "var(--font-mono)", marginTop: 8, letterSpacing: "0.06em" }}>
              Text reflow · {currentWrap}
            </p>
          </InspectorSection>
        </>
      )}

      {block.type === "highlight" && (
        <InspectorSection label="Color">
          <div className="flex gap-2 flex-wrap">
            {(["gold", "ember", "sage", "stone"] as const).map((c) => {
              const DOTS = { gold: "#D4A24C", ember: "#C75A3A", sage: "#7A9472", stone: "#8A8275" };
              const isActive = (block as { color?: string }).color === c;
              return (
                <button
                  key={c}
                  title={c}
                  onClick={() => updateBlock(pageId, block.id, { color: c } as Partial<THighlightBlock>)}
                  style={{
                    width: 20, height: 20, borderRadius: 99,
                    background: DOTS[c],
                    border: isActive ? "2px solid #F2EDE3" : "1px solid transparent",
                    cursor: "pointer", padding: 0,
                  }}
                />
              );
            })}
          </div>
        </InspectorSection>
      )}

      {(block.type === "text" || block.type === "quote") && (
        <InspectorSection label="Typography">
          {[
            { id: "novel",    label: "Source Serif", spec: "16pt · 1.8" },
            { id: "journal",  label: "Fraunces",     spec: "15pt · 1.75" },
            { id: "magazine", label: "Geist",        spec: "16pt · 1.55" },
          ].map((p) => (
            <div
              key={p.id}
              className="flex items-center justify-between rounded-lg px-3 py-2 mb-1"
              style={{
                background: typographyPreset === p.id ? "rgba(212,162,76,0.1)" : "rgba(255,255,255,0.03)",
                border:     typographyPreset === p.id ? "0.5px solid rgba(212,162,76,0.35)" : "0.5px solid transparent",
              }}
            >
              <span style={{ fontSize: 12, color: typographyPreset === p.id ? "#D4A24C" : "#C4BBA9", fontFamily: "var(--font-sans)" }}>
                {p.label}
              </span>
              <span style={{ fontSize: 10, color: "#5C5648", fontFamily: "var(--font-mono)" }}>
                {p.spec}
              </span>
            </div>
          ))}
        </InspectorSection>
      )}

      <InspectorSection label="Page">
        <div className="flex flex-col gap-2">
          <StatRow label="Words"   value={String(totalWords)} />
          <StatRow label="ETR"     value={`${etr} min`} />
          <StatRow label="Format"  value={format.charAt(0).toUpperCase() + format.slice(1)} />
          <StatRow label="Margins" value="5%" />
        </div>
      </InspectorSection>
    </aside>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Inspector sub-components
// ─────────────────────────────────────────────────────────────────────────────

function InspectorSection({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ padding: "16px", borderBottom: "1px solid #332C25" }}>
      <p style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, letterSpacing: "0.18em", textTransform: "uppercase", color: "#5C5648", marginBottom: 10, margin: "0 0 10px" }}>
        {label}
      </p>
      {children}
    </div>
  );
}

function InspectorField({
  label, value, unit, onChange, readOnly = false,
}: {
  label: string; value: string; unit: string;
  onChange: (v: string) => void; readOnly?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);
  function commit() { if (!readOnly) onChange(draft); }
  return (
    <div>
      <label style={{ display: "block", fontFamily: "var(--font-mono)", fontSize: 9, letterSpacing: "0.14em", color: "#5C5648", marginBottom: 4 }}>
        {label}
      </label>
      <div
        className="flex items-center rounded"
        style={{ background: "#26211C", border: "0.5px solid #332C25", padding: "4px 8px" }}
        onFocus={(e) => ((e.currentTarget as HTMLElement).style.borderColor = "#D4A24C")}
        onBlur={(e)  => ((e.currentTarget as HTMLElement).style.borderColor = "#332C25")}
      >
        <input
          type="number"
          value={draft}
          onChange={(e) => { if (!readOnly) setDraft(e.target.value); }}
          onBlur={commit}
          onKeyDown={(e) => { if (e.key === "Enter") { commit(); (e.currentTarget as HTMLElement).blur(); } }}
          readOnly={readOnly}
          min={0} max={100}
          style={{
            flex: 1, background: "transparent", border: "none", outline: "none",
            fontFamily: "var(--font-mono)", fontSize: 11,
            color: readOnly ? "#5C5648" : "#F2EDE3", width: "100%",
          }}
        />
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 9, color: "#5C5648", marginLeft: 2 }}>{unit}</span>
      </div>
    </div>
  );
}

function WrapModeButton({ label, active, onClick }: { label: string; active: boolean; onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: "5px 0", textAlign: "center", borderRadius: 6,
        background: active ? "rgba(212,162,76,0.1)" : "rgba(255,255,255,0.03)",
        border: active ? "0.5px solid rgba(212,162,76,0.35)" : "0.5px solid #332C25",
        color: active ? "#D4A24C" : "#8A8275",
        fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.06em",
        cursor: "pointer", transition: "background 0.1s, color 0.1s",
      }}
    >
      {label}
    </button>
  );
}

function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "#5C5648", letterSpacing: "0.1em" }}>{label}</span>
      <span style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, color: "#C4BBA9", letterSpacing: "0.06em" }}>{value}</span>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Tool rail button
// ─────────────────────────────────────────────────────────────────────────────

function ToolButton({
  children, active, title, onClick,
}: {
  children: React.ReactNode; active: boolean; title: string; onClick: () => void;
}) {
  return (
    <button
      title={title}
      onClick={onClick}
      style={{
        width: 36, height: 36, borderRadius: 8,
        display: "flex", alignItems: "center", justifyContent: "center",
        background: active ? "rgba(212,162,76,0.12)" : "transparent",
        border:     active ? "0.5px solid rgba(212,162,76,0.3)" : "0.5px solid transparent",
        color:      active ? "#D4A24C" : "#5C5648",
        cursor: "pointer", transition: "background 0.1s, color 0.1s, border-color 0.1s",
      }}
      onMouseEnter={(e) => {
        if (!active) {
          (e.currentTarget as HTMLElement).style.background = "#26211C";
          (e.currentTarget as HTMLElement).style.color = "#C4BBA9";
        }
      }}
      onMouseLeave={(e) => {
        if (!active) {
          (e.currentTarget as HTMLElement).style.background = "transparent";
          (e.currentTarget as HTMLElement).style.color = "#5C5648";
        }
      }}
    >
      {children}
    </button>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Utility
// ─────────────────────────────────────────────────────────────────────────────

function countWords(blocks: CanvasBlock[]): number {
  return blocks
    .filter((b) => b.type === "text" || b.type === "quote" || b.type === "highlight")
    .reduce((acc, b) => {
      try {
        const parsed = JSON.parse((b as { content: string }).content || "{}");
        const text = extractText(parsed);
        return acc + text.split(/\s+/).filter(Boolean).length;
      } catch { return acc; }
    }, 0);
}

function extractText(node: { text?: string; content?: unknown[] }): string {
  if (node.text) return node.text;
  if (Array.isArray(node.content)) {
    return (node.content as { text?: string; content?: unknown[] }[]).map(extractText).join(" ");
  }
  return "";
}

// ─────────────────────────────────────────────────────────────────────────────
// SVG icons
// ─────────────────────────────────────────────────────────────────────────────

const S = { stroke: "currentColor", strokeWidth: 1.4, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

function TypeIcon()      { return <svg width="16" height="16" viewBox="0 0 24 24"><path {...S} d="M5 6V4h14v2M9 4v16M9 20h6M15 4v16"/></svg>; }
function ImageIcon()     { return <svg width="16" height="16" viewBox="0 0 24 24"><rect {...S} x="3" y="4" width="18" height="16" rx="2"/><circle {...S} cx="9" cy="10" r="2"/><path {...S} d="m3 18 5-5 5 5 3-3 5 5"/></svg>; }
function QuoteIcon()     { return <svg width="16" height="16" viewBox="0 0 24 24"><path {...S} d="M7 7h3v6H6V9c0-1 .5-2 1-2ZM17 7h3v6h-4V9c0-1 .5-2 1-2Z"/></svg>; }
function HighlightIcon() { return <svg width="16" height="16" viewBox="0 0 24 24"><path {...S} d="m9 11 4 4-3 3H5l-1-1 5-6Z"/><path {...S} d="m13 7 4 4-4 4-4-4 4-4ZM18 2l4 4-3 3-4-4 3-3Z"/></svg>; }
function PagePortIcon()  { return <svg width="16" height="16" viewBox="0 0 24 24"><rect {...S} x="6" y="3" width="12" height="18" rx="1"/><path {...S} d="M9 8h6M9 12h6M9 16h4"/></svg>; }
function PageLandIcon()  { return <svg width="16" height="16" viewBox="0 0 24 24"><rect {...S} x="3" y="6" width="18" height="12" rx="1"/><path {...S} d="M6 10h12M6 14h8"/></svg>; }
function PageSqIcon()    { return <svg width="16" height="16" viewBox="0 0 24 24"><rect {...S} x="5" y="5" width="14" height="14" rx="1"/><path {...S} d="M8 10h8M8 14h6"/></svg>; }
function AaIcon()        { return <svg width="16" height="16" viewBox="0 0 24 24"><path {...S} d="M3 18 7 8l4 10M4.5 14h5"/><path {...S} d="m13 18 4-8 4 8M14 16h6"/></svg>; }
function SparkleIcon()   { return <svg width="16" height="16" viewBox="0 0 24 24"><path {...S} d="M12 3v6M12 15v6M3 12h6M15 12h6M6 6l3.5 3.5M14.5 14.5 18 18M18 6l-3.5 3.5M9.5 14.5 6 18"/></svg>; }

function EmptyIllustration() {
  return (
    <svg width="56" height="56" viewBox="0 0 56 56" fill="none" style={{ color: "rgba(107,107,107,0.2)" }}>
      <rect x="8" y="10" width="40" height="4" rx="2" fill="currentColor"/>
      <rect x="8" y="20" width="34" height="3" rx="1.5" fill="currentColor"/>
      <rect x="8" y="27" width="36" height="3" rx="1.5" fill="currentColor"/>
      <rect x="8" y="34" width="28" height="3" rx="1.5" fill="currentColor"/>
      <rect x="8" y="41" width="20" height="3" rx="1.5" fill="currentColor"/>
    </svg>
  );
}
