"use server";

import { redirect } from "next/navigation";
import { createServerClient, getUser } from "@/lib/supabase/server";
import type { Database } from "@manifest/db/types";

type CanvasFormat = Database["public"]["Tables"]["documents"]["Row"]["format"];
type TypographyPreset = Database["public"]["Tables"]["documents"]["Row"]["typography_preset"];

const EMPTY_PAGE_CONTENT = { blocks: [] };

// ─── Create ────────────────────────────────────────────────────────────────

export async function createDocument(format: CanvasFormat) {
  const supabase = await createServerClient();
  const user = await getUser();
  if (!user) redirect("/login");

  // Create the document row
  const { data: doc, error: docError } = await supabase
    .from("documents")
    .insert({
      owner_id: user.id,
      title: "Untitled",
      format,
      typography_preset: "novel",
      content_state: "private",
    })
    .select()
    .single();

  if (docError || !doc) {
    return { error: docError?.message ?? "Failed to create document." };
  }

  // Create the first blank page
  const { error: pageError } = await supabase
    .from("pages")
    .insert({
      document_id: doc.id,
      position: 0,
      content: EMPTY_PAGE_CONTENT,
    });

  if (pageError) {
    // Clean up orphan doc
    await supabase.from("documents").delete().eq("id", doc.id);
    return { error: pageError.message };
  }

  redirect(`/editor/${doc.id}`);
}

// ─── Title ─────────────────────────────────────────────────────────────────

export async function updateDocumentTitle(documentId: string, title: string) {
  const supabase = await createServerClient();
  const user = await getUser();
  if (!user) return { error: "Unauthenticated" };

  const trimmed = title.trim() || "Untitled";

  const { error } = await supabase
    .from("documents")
    .update({ title: trimmed, updated_at: new Date().toISOString() })
    .eq("id", documentId)
    .eq("owner_id", user.id); // row-level ownership check

  if (error) return { error: error.message };
  return { ok: true };
}

// ─── Typography preset ─────────────────────────────────────────────────────

export async function updateTypographyPreset(
  documentId: string,
  preset: TypographyPreset
) {
  const supabase = await createServerClient();
  const user = await getUser();
  if (!user) return { error: "Unauthenticated" };

  const { error } = await supabase
    .from("documents")
    .update({ typography_preset: preset, updated_at: new Date().toISOString() })
    .eq("id", documentId)
    .eq("owner_id", user.id);

  if (error) return { error: error.message };
  return { ok: true };
}

// ─── Page content (called from autosave) ───────────────────────────────────

export async function savePageContent(
  pageId: string,
  content: unknown,
  wordCount: number,
  documentId: string,
  position?: number,
) {
  const supabase = await createServerClient();
  const user = await getUser();
  if (!user) return { error: "Unauthenticated" };

  // Verify ownership via the document
  const { data: ownership } = await supabase
    .from("documents")
    .select("id")
    .eq("id", documentId)
    .eq("owner_id", user.id)
    .single();

  if (!ownership) return { error: "Not authorized" };

  const now = new Date().toISOString();

  // Use upsert so newly-created pages (added client-side) get inserted if they
  // don't yet exist in the DB. The page row is guaranteed to belong to the
  // document we already verified ownership of.
  const [pageResult, docResult] = await Promise.all([
    supabase.from("pages").upsert(
      {
        id: pageId,
        document_id: documentId,
        // position is required for new pages; for existing pages the DB value
        // is kept unless we explicitly pass a new one (onConflict update).
        position: position ?? 0,
        content: content as never,
        updated_at: now,
      },
      { onConflict: "id", ignoreDuplicates: false }
    ),
    supabase
      .from("documents")
      .update({ word_count: wordCount, updated_at: now })
      .eq("id", documentId),
  ]);

  if (pageResult.error) return { error: pageResult.error.message };
  if (docResult.error) return { error: docResult.error.message };

  return { ok: true };
}

// ─── Page management ───────────────────────────────────────────────────────

export async function deletePage(pageId: string, documentId: string) {
  const supabase = await createServerClient();
  const user = await getUser();
  if (!user) return { error: "Unauthenticated" };

  // Verify ownership via the document
  const { data: ownership } = await supabase
    .from("documents")
    .select("id")
    .eq("id", documentId)
    .eq("owner_id", user.id)
    .single();

  if (!ownership) return { error: "Not authorized" };

  const { error } = await supabase
    .from("pages")
    .delete()
    .eq("id", pageId)
    .eq("document_id", documentId);

  if (error) return { error: error.message };
  return { ok: true };
}

export async function reorderPagePositions(
  documentId: string,
  orderedPageIds: string[]
) {
  const supabase = await createServerClient();
  const user = await getUser();
  if (!user) return { error: "Unauthenticated" };

  const { data: ownership } = await supabase
    .from("documents")
    .select("id")
    .eq("id", documentId)
    .eq("owner_id", user.id)
    .single();

  if (!ownership) return { error: "Not authorized" };

  // Batch-update all positions in a single round-trip using upsert
  const updates = orderedPageIds.map((id, index) => ({
    id,
    document_id: documentId,
    position: index,
  }));

  const { error } = await supabase
    .from("pages")
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .upsert(updates as any, { onConflict: "id", ignoreDuplicates: false });

  if (error) return { error: error.message };
  return { ok: true };
}

// ─── Delete ────────────────────────────────────────────────────────────────

export async function deleteDocument(documentId: string) {
  const supabase = await createServerClient();
  const user = await getUser();
  if (!user) return { error: "Unauthenticated" };

  // Verify ownership before touching anything
  const { data: ownership } = await supabase
    .from("documents")
    .select("id")
    .eq("id", documentId)
    .eq("owner_id", user.id)
    .single();

  if (!ownership) return { error: "Document not found or not authorised." };

  // Remove all uploaded images from Storage. Images are stored under
  // `{userId}/{documentId}/...` — list and bulk-delete before the DB row
  // is removed so we don't leave orphaned objects in the bucket.
  const { data: storageObjects } = await supabase.storage
    .from("document-images")
    .list(`${user.id}/${documentId}`);

  if (storageObjects && storageObjects.length > 0) {
    const paths = storageObjects.map(
      (obj) => `${user.id}/${documentId}/${obj.name}`
    );
    // Non-fatal: log errors but proceed with the DB delete
    const { error: storageError } = await supabase.storage
      .from("document-images")
      .remove(paths);
    if (storageError) {
      console.error("[deleteDocument] storage cleanup:", storageError.message);
    }
  }

  // Delete the document row — pages cascade via FK
  const { error } = await supabase
    .from("documents")
    .delete()
    .eq("id", documentId)
    .eq("owner_id", user.id);

  if (error) return { error: error.message };
  return { ok: true };
}
