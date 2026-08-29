import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../types";

type DB = SupabaseClient<Database>;

export async function getHighlightsForDocument(
  db: DB,
  userId: string,
  documentId: string
) {
  const { data, error } = await db
    .from("highlights")
    .select("*")
    .eq("user_id", userId)
    .eq("document_id", documentId);

  if (error) throw error;
  return data;
}

export async function createHighlight(
  db: DB,
  payload: Database["public"]["Tables"]["highlights"]["Insert"]
) {
  const { data, error } = await db
    .from("highlights")
    .insert(payload)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteHighlight(db: DB, id: string) {
  const { error } = await db.from("highlights").delete().eq("id", id);
  if (error) throw error;
}
