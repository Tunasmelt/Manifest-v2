import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../types";

type DB = SupabaseClient<Database>;

export async function getBookmark(db: DB, userId: string, documentId: string) {
  const { data } = await db
    .from("bookmarks")
    .select("id")
    .eq("user_id", userId)
    .eq("document_id", documentId)
    .maybeSingle();
  return data ?? null;
}

export async function listBookmarksForUser(db: DB, userId: string) {
  const { data, error } = await db
    .from("bookmarks")
    .select("*, documents(*)")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function createBookmark(db: DB, userId: string, documentId: string) {
  const { data, error } = await db
    .from("bookmarks")
    .insert({ user_id: userId, document_id: documentId })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteBookmark(db: DB, userId: string, documentId: string) {
  const { error } = await db
    .from("bookmarks")
    .delete()
    .eq("user_id", userId)
    .eq("document_id", documentId);
  if (error) throw error;
}
