import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../types";
import type { Json } from "../types";

type DB = SupabaseClient<Database>;

export async function createPage(
  db: DB,
  payload: Database["public"]["Tables"]["pages"]["Insert"]
) {
  const { data, error } = await db
    .from("pages")
    .insert(payload)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function listPagesByDocument(db: DB, documentId: string) {
  const { data, error } = await db
    .from("pages")
    .select("*")
    .eq("document_id", documentId)
    .order("position", { ascending: true });

  if (error) throw error;
  return data;
}

export async function updatePage(
  db: DB,
  pageId: string,
  content: Json
) {
  const { data, error } = await db
    .from("pages")
    .update({ content, updated_at: new Date().toISOString() })
    .eq("id", pageId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateDocumentMeta(
  db: DB,
  documentId: string,
  updates: {
    title?: string;
    typography_preset?: Database["public"]["Tables"]["documents"]["Update"]["typography_preset"];
    word_count?: number;
    page_count?: number;
    cover_image_url?: string | null;
  }
) {
  const { data, error } = await db
    .from("documents")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", documentId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deletePage(db: DB, pageId: string) {
  const { error } = await db.from("pages").delete().eq("id", pageId);
  if (error) throw error;
}

export async function reorderPages(
  db: DB,
  updates: Array<{ id: string; position: number }>
) {
  await Promise.all(
    updates.map(({ id, position }) =>
      db.from("pages").update({ position }).eq("id", id)
    )
  );
}
