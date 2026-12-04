"use client";

import type { CanvasFormat, Page } from "@manifest/types";
import { useRef, useState } from "react";
import { useEditorStore } from "@manifest/db/stores/editor";
import { appendDocumentPage, deletePage, reorderPagePositions } from "@/lib/actions/documents";
import type { CanvasContent } from "@manifest/types";

type Format = CanvasFormat;

const ASPECT: Record<Format, string> = {
  portrait:  "aspect-[794/1123]",
  landscape: "aspect-[16/9]",
  square:    "aspect-square",
};

type Props = {
  format: Format;
  documentId: string;
  preview?: boolean;
};

export function PageSidebar({ format, documentId, preview = false }: Props) {
  const {
    pages,
    activePageIndex,
    setActivePageIndex,
    setSelectedBlockId,
    addPage,
    removePage,
    reorderPages,
  } = useEditorStore();

  // ── Drag-to-reorder state ─────────────────────────────────────────────────
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const dragOverRef = useRef<number | null>(null);
  const busy = useRef(false);
  const [changingPages, setChangingPages] = useState(false);
  const [error, setError] = useState<string>();

  function handleDragStart(e: React.DragEvent, index: number) {
    setDragIndex(index);
    dragOverRef.current = null;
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

    if (from !== null && to !== null) await movePage(from, to);
  }

  async function movePage(from: number, to: number) {
    if (from === to || to < 0 || to >= pages.length) return;
    const orderedIds = pages.map((page) => page.id);
    const [moved] = orderedIds.splice(from, 1);
    if (!moved) return;
    orderedIds.splice(to, 0, moved);
    await changePages(async () => {
      const result = await reorderPagePositions(documentId, orderedIds);
      if (result.error) return result.error;
      if (!preview) {
        reorderPages(from, to);
        return;
      }
      const pageIds = result.pageIds;
      if (!pageIds) return "Couldn't move pages. Try again.";
      useEditorStore.setState((state) => {
        if (state.documentId !== documentId) return state;
        const activeId = state.pages[state.activePageIndex]?.id;
        const localPages = new Map(state.pages.map((page) => [page.id, page]));
        // Keep current edits and revisions, including saves that completed while moving pages.
        return {
          pages: pageIds.map((id, position) => ({ ...localPages.get(id)!, position })),
          activePageIndex: Math.max(0, pageIds.findIndex((id) => id === activeId)),
        };
      });
    });
  }

  // ── Add a new blank page ──────────────────────────────────────────────────
  async function handleAddPage() {
    await changePages(async () => {
      const result = await appendDocumentPage(documentId, pages.length);
      if (!result.page) return result.error ?? "Couldn't add page.";
      const { documentId: openDocument, pages: openPages } = useEditorStore.getState();
      const page = result.page;
      if (openDocument === documentId && !openPages.some(({ id }) => id === page.id)) {
        addPage(page);
        setSelectedBlockId(null);
      }
    });
  }

  // ── Remove page ───────────────────────────────────────────────────────────
  async function handleRemovePage(pageId: string) {
    if (pages.length <= 1 || busy.current) return;
    if (preview && !window.confirm("Delete this page? It will be permanently deleted.")) return;

    await changePages(async () => {
      const page = useEditorStore.getState().pages.find((item) => item.id === pageId);
      if (!page) return "Page not found.";
      const result = await deletePage(pageId, documentId, page.updatedAt);
      if (result.error) return result.error;
      if (!preview) {
        removePage(pageId);
        return;
      }
      const remaining = result.pages;
      if (!remaining?.length) return "Couldn't delete the page. Reopen the document.";
      useEditorStore.setState((state) => {
        if (state.documentId !== documentId) return state;
        const activeId = state.pages[state.activePageIndex]?.id;
        const localPages = new Map(state.pages.map((page) => [page.id, page]));
        const activeIndex = remaining.findIndex(({ id }) => id === activeId);
        return {
          pages: remaining.map((page) => ({ ...(localPages.get(page.id) ?? page), position: page.position })),
          activePageIndex: activeIndex < 0 ? Math.min(state.activePageIndex, remaining.length - 1) : activeIndex,
          selectedBlockId: activeIndex < 0 ? null : state.selectedBlockId,
        };
      });
    });
  }

  async function changePages(change: () => Promise<string | void>) {
    if (busy.current) return;
    busy.current = true;
    setChangingPages(true);
    setError(undefined);
    try {
      const message = await change();
      if (message) setError(message);
    } catch {
      setError("Couldn't update pages. Try again.");
    } finally {
      busy.current = false;
      setChangingPages(false);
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
              draggable={!changingPages}
              onDragStart={(e) => handleDragStart(e, index)}
              onDragOver={(e) => handleDragOver(e, index)}
              onDrop={handleDrop}
              onDragEnd={() => setDragIndex(null)}
              className="group relative rounded cursor-pointer select-none transition-all"
              style={{
                outline:  isActive ? "1.5px solid #D4A24C" : "1px solid #332C25",
                opacity:  isDragging ? 0.4 : 1,
              }}
            >
              <button
                type="button"
                className="relative"
                aria-label={`Page ${index + 1}`}
                aria-current={isActive ? "page" : undefined}
                onClick={() => setActivePageIndex(index)}
                style={{ display: "block", width: "100%", border: 0, padding: 0, background: "transparent", cursor: "pointer" }}
              >
                <span
                  className={["block w-full overflow-hidden rounded", ASPECT[format]].join(" ")}
                  style={{ background: "#F2EDE3" }}
                >
                  <ThumbnailPreview page={page} />
                </span>
                <span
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
                </span>
              </button>

              {/* Delete button */}
              {!preview && pages.length > 1 && (
                <button
                  className="absolute top-1 right-1 w-5 h-5 rounded flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                  style={{ background: "rgba(20,17,15,0.8)", color: "#C4BBA9", fontSize: 10, border: "none", cursor: "pointer" }}
                  onClick={(e) => { e.stopPropagation(); void handleRemovePage(page.id); }}
                  title="Delete page"
                >
                  ✕
                </button>
              )}
              {preview && pages.length > 1 && (
                <div className="flex justify-center gap-2 py-1">
                  <button type="button" aria-label={`Move page ${index + 1} earlier`}
                    className="h-7 w-9 rounded text-sm text-[#C4BBA9] hover:bg-[#332C25] disabled:opacity-30"
                    disabled={changingPages || index === 0} onClick={() => void movePage(index, index - 1)}>
                    ↑
                  </button>
                  <button type="button" aria-label={`Move page ${index + 1} later`}
                    className="h-7 w-9 rounded text-sm text-[#C4BBA9] hover:bg-[#332C25] disabled:opacity-30"
                    disabled={changingPages || index === pages.length - 1} onClick={() => void movePage(index, index + 1)}>
                    ↓
                  </button>
                  <button type="button" aria-label={`Delete page ${index + 1}`}
                    className="h-7 w-9 rounded text-sm text-[#C4BBA9] hover:bg-[#332C25] disabled:opacity-30"
                    disabled={changingPages} onClick={() => void handleRemovePage(page.id)}>
                    ×
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {error && <p role="alert" className="p-2 text-xs text-[#D4A24C]">{error}</p>}

      {/* Add page button */}
      <div className="p-2 shrink-0" style={{ borderTop: "1px solid #332C25" }}>
        <button
          onClick={handleAddPage}
          disabled={preview && changingPages}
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
      <span className="w-full h-full flex items-center justify-center">
        <span className="block w-3/4 space-y-1">
          <span className="block h-1 bg-muted/15 rounded-full w-full" />
          <span className="block h-1 bg-muted/10 rounded-full w-4/5" />
          <span className="block h-1 bg-muted/10 rounded-full w-5/6" />
        </span>
      </span>
    );
  }

  return (
    <span className="block relative w-full h-full">
      {blocks.map((block) => {
        if (block.type === "text") {
          return (
            <span
              key={block.id}
              className="absolute"
              style={{
                left: `${block.x}%`,
                top: `${block.y}%`,
                width: `${block.width}%`,
              }}
            >
              <span className="block h-0.5 rounded-full mb-0.5 w-full" style={{ background: "rgba(20,17,15,0.25)" }} />
              <span className="block h-0.5 rounded-full mb-0.5 w-4/5" style={{ background: "rgba(20,17,15,0.15)" }} />
              <span className="block h-0.5 rounded-full w-5/6" style={{ background: "rgba(20,17,15,0.15)" }} />
            </span>
          );
        }
        if (block.type === "image") {
          return (
            <span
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
    </span>
  );
}
