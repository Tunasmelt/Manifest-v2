"use server";

import { redirect } from "next/navigation";
import { createServerClient, getUser } from "@/lib/supabase/server";
import type { Database } from "@manifest/db/types";
import type { Page } from "@manifest/types";
import { currentAccount, firebaseBucket, firebaseDb } from "@/lib/server/firebase";
import { DbError, type DbErrorKind } from "../../../../packages/db/src/errors";
import * as documents from "../../../../functions/src/documents";
import { savePageWithImageCleanup } from "../../../../functions/src/uploads";

function actionError(error: unknown) {
  const failure = DbError.from(error);
  return { error: failure.kind === "unknown" ? "Couldn't save your changes." : failure.message, kind: failure.kind };
}

type CanvasFormat = Database["public"]["Tables"]["documents"]["Row"]["format"];
type TypographyPreset = Database["public"]["Tables"]["documents"]["Row"]["typography_preset"];

const EMPTY_PAGE_CONTENT = { blocks: [] };

// ─── Create ────────────────────────────────────────────────────────────────

export async function createDocument(format: CanvasFormat, typographyPreset: TypographyPreset = "novel") {
  const account = await currentAccount();
  if (account) {
    let id: string;
    try {
      const { document } = await documents.createDocument(firebaseDb(), account.uid, { format, typographyPreset });
      id = document.id;
    } catch (error) {
      return actionError(error);
    }
    redirect(`/editor/${id}`);
  }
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
      typography_preset: typographyPreset,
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
  const account = await currentAccount();
  if (account) {
    try {
      await documents.updateDocumentMetadata(firebaseDb(), account.uid, documentId, { title });
      return { ok: true };
    } catch (error) {
      return actionError(error);
    }
  }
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
  const account = await currentAccount();
  if (account) {
    try {
      await documents.updateDocumentMetadata(firebaseDb(), account.uid, documentId, { typographyPreset: preset });
      return { ok: true };
    } catch (error) {
      return actionError(error);
    }
  }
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
  expectedUpdatedAt?: string,
  timeZone?: string,
): Promise<{ ok?: boolean; updatedAt?: string; error?: string; kind?: DbErrorKind }> {
  const account = await currentAccount();
  if (account) {
    try {
      const blocks = (content as { blocks?: unknown } | null)?.blocks;
      const page = await savePageWithImageCleanup(
        firebaseDb(), firebaseBucket(), account.uid, documentId, pageId, blocks, expectedUpdatedAt, timeZone,
      );
      return { ok: true, updatedAt: page.updatedAt };
    } catch (error) {
      return actionError(error);
    }
  }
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

export async function appendDocumentPage(documentId: string, position: number): Promise<{ page?: Pick<Page, "id" | "position" | "content"> & { updatedAt?: string }; error?: string }> {
  const account = await currentAccount();
  if (account) {
    try {
      return { page: await documents.appendPage(firebaseDb(), account.uid, documentId) };
    } catch (error) {
      return actionError(error);
    }
  }
  const id = crypto.randomUUID();
  const result = await savePageContent(id, EMPTY_PAGE_CONTENT, 0, documentId, position);
  if (result.error) return { error: result.error };
  return { page: { id, position, content: EMPTY_PAGE_CONTENT } };
}

export async function deletePage(pageId: string, documentId: string) {
  const account = await currentAccount();
  if (account) {
    try {
      await documents.deletePage(firebaseDb(), account.uid, documentId, pageId);
      return { ok: true };
    } catch (error) {
      return actionError(error);
    }
  }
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
  const account = await currentAccount();
  if (account) {
    try {
      await documents.reorderPages(firebaseDb(), account.uid, documentId, orderedPageIds);
      return { ok: true };
    } catch (error) {
      return actionError(error);
    }
  }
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
  const account = await currentAccount();
  if (account) {
    try {
      await documents.deleteDocument(firebaseDb(), account.uid, documentId);
      return { ok: true };
    } catch (error) {
      return actionError(error);
    }
  }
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
