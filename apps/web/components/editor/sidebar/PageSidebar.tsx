"use client";

import { useRef, useState } from "react";
import { useEditorStore } from "@manifest/db/stores/editor";
import { savePageContent, deletePage, reorderPagePositions } from "@/lib/actions/documents";
import type { Database } from "@manifest/db/types";
import type { CanvasContent } from "@manifest/types";

type Format = Database["public"]["Tables"]["documents"]["Row"]["format"];

const ASPECT: Record<Format, string> = {
  portrait:  "aspect-[794/1123]",
  landscape: "aspect-[16/9]",
  square:    "aspect-square",
};

type Props = {
  format: Format;
  documentId: string;
};

export function PageSidebar({ format, documentId }: Props) {
  const {
    pages,
    activePageIndex,
    setActivePageIndex,
    addPage,
    removePage,
    reorderPages,
  } = useEditorStore();

  // ── Drag-to-reorder state ─────────────────────────────────────────────────
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const dragOverRef = useRef<number | null>(null);

  function handleDragStart(e: React.DragEvent, index: number) {
    setDragIndex(index);
    e.dataTransfer.effectAllowed = "move";
  }

  function handleDragOver(e: React.DragEvent, index: number) {
    e.preventDefault();
    dragOverRef.current = index;
  }

  async function handleDrop() {
    const from = dragIndex;
    const to = dragOverRef.current;
    setDragIndex(null);
    dragOverRef.current = null;

    if (from === null || to === null || from === to) return;

    // 1. Update store immediately (optimistic)
    reorderPages(from, to);

    // 2. Persist new order to DB using the post-reorder page IDs
    // We need the new order — reorderPages already mutated the store, so read it after
    // Use a setTimeout(0) to ensure we read after the Zustand update has committed
    setTimeout(async () => {
      const { pages: currentPages } = useEditorStore.getState();
      const orderedIds = currentPages.map((p) => p.id);
      await reorderPagePositions(documentId, orderedIds);
    }, 0);
  }

  // ── Add a new blank page ──────────────────────────────────────────────────
  async function handleAddPage() {
    const id = crypto.randomUUID();
    const position = pages.length;
    const content: CanvasContent = { blocks: [] };

    // Persist to DB first (creates the row with correct position), then add to store.
    await savePageContent(id, content, 0, documentId, position);

    addPage({ id, position, content });
  }

  // ── Remove page ───────────────────────────────────────────────────────────
  async function handleRemovePage(e: React.MouseEvent, pageId: string) {
    e.stopPropagation();
    if (pages.length <= 1) return; // always keep at least one page

    // Optimistic: remove from store immediately
    removePage(pageId);

    // Persist deletion
    const result = await deletePage(pageId, documentId);
    if (result.error) {
      console.error("[PageSidebar] deletePage failed:", result.error);
      // Note: we don't restore the page in the store on error — the user has
      // already navigated away from it. On next reload the page would reappear.
      // A more robust solution would use optimistic rollback, but the UX cost
      // here is low (stale page reappears only if the user refreshes).
    }
  }

  return (
    <aside
      className="shrink-0 flex flex-col overflow-hidden dark-scroll"
      style={{ width: 144, background: "#1C1815", borderRight: "1px solid #332C25" }}
    >
      {/* Header */}
      <div
        className="px-3 py-2.5 flex items-center justify-between shrink-0"
        style={{ borderBottom: "1px solid #332C25" }}
      >
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, letterSpacing: "0.18em", textTransform: "uppercase", color: "#5C5648" }}>
          Pages
        </span>
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "#5C5648" }}>{pages.length}</span>
      </div>

      {/* Thumbnails */}
      <div className="flex-1 overflow-y-auto py-2 px-2 flex flex-col gap-2 dark-scroll">
        {pages.map((page, index) => {
          const isActive  = index === activePageIndex;
          const isDragging = dragIndex === index;

          return (
            <div
              key={page.id}
              draggable
              onDragStart={(e) => handleDragStart(e, index)}
              onDragOver={(e) => handleDragOver(e, index)}
              onDrop={handleDrop}
              onDragEnd={() => setDragIndex(null)}
              className="group relative rounded cursor-pointer select-none transition-all"
              style={{
                outline:  isActive ? "1.5px solid #D4A24C" : "1px solid #332C25",
                opacity:  isDragging ? 0.4 : 1,
              }}
              onClick={() => setActivePageIndex(index)}
            >
              {/* Thumbnail frame */}
              <div
                className={["w-full overflow-hidden rounded", ASPECT[format]].join(" ")}
                style={{ background: "#F2EDE3" }}
              >
                <ThumbnailPreview page={page} />
              </div>

              {/* Page number badge */}
              <div
                className="absolute bottom-1 left-1 px-1 rounded leading-tight"
                style={{
                  fontSize:    9,
                  fontFamily:  "var(--font-mono)",
                  fontWeight:  500,
                  background:  isActive ? "#D4A24C" : "rgba(20,17,15,0.6)",
                  color:       isActive ? "#14110F" : "#C4BBA9",
                }}
              >
                {index + 1}
              </div>

              {/* Delete button */}
              {pages.length > 1 && (
                <button
                  className="absolute top-1 right-1 w-5 h-5 rounded flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                  style={{ background: "rgba(20,17,15,0.8)", color: "#C4BBA9", fontSize: 10, border: "none", cursor: "pointer" }}
                  onClick={(e) => handleRemovePage(e, page.id)}
                  title="Delete page"
                >
                  ✕
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Add page button */}
      <div className="p-2 shrink-0" style={{ borderTop: "1px solid #332C25" }}>
        <button
          onClick={handleAddPage}
          className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg transition-colors"
          style={{
            fontFamily: "var(--font-mono)",
            fontSize:   10,
            color:      "#5C5648",
            background: "transparent",
            border:     "none",
            cursor:     "pointer",
            letterSpacing: "0.06em",
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLElement).style.background = "#26211C";
            (e.currentTarget as HTMLElement).style.color = "#C4BBA9";
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLElement).style.background = "transparent";
            (e.currentTarget as HTMLElement).style.color = "#5C5648";
          }}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path d="M6 1v10M1 6h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
          </svg>
          Add page
        </button>
      </div>
    </aside>
  );
}

// ── Minimal thumbnail — shows block silhouettes ───────────────────────────────

function ThumbnailPreview({ page }: { page: { content: CanvasContent } }) {
  const blocks = page.content.blocks;
  if (blocks.length === 0) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <div className="w-3/4 space-y-1">
          <div className="h-1 bg-muted/15 rounded-full w-full" />
          <div className="h-1 bg-muted/10 rounded-full w-4/5" />
          <div className="h-1 bg-muted/10 rounded-full w-5/6" />
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full">
      {blocks.map((block) => {
        if (block.type === "text") {
          return (
            <div
              key={block.id}
              className="absolute"
              style={{
                left: `${block.x}%`,
                top: `${block.y}%`,
                width: `${block.width}%`,
              }}
            >
              <div className="h-0.5 rounded-full mb-0.5 w-full" style={{ background: "rgba(20,17,15,0.25)" }} />
              <div className="h-0.5 rounded-full mb-0.5 w-4/5" style={{ background: "rgba(20,17,15,0.15)" }} />
              <div className="h-0.5 rounded-full w-5/6" style={{ background: "rgba(20,17,15,0.15)" }} />
            </div>
          );
        }
        if (block.type === "image") {
          return (
            <div
              key={block.id}
              className="absolute bg-muted/15 rounded-[1px]"
              style={{
                left: `${block.x}%`,
                top: `${block.y}%`,
                width: `${block.width}%`,
                height: `${block.height}%`,
              }}
            />
          );
        }
        return null;
      })}
    </div>
  );
}
