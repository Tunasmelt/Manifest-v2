"use server";

import { createServerClient, getUser } from "@/lib/supabase/server";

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
  if (desired !== undefined) {
    try {
      const account = await currentAccount();
      return await setDocumentBookmark(firebaseDb(), account?.uid ?? null, documentId, desired);
    } catch (error) {
      return readerError(error);
    }
  }

  const user = await getUser();
  if (!user) return { error: "Not authenticated" };

  const supabase = await createServerClient();

  // Check if bookmark exists
  const { data: existing } = await supabase
    .from("bookmarks")
    .select("id")
    .eq("user_id", user.id)
    .eq("document_id", documentId)
    .maybeSingle();

  if (existing) {
    // Remove
    const { error } = await supabase
      .from("bookmarks")
      .delete()
      .eq("id", existing.id);
    if (error) return { error: error.message };
    return { bookmarked: false };
  } else {
    // Add
    const { error } = await supabase
      .from("bookmarks")
      .insert({ user_id: user.id, document_id: documentId });
    if (error) return { error: error.message };
    return { bookmarked: true };
  }
}
