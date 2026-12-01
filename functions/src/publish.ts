import type { Firestore } from "firebase-admin/firestore";
import type { ContentState } from "../../packages/types/src/document";
import { DbError } from "../../packages/db/src/errors";

export interface Publication {
  contentState: ContentState;
  draftToken: string | null;
  scheduledPublishAt: string | null;
  publishedAt: string | null;
}

export async function transitionDocument(
  _db: Firestore, _uid: string, _id: string, _nextState: ContentState, _now?: Date,
): Promise<Publication> {
  throw new DbError("Publication transitions are unimplemented.", "unknown");
}

export async function scheduleDocumentPublish(
  _db: Firestore, _uid: string, _id: string, _publishAt: string, _now?: Date,
): Promise<Publication> {
  throw new DbError("Scheduling is unimplemented.", "unknown");
}

export async function cancelDocumentPublish(
  _db: Firestore, _uid: string, _id: string, _now?: Date,
): Promise<Publication> {
  throw new DbError("Cancelling publication is unimplemented.", "unknown");
}

export async function publishScheduledDocuments(_db: Firestore, _now?: Date): Promise<number> {
  throw new DbError("Scheduled publication is unimplemented.", "unknown");
}
