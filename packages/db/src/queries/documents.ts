import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../types";

type DB = SupabaseClient<Database>;

export async function createDocument(
  db: DB,
  payload: Database["public"]["Tables"]["documents"]["Insert"]
) {
  const { data, error } = await db
    .from("documents")
    .insert(payload)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function getDocument(db: DB, id: string, draftToken?: string) {
  let query = db.from("documents").select("*, pages(*)").eq("id", id);

  if (draftToken) {
    query = query.eq("draft_token", draftToken);
  }

  const { data, error } = await query.single();
  if (error) throw error;
  return data;
}

export async function listDocumentsByOwner(db: DB, ownerId: string) {
  const { data, error } = await db
    .from("documents")
    .select("id, title, format, content_state, word_count, page_count, cover_image_url, created_at, updated_at")
    .eq("owner_id", ownerId)
    .order("updated_at", { ascending: false });

  if (error) throw error;
  return data;
}

export async function listPublicDocuments(db: DB, limit = 24, offset = 0) {
  const { data, error } = await db
    .from("documents")
    .select("id, title, format, word_count, page_count, cover_image_url, created_at, owner_id, profiles(username, display_name, avatar_url)")
    .eq("content_state", "public")
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw error;
  return data;
}

export async function updateContentState(
  db: DB,
  id: string,
  state: "private" | "draft" | "public"
) {
  const updates: Database["public"]["Tables"]["documents"]["Update"] = {
    content_state: state,
    updated_at: new Date().toISOString(),
  };

  if (state === "draft") {
    const { data: existing } = await db
      .from("documents")
      .select("draft_token")
      .eq("id", id)
      .single();

    if (!existing?.draft_token) {
      updates.draft_token = crypto.randomUUID();
    }
  }

  const { data, error } = await db
    .from("documents")
    .update(updates)
    .eq("id", id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function schedulePublish(db: DB, id: string, publishAt: string) {
  const { data, error } = await db
    .from("documents")
    .update({ scheduled_publish_at: publishAt, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();

  if (error) throw error;
  return data;
}
