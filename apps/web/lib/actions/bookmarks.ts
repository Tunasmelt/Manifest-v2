"use server";

import { createServerClient, getUser } from "@/lib/supabase/server";

// ── Toggle bookmark (add if absent, remove if present) ───────────────────────
export async function toggleBookmark(
  documentId: string
): Promise<{ bookmarked: boolean } | { error: string }> {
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
