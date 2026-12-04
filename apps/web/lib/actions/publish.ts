"use server";

// FEAT-007 (ADR-008): publication goes through the Neon editor. Imports no Firebase module.
import { webNeonEditor, type Publication } from "@/lib/server/neon-editor";
import { DbError, type DbErrorKind } from "../../../../packages/db/src/errors";
import { ContentStateSchema, type ContentState } from "../../../../packages/types/src/document";

type MoodTag = keyof typeof storedMood;
type Result = { ok: true; publication: Publication } | { error: string; kind: DbErrorKind };

// The web mood tags and the stored moods checked by isMood.
const storedMood = {
  melancholy: "melancholic",
  hopeful: "hopeful",
  funny: "playful",
  sharp: "wry",
  quiet: "contemplative",
  strange: "unsettling",
  tender: "tender",
};

async function run(update: () => Promise<Publication>): Promise<Result> {
  try {
    return { ok: true, publication: await update() };
  } catch (error) {
    const failure = DbError.from(error);
    return { error: failure.kind === "unknown" ? "Couldn't save publication settings." : failure.message, kind: failure.kind };
  }
}

function checkedState(nextState: ContentState): ContentState {
  if (!ContentStateSchema.safeParse(nextState).success) throw new DbError("Invalid content state.", "invalid");
  return nextState;
}

export async function updateContentState(documentId: string, nextState: ContentState, mood?: MoodTag | null): Promise<Result> {
  return run(async () => {
    if (mood != null && !Object.hasOwn(storedMood, mood)) throw new DbError("Invalid mood.", "invalid");
    return webNeonEditor({
      kind: "publication", documentId, nextState: checkedState(nextState),
      ...(mood === undefined ? {} : { mood: mood === null ? null : storedMood[mood] }),
    });
  });
}

export async function schedulePublish(documentId: string, publishAt: string): Promise<Result> {
  return run(() => webNeonEditor({ kind: "schedulePublish", documentId, publishAt }));
}

export async function cancelScheduledPublish(documentId: string): Promise<Result> {
  return run(() => webNeonEditor({ kind: "cancelSchedule", documentId }));
}

export async function patchPublication(documentId: string, nextState: ContentState, scheduledPublishAt?: string | null): Promise<Result> {
  return run(async () => {
    const state = checkedState(nextState);
    if (typeof scheduledPublishAt === "string") {
      if (state !== "draft") throw new DbError("Only drafts can be scheduled.", "invalid");
      return webNeonEditor({ kind: "schedulePublish", documentId, publishAt: scheduledPublishAt });
    }
    if (state !== "draft" || scheduledPublishAt !== null) {
      return webNeonEditor({ kind: "publication", documentId, nextState: state });
    }
    // A draft with a null schedule: cancel it, or move a private or public document to draft.
    const { document } = await webNeonEditor({ kind: "open", documentId });
    return document.contentState === "draft"
      ? webNeonEditor({ kind: "cancelSchedule", documentId })
      : webNeonEditor({ kind: "publication", documentId, nextState: "draft" });
  });
}
