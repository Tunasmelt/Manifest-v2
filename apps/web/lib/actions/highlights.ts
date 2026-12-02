"use server";

import { createServerClient, getUser } from "@/lib/supabase/server";
import type { Database } from "@manifest/db/types";

import { currentAccount, firebaseDb } from "@/lib/server/firebase";
import { readerHighlightRow, type ReaderHighlightRow } from "@manifest/db/highlights";
import { changeHighlightColor, removeHighlight, saveHighlight } from "../../../../functions/src/reader";
import { DbError } from "../../../../packages/db/src/errors";

function readerError(error: unknown): { error: string } {
  return { error: error instanceof DbError ? error.message : "Could not save the highlight." };
}

type HighlightColor = Database["public"]["Tables"]["highlights"]["Row"]["color"];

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
  if (payload.blockId !== undefined) {
    try {
      const account = await currentAccount();
      const { selectedText: quote, blockId, ...selection } = payload;
      const highlight = await saveHighlight(firebaseDb(), account?.uid ?? null, { ...selection, blockId, quote });
      return { data: readerHighlightRow(highlight) };
    } catch (error) {
      return readerError(error);
    }
  }

  const user = await getUser();
  if (!user) return { error: "Not authenticated" };

  if (payload.endOffset <= payload.startOffset) {
    return { error: "Invalid offset range" };
  }
  if (!payload.selectedText.trim()) {
    return { error: "No text selected" };
  }

  const supabase = await createServerClient();

  // Verify the document exists and is accessible
  const { data: doc } = await supabase
    .from("documents")
    .select("id, owner_id, content_state")
    .eq("id", payload.documentId)
    .maybeSingle();

  if (!doc) return { error: "Document not found" };

  // Verify the page belongs to the document
  const { data: page } = await supabase
    .from("pages")
    .select("id")
    .eq("id", payload.pageId)
    .eq("document_id", payload.documentId)
    .maybeSingle();

  if (!page) return { error: "Page not found" };

  const { data, error } = await supabase
    .from("highlights")
    .insert({
      user_id:       user.id,
      document_id:   payload.documentId,
      page_id:       payload.pageId,
      start_offset:  payload.startOffset,
      end_offset:    payload.endOffset,
      selected_text: payload.selectedText,
      color:         payload.color,
    })
    .select()
    .single();

  if (error) return { error: error.message };
  return { data };
}

// ── Delete a highlight ────────────────────────────────────────────────────────
export async function deleteHighlight(
  id: string, documentId?: string
): Promise<{ success: true } | { error: string }> {
  if (documentId !== undefined) {
    try {
      const account = await currentAccount();
      await removeHighlight(firebaseDb(), account?.uid ?? null, documentId, id);
      return { success: true };
    } catch (error) {
      return readerError(error);
    }
  }

  const user = await getUser();
  if (!user) return { error: "Not authenticated" };

  const supabase = await createServerClient();

  // RLS will reject if not owner, but also check explicitly
  const { error } = await supabase
    .from("highlights")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) return { error: error.message };
  return { success: true };
}

// ── Update highlight colour ───────────────────────────────────────────────────
export async function updateHighlightColor(
  id: string,
  color: HighlightColor, documentId?: string
): Promise<{ success: true } | { error: string }> {
  if (documentId !== undefined) {
    try {
      const account = await currentAccount();
      await changeHighlightColor(firebaseDb(), account?.uid ?? null, documentId, id, color);
      return { success: true };
    } catch (error) {
      return readerError(error);
    }
  }

  const user = await getUser();
  if (!user) return { error: "Not authenticated" };

  const supabase = await createServerClient();

  const { error } = await supabase
    .from("highlights")
    .update({ color })
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) return { error: error.message };
  return { success: true };
}
