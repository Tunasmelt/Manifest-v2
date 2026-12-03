import { create } from "zustand";
import type { CanvasBlock, CanvasContent, CanvasFormat, HighlightBlock, ImageZoneBlock, QuoteBlock, TextBlock, TypographyPreset } from "@manifest/types";

export type SaveStatus = "saved" | "saving" | "unsaved" | "offline" | "error" | "conflict";

export type StorePage = {
  id: string;
  position: number;
  content: CanvasContent;
  updatedAt?: string;
};

type EditorState = {
  // ── Document meta ───────────────────────────────────────────────────────
  documentId: string | null;
  format: CanvasFormat | null;
  typographyPreset: TypographyPreset;

  // ── Pages ───────────────────────────────────────────────────────────────
  pages: StorePage[];
  activePageIndex: number;

  // ── Selection ───────────────────────────────────────────────────────────
  selectedBlockId: string | null;

  // ── Save ────────────────────────────────────────────────────────────────
  saveStatus: SaveStatus;

  // ── Document-level actions ──────────────────────────────────────────────
  setDocument: (id: string, format: CanvasFormat) => void;
  setTypographyPreset: (preset: TypographyPreset) => void;

  // ── Page actions ────────────────────────────────────────────────────────
  setPages: (pages: StorePage[]) => void;
  setActivePageIndex: (index: number) => void;
  addPage: (page: StorePage) => void;
  removePage: (pageId: string) => void;
  reorderPages: (fromIndex: number, toIndex: number) => void;

  // ── Block actions ────────────────────────────────────────────────────────
  addBlock: (pageId: string, block: CanvasBlock) => void;
  updateBlock: (pageId: string, blockId: string, updates: Partial<TextBlock> | Partial<ImageZoneBlock> | Partial<QuoteBlock> | Partial<HighlightBlock>) => void;
  removeBlock: (pageId: string, blockId: string) => void;
  setSelectedBlockId: (id: string | null) => void;

  // ── Full page content (used by autosave) ─────────────────────────────────
  updatePageContent: (pageId: string, content: CanvasContent) => void;

  // ── Save status ──────────────────────────────────────────────────────────
  setSaveStatus: (status: SaveStatus) => void;

  // ── Misc ─────────────────────────────────────────────────────────────────
  reset: () => void;
};

const initialState = {
  documentId: null,
  format: null as CanvasFormat | null,
  typographyPreset: "novel" as TypographyPreset,
  pages: [] as StorePage[],
  activePageIndex: 0,
  selectedBlockId: null,
  saveStatus: "saved" as SaveStatus,
};

export const useEditorStore = create<EditorState>((set, get) => ({
  ...initialState,

  // ── Document ─────────────────────────────────────────────────────────────

  setDocument: (id, format) => set({ documentId: id, format }),

  setTypographyPreset: (preset) => set({ typographyPreset: preset }),

  // ── Pages ─────────────────────────────────────────────────────────────────

  setPages: (pages) => set({ pages }),

  setActivePageIndex: (index) => set({ activePageIndex: index, selectedBlockId: null }),

  addPage: (page) =>
    set((state) => ({
      pages: [...state.pages, page],
      activePageIndex: state.pages.length, // jump to new page
    })),

  removePage: (pageId) =>
    set((state) => {
      const pages = state.pages.filter((p) => p.id !== pageId);
      const idx = Math.min(state.activePageIndex, pages.length - 1);
      return { pages: pages.map((page, position) => ({ ...page, position })), activePageIndex: Math.max(0, idx) };
    }),

  reorderPages: (fromIndex, toIndex) =>
    set((state) => {
      const pages = [...state.pages];
      const [moved] = pages.splice(fromIndex, 1);
      pages.splice(toIndex, 0, moved!);
      // Re-assign positions
      const reindexed = pages.map((p, i) => ({ ...p, position: i }));
      return { pages: reindexed, activePageIndex: toIndex };
    }),

  // ── Blocks ─────────────────────────────────────────────────────────────────

  addBlock: (pageId, block) =>
    set((state) => ({
      pages: state.pages.map((p) =>
        p.id === pageId
          ? { ...p, content: { blocks: [...p.content.blocks, block] } }
          : p
      ),
      selectedBlockId: block.id,
      saveStatus: "unsaved",
    })),

  updateBlock: (pageId, blockId, updates) =>
    set((state) => ({
      pages: state.pages.map((p) => {
        if (p.id !== pageId) return p;
        return {
          ...p,
          content: {
            blocks: p.content.blocks.map((b) =>
              b.id === blockId ? ({ ...b, ...updates } as CanvasBlock) : b
            ),
          },
        };
      }),
      saveStatus: "unsaved",
    })),

  removeBlock: (pageId, blockId) =>
    set((state) => ({
      pages: state.pages.map((p) =>
        p.id === pageId
          ? { ...p, content: { blocks: p.content.blocks.filter((b) => b.id !== blockId) } }
          : p
      ),
      selectedBlockId: get().selectedBlockId === blockId ? null : get().selectedBlockId,
      saveStatus: "unsaved",
    })),

  setSelectedBlockId: (id) => set({ selectedBlockId: id }),

  // ── Full-page update (used by autosave directly) ───────────────────────────

  updatePageContent: (pageId, content) =>
    set((state) => ({
      pages: state.pages.map((p) => (p.id === pageId ? { ...p, content } : p)),
      saveStatus: "unsaved",
    })),

  // ── Save ──────────────────────────────────────────────────────────────────

  setSaveStatus: (status) => set({ saveStatus: status }),

  // ── Reset ─────────────────────────────────────────────────────────────────

  reset: () => set(initialState),
}));

// ── Convenience selectors ─────────────────────────────────────────────────────

export function useActivePage() {
  return useEditorStore((s) => s.pages[s.activePageIndex] ?? null);
}

export function useActivePageBlocks() {
  return useEditorStore((s) => s.pages[s.activePageIndex]?.content.blocks ?? []);
}
