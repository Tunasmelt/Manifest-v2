"use server";

// FEAT-009 ISS-1: bookmarks and reading progress go through the Neon editor (ADR-008, Phase 8 step 10).
import { webNeonEditor } from "@/lib/server/neon-editor";
import { DbError } from "../../../../packages/db/src/errors";

function readerError(error: unknown): { error: string } {
  return { error: error instanceof DbError ? error.message : "Could not save reading activity." };
}

export async function saveReaderProgress(documentId: string, pageNumber: number) {
  try {
    await webNeonEditor({ kind: "progress", documentId, pageNumber });
    return { success: true };
  } catch (error) {
    return readerError(error);
  }
}

// ── Toggle bookmark (add if absent, remove if present) ───────────────────────
export async function toggleBookmark(
  documentId: string, desired?: boolean
): Promise<{ bookmarked: boolean } | { error: string }> {
  if (desired === undefined) return { error: "Bookmark state is required." };
  try {
    return await webNeonEditor({ kind: "bookmark", documentId, bookmarked: desired });
  } catch (error) {
    return readerError(error);
  }
}
