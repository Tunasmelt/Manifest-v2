"use server";


import type { HighlightColor as ManifestHighlightColor } from "@manifest/types";
import { currentAccount, firebaseDb } from "@/lib/server/firebase";
import { readerHighlightRow, type ReaderHighlightRow } from "@manifest/db/highlights";
import { changeHighlightColor, removeHighlight, saveHighlight } from "../../../../functions/src/reader";
import { DbError } from "../../../../packages/db/src/errors";

function readerError(error: unknown): { error: string } {
  return { error: error instanceof DbError ? error.message : "Could not save the highlight." };
}

type HighlightColor = ManifestHighlightColor;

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
    const account = await currentAccount();
    const { selectedText: quote, blockId, ...selection } = payload;
    const highlight = await saveHighlight(firebaseDb(), account?.uid ?? null, { ...selection, blockId, quote });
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
    const account = await currentAccount();
    await removeHighlight(firebaseDb(), account?.uid ?? null, documentId, id);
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
    const account = await currentAccount();
    await changeHighlightColor(firebaseDb(), account?.uid ?? null, documentId, id, color);
    return { success: true };
  } catch (error) {
    return readerError(error);
  }
}
