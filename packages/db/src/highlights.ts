// Reader highlight rows and the Neon reader commands (FEAT-009). Imports no Firebase module.
import type { HighlightColor, HighlightInput, ReaderHighlight } from "@manifest/types";

export interface ReaderHighlightRow {
  id: string;
  user_id: string;
  document_id: string;
  page_id: string;
  start_offset: number;
  end_offset: number;
  selected_text: string;
  color: HighlightColor;
  created_at: string;
  block_id?: string;
  unanchored?: boolean;
}

export function readerHighlightRow(highlight: ReaderHighlight): ReaderHighlightRow {
  return {
    id: highlight.id,
    user_id: highlight.userId,
    document_id: highlight.documentId,
    page_id: highlight.pageId,
    ...(highlight.blockId && { block_id: highlight.blockId }),
    start_offset: highlight.anchor?.startOffset ?? highlight.startOffset,
    end_offset: highlight.anchor?.endOffset ?? highlight.endOffset,
    selected_text: highlight.quote ?? "",
    color: highlight.color,
    created_at: highlight.createdAt,
    unanchored: !highlight.anchor,
  };
}

export type ReaderActivity =
  | { kind: "state"; documentId: string }
  | ({ kind: "highlight" } & HighlightInput)
  | { kind: "colour"; documentId: string; highlightId: string; color: HighlightColor }
  | { kind: "remove"; documentId: string; highlightId: string }
  | { kind: "bookmark"; documentId: string; bookmarked: boolean }
  | { kind: "progress"; documentId: string; pageNumber: number };

export interface ReaderState {
  highlights: ReaderHighlight[];
  pageNumber: number | null;
  bookmarked: boolean;
}

// FEAT-009 ISS-1: the Neon editor's reader commands (ADR-008, Phase 8 step 10).
export type NeonReaderCommand =
  | ({ kind: "highlight" } & HighlightInput)
  | { kind: "highlights"; documentId: string }
  | { kind: "highlightColor"; documentId: string; highlightId: string; color: HighlightColor }
  | { kind: "removeHighlight"; documentId: string; highlightId: string }
  | { kind: "bookmark"; documentId: string; bookmarked: boolean }
  | { kind: "progress"; documentId: string; pageNumber: number }
  | { kind: "readerState"; documentId: string };

export type NeonReaderResults = {
  highlight: ReaderHighlight;
  highlights: ReaderHighlight[];
  highlightColor: null;
  removeHighlight: null;
  bookmark: { bookmarked: boolean; bookmarkCount: number };
  progress: null;
  readerState: ReaderState;
};
