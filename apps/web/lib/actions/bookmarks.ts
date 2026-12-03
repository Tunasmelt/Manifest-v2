"use server";


import { currentAccount, firebaseDb } from "@/lib/server/firebase";
import { saveReadingProgress, setDocumentBookmark } from "../../../../functions/src/reader";
import { DbError } from "../../../../packages/db/src/errors";

function readerError(error: unknown): { error: string } {
  return { error: error instanceof DbError ? error.message : "Could not save reading activity." };
}

export async function saveReaderProgress(documentId: string, pageNumber: number) {
  try {
    const account = await currentAccount();
    await saveReadingProgress(firebaseDb(), account?.uid ?? null, documentId, pageNumber);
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
    const account = await currentAccount();
    return await setDocumentBookmark(firebaseDb(), account?.uid ?? null, documentId, desired);
  } catch (error) {
    return readerError(error);
  }
}
