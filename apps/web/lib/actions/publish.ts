"use server";

import { currentAccount, firebaseDb } from "@/lib/server/firebase";
import type { Publication } from "@manifest/db/publish";
import { DbError, type DbErrorKind } from "../../../../packages/db/src/errors";
import { ContentStateSchema, type ContentState } from "../../../../packages/types/src/document";
import {
  cancelDocumentPublish, patchDocumentPublication, scheduleDocumentPublish, transitionDocument,
} from "../../../../functions/src/publish";

type MoodTag = keyof typeof firebaseMood;
type Result = { ok: true; publication: Publication } | { error: string; kind: DbErrorKind };
type Intent =
  | { kind: "transition"; nextState: ContentState; mood?: MoodTag | null }
  | { kind: "schedule"; publishAt: string }
  | { kind: "cancel" }
  | { kind: "patch"; nextState: ContentState; scheduledPublishAt?: string | null };

const firebaseMood = {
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
    if (!account) throw new DbError("Sign in to publish.", "forbidden");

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
