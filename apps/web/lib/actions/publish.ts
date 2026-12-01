"use server";

import { createServerClient, getUser } from "@/lib/supabase/server";
import { currentAccount, firebaseDb } from "@/lib/server/firebase";
import type { Publication } from "@manifest/db/publish";
import { canSchedule, canTransition } from "../../../../packages/core/src/content-state";
import { DbError, type DbErrorKind } from "../../../../packages/db/src/errors";
import { ContentStateSchema, type ContentState } from "../../../../packages/types/src/document";
import {
  cancelDocumentPublish, patchDocumentPublication, scheduleDocumentPublish, transitionDocument,
} from "../../../../functions/src/publish";
import type { Database } from "@manifest/db/types";

type MoodTag = NonNullable<Database["public"]["Tables"]["documents"]["Row"]["mood"]>;
type Result = { ok: true; publication: Publication } | { error: string; kind: DbErrorKind };
type Intent =
  | { kind: "transition"; nextState: ContentState; mood?: MoodTag | null }
  | { kind: "schedule"; publishAt: string }
  | { kind: "cancel" }
  | { kind: "patch"; nextState: ContentState; scheduledPublishAt?: string | null };

const firebaseMood: Record<MoodTag, string> = {
  melancholy: "melancholic",
  hopeful: "hopeful",
  funny: "playful",
  sharp: "wry",
  quiet: "contemplative",
  strange: "unsettling",
  tender: "tender",
};

export async function updateContentState(documentId: string, nextState: ContentState, mood?: MoodTag | null): Promise<Result> {
  return updatePublication(documentId, { kind: "transition", nextState, ...(mood === undefined ? {} : { mood }) });
}

export async function schedulePublish(documentId: string, publishAt: string): Promise<Result> {
  return updatePublication(documentId, { kind: "schedule", publishAt });
}

export async function cancelScheduledPublish(documentId: string): Promise<Result> {
  return updatePublication(documentId, { kind: "cancel" });
}

export async function patchPublication(documentId: string, nextState: ContentState, scheduledPublishAt?: string | null): Promise<Result> {
  return updatePublication(documentId, { kind: "patch", nextState, ...(scheduledPublishAt === undefined ? {} : { scheduledPublishAt }) });
}

async function updatePublication(id: string, intent: Intent): Promise<Result> {
  try {
    if ("nextState" in intent && !ContentStateSchema.safeParse(intent.nextState).success) {
      throw new DbError("Invalid content state.", "invalid");
    }
    if (intent.kind === "patch" && intent.scheduledPublishAt != null && typeof intent.scheduledPublishAt !== "string") {
      throw new DbError("Choose a valid publish time.", "invalid");
    }
    if (intent.kind === "transition" && intent.mood != null && !Object.hasOwn(firebaseMood, intent.mood)) {
      throw new DbError("Invalid mood.", "invalid");
    }
    const account = await currentAccount();
    if (!account) return { ok: true, publication: await updateLegacyPublication(id, intent) };

    const db = firebaseDb();
    switch (intent.kind) {
      case "transition": {
        const mood = intent.mood == null ? intent.mood : firebaseMood[intent.mood];
        return { ok: true, publication: await transitionDocument(db, account.uid, id, intent.nextState, undefined, mood) };
      }
      case "schedule":
        return { ok: true, publication: await scheduleDocumentPublish(db, account.uid, id, intent.publishAt) };
      case "cancel":
        return { ok: true, publication: await cancelDocumentPublish(db, account.uid, id) };
      case "patch":
        return { ok: true, publication: await patchDocumentPublication(db, account.uid, id, intent.nextState, intent.scheduledPublishAt) };
    }
  } catch (error) {
    const failure = DbError.from(error);
    return { error: failure.kind === "unknown" ? "Couldn't save publication settings." : failure.message, kind: failure.kind };
  }
}

async function updateLegacyPublication(id: string, intent: Intent): Promise<Publication> {
  const supabase = await createServerClient();
  const user = await getUser();
  if (!user) throw new DbError("Sign in to publish.", "forbidden");
  const { data: document, error: readError } = await supabase
    .from("documents").select("content_state, draft_token")
    .eq("id", id).eq("owner_id", user.id).maybeSingle();
  if (readError) throw readError;
  if (!document) throw new DbError("Document not found.", "not-found");

  const current = document.content_state;
  const now = new Date();
  const publishAt = intent.kind === "schedule" ? intent.publishAt
    : intent.kind === "patch" ? intent.scheduledPublishAt : undefined;
  let contentState: ContentState;
  let scheduledPublishAt: string | null = null;
  if (typeof publishAt === "string") {
    if (intent.kind === "patch" && intent.nextState !== "draft") throw new DbError("Only drafts can be scheduled.", "invalid");
    contentState = current === "private" ? "draft" : current;
    const time = new Date(publishAt);
    const scheduled = canSchedule(contentState, time, now);
    if (!scheduled.ok) throw new DbError(scheduled.reason, "invalid");
    scheduledPublishAt = time.toISOString();
  } else if (intent.kind === "cancel" || (intent.kind === "patch" && current === "draft" && intent.nextState === "draft" && publishAt === null)) {
    if (current !== "draft") throw new DbError("Only drafts can have a schedule.", "invalid");
    contentState = current;
  } else {
    if (!("nextState" in intent)) throw new DbError("Choose a publish time.", "invalid");
    const transition = canTransition(current, intent.nextState);
    if (!transition.ok) throw new DbError(transition.reason, "invalid");
    contentState = intent.nextState;
  }

  const draftToken = document.draft_token ?? (contentState === "draft" || current === "draft" ? crypto.randomUUID() : null);
  const { data: saved, error } = await supabase.from("documents").update({
    content_state: contentState,
    scheduled_publish_at: scheduledPublishAt,
    draft_token: draftToken,
    updated_at: now.toISOString(),
    ...(intent.kind === "transition" && intent.mood !== undefined && { mood: intent.mood }),
  }).eq("id", id).eq("owner_id", user.id).eq("content_state", current).select("id").maybeSingle();
  if (error) throw error;
  if (!saved) throw new DbError("Publication changed. Reload the document and try again.", "conflict");
  return { contentState, draftToken, scheduledPublishAt, publishedAt: null };
}
