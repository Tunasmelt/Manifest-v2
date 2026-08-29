"use server";

import { createServerClient, getUser } from "@/lib/supabase/server";
import type { Database } from "@manifest/db/types";

type ContentState = Database["public"]["Tables"]["documents"]["Row"]["content_state"];

// ─── Transition content state ──────────────────────────────────────────────
// Valid transitions:  private → draft → public
//                     public  → draft → private  (rollback)

export async function updateContentState(
  documentId: string,
  newState: ContentState
) {
  const supabase = await createServerClient();
  const user = await getUser();
  if (!user) return { error: "Unauthenticated" };

  // Fetch current state to validate transition
  const { data: doc, error: fetchError } = await supabase
    .from("documents")
    .select("content_state, draft_token")
    .eq("id", documentId)
    .eq("owner_id", user.id)
    .single();

  if (fetchError || !doc) return { error: "Document not found" };

  const current = doc.content_state;
  const validTransitions: Record<ContentState, ContentState[]> = {
    private: ["draft"],
    draft: ["private", "public"],
    public: ["draft"],
  };

  if (!validTransitions[current].includes(newState)) {
    return { error: `Cannot transition from ${current} to ${newState}` };
  }

  // Generate a draft_token when first moving to draft (and keep it on subsequent transitions)
  const draftToken =
    doc.draft_token ??
    (newState === "draft" || current === "draft"
      ? crypto.randomUUID()
      : null);

  const now = new Date().toISOString();

  // Always explicitly set scheduled_publish_at.
  // Passing `undefined` to Supabase omits the column from the PATCH — meaning
  // a doc that was scheduled keeps its timestamp even after a rollback, and
  // pg_cron would re-publish it on the next minute.
  // We only preserve the scheduled date if we are still in draft state AND
  // the incoming transition keeps it as draft (no-op case, won't reach here).
  const scheduledPublishAt = newState === "draft" ? null : null;
  // ^ For both public (immediate publish) and any rollback, clear the schedule.

  const { error } = await supabase
    .from("documents")
    .update({
      content_state: newState,
      draft_token: draftToken,
      scheduled_publish_at: scheduledPublishAt,
      updated_at: now,
    })
    .eq("id", documentId)
    .eq("owner_id", user.id);

  if (error) return { error: error.message };
  return { ok: true, newState, draftToken };
}

// ─── Schedule a future publish ────────────────────────────────────────────
// Sets draft doc to publish at a future timestamp (pg_cron handles the flip).

export async function schedulePublish(documentId: string, publishAt: string) {
  const supabase = await createServerClient();
  const user = await getUser();
  if (!user) return { error: "Unauthenticated" };

  const scheduledDate = new Date(publishAt);
  if (isNaN(scheduledDate.getTime()) || scheduledDate <= new Date()) {
    return { error: "scheduled_publish_at must be a future date" };
  }

  // Must be in draft state to schedule
  const { data: doc } = await supabase
    .from("documents")
    .select("content_state, draft_token")
    .eq("id", documentId)
    .eq("owner_id", user.id)
    .single();

  if (!doc) return { error: "Document not found" };
  if (doc.content_state === "private") {
    // Auto-promote to draft first so pg_cron can pick it up
    const { error: draftErr } = await supabase
      .from("documents")
      .update({
        content_state: "draft",
        draft_token: doc.draft_token ?? crypto.randomUUID(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", documentId)
      .eq("owner_id", user.id);
    if (draftErr) return { error: draftErr.message };
  }

  if (doc.content_state === "public") {
    return { error: "Already published. Roll back to draft first." };
  }

  const { error } = await supabase
    .from("documents")
    .update({
      scheduled_publish_at: publishAt,
      updated_at: new Date().toISOString(),
    })
    .eq("id", documentId)
    .eq("owner_id", user.id);

  if (error) return { error: error.message };
  return { ok: true };
}

// ─── Update document mood ─────────────────────────────────────────────────
// Called from ContentStateToggle when the writer tags a mood before publishing.
// Best-effort: a failed mood save doesn't block the publish transition.

type MoodTag = "melancholy" | "hopeful" | "funny" | "sharp" | "quiet" | "strange" | "tender";

export async function updateDocumentMood(documentId: string, mood: MoodTag | null) {
  const supabase = await createServerClient();
  const user = await getUser();
  if (!user) return { error: "Unauthenticated" };

  const { error } = await supabase
    .from("documents")
    .update({ mood, updated_at: new Date().toISOString() })
    .eq("id", documentId)
    .eq("owner_id", user.id);

  if (error) return { error: error.message };
  return { ok: true };
}

// ─── Cancel scheduled publish ─────────────────────────────────────────────

export async function cancelScheduledPublish(documentId: string) {
  const supabase = await createServerClient();
  const user = await getUser();
  if (!user) return { error: "Unauthenticated" };

  const { error } = await supabase
    .from("documents")
    .update({ scheduled_publish_at: null, updated_at: new Date().toISOString() })
    .eq("id", documentId)
    .eq("owner_id", user.id);

  if (error) return { error: error.message };
  return { ok: true };
}
