"use server";

// FEAT-009 ISS-1: highlights go through the Neon editor (ADR-008, Phase 8 step 10).
import type { HighlightColor } from "@manifest/types";
import { readerHighlightRow, type ReaderHighlightRow } from "@manifest/db/highlights";
import { webNeonEditor } from "@/lib/server/neon-editor";
import { DbError } from "../../../../packages/db/src/errors";

function readerError(error: unknown): { error: string } {
  return { error: error instanceof DbError ? error.message : "Could not save the highlight." };
}

// ── Create a new highlight ────────────────────────────────────────────────────
export async function createHighlight(payload: {
  documentId: string;
  blockId?: string;
  pageId: string;
  startOffset: number;
  endOffset: number;
  selectedText: string;
  color: HighlightColor;
}): Promise<
  | { data: ReaderHighlightRow }
  | { error: string }
> {
  if (payload.blockId === undefined) return { error: "Select a passage first." };
  try {
    const { selectedText: quote, blockId, ...selection } = payload;
    const highlight = await webNeonEditor({ kind: "highlight", ...selection, blockId, quote });
    return { data: readerHighlightRow(highlight) };
  } catch (error) {
    return readerError(error);
  }
}

// ── Delete a highlight ────────────────────────────────────────────────────────
export async function deleteHighlight(
  id: string, documentId?: string
): Promise<{ success: true } | { error: string }> {
  if (documentId === undefined) return { error: "Document is required." };
  try {
    await webNeonEditor({ kind: "removeHighlight", documentId, highlightId: id });
    return { success: true };
  } catch (error) {
    return readerError(error);
  }
}

// ── Update highlight colour ───────────────────────────────────────────────────
export async function updateHighlightColor(
  id: string,
  color: HighlightColor, documentId?: string
): Promise<{ success: true } | { error: string }> {
  if (documentId === undefined) return { error: "Document is required." };
  try {
    await webNeonEditor({ kind: "highlightColor", documentId, highlightId: id, color });
    return { success: true };
  } catch (error) {
    return readerError(error);
  }
}
