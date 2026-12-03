import { randomUUID } from "node:crypto";
import { FieldValue, type DocumentSnapshot, type Firestore, type Query, type Transaction } from "firebase-admin/firestore";
import { canSchedule, canTransition, isMood } from "../../packages/core/src";
import { DbError } from "../../packages/db/src/errors";
import type { Publication } from "../../packages/db/src/publish";
import { ContentStateSchema, DocumentSchema, type ContentState } from "../../packages/types/src/document";

import { authorSummary, searchFields } from "./search";
import { draftAccessRef, storedDraftToken } from "./drafts";

export type { Publication } from "../../packages/db/src/publish";

function readPublication(snapshot: DocumentSnapshot, access: DocumentSnapshot): Publication {
  const state = ContentStateSchema.safeParse(snapshot.get("contentState"));
  if (!state.success) throw new DbError("Invalid stored content state.", "invalid");
  return {
    contentState: state.data,
    draftToken: storedDraftToken(access, snapshot),
    scheduledPublishAt: snapshot.get("scheduledPublishAt") ?? null,
    publishedAt: snapshot.get("publishedAt") ?? null,
  };
}

async function writePublication(
  db: Firestore, transaction: Transaction, snapshot: DocumentSnapshot, publication: Publication, now: Date, mood?: string | null,
) {
  const profile = publication.contentState === "public"
    ? await transaction.get(db.collection("users").doc(snapshot.get("ownerId")))
    : null;
  const summary = (profile && authorSummary(profile)) ?? snapshot.get("authorSummary");
  const index = publication.contentState === "public"
    ? searchFields(snapshot, summary)
    : { searchTokens: FieldValue.delete() };
  const previous = Date.parse(snapshot.get("updatedAt"));
  const updatedAt = new Date(Math.max(now.getTime(), Number.isFinite(previous) ? previous + 1 : 0)).toISOString();
  if (publication.draftToken) transaction.set(draftAccessRef(snapshot.ref), { draftToken: publication.draftToken });
  transaction.update(snapshot.ref, {
    contentState: publication.contentState,
    draftToken: FieldValue.delete(),
    scheduledPublishAt: publication.scheduledPublishAt ?? FieldValue.delete(),
    publishedAt: publication.publishedAt ?? FieldValue.delete(),
    publishingManaged: true,
    ...index,
    updatedAt,
    ...(mood !== undefined && { mood: mood ?? FieldValue.delete() }),
  });
}

function updatePublication(
  db: Firestore, uid: string, id: string, now: Date,
  update: (publication: Publication) => Publication, mood?: string | null,
): Promise<Publication> {
  if (!uid) throw new DbError("Sign in to publish.", "forbidden");
  if (!DocumentSchema.shape.id.safeParse(id).success) throw new DbError("Invalid document ID.", "invalid");
  const ref = db.collection("documents").doc(id);
  return db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) throw new DbError("Document not found.", "not-found");
    if (snapshot.get("ownerId") !== uid) throw new DbError("Only the author can change publication.", "forbidden");
    if (snapshot.get("deleting")) throw new DbError("This document is being deleted.", "conflict");
    const access = await transaction.get(draftAccessRef(snapshot.ref));
    const publication = update(readPublication(snapshot, access));
    await writePublication(db, transaction, snapshot, publication, now, mood);
    return publication;
  });
}

function transition(publication: Publication, nextState: ContentState, now: Date): Publication {
  const result = canTransition(publication.contentState, nextState);
  if (!result.ok) throw new DbError(result.reason, "invalid");
  return {
    contentState: nextState,
    draftToken: publication.draftToken ?? (nextState === "draft" ? randomUUID() : null),
    scheduledPublishAt: null,
    publishedAt: publication.publishedAt ?? (nextState === "public" ? now.toISOString() : null),
  };
}

export function transitionDocument(
  db: Firestore, uid: string, id: string, nextState: ContentState, now = new Date(), mood?: string | null,
): Promise<Publication> {
  if (!ContentStateSchema.safeParse(nextState).success ||
      (mood !== undefined && (nextState !== "public" || (mood !== null && (typeof mood !== "string" || !isMood(mood)))))) {
    return Promise.reject(new DbError("Invalid publication options.", "invalid"));
  }
  return updatePublication(db, uid, id, now, (current) => transition(current, nextState, now), mood);
}

export function scheduleDocumentPublish(
  db: Firestore, uid: string, id: string, publishAt: string, now = new Date(),
): Promise<Publication> {
  if (typeof publishAt !== "string" || !DocumentSchema.shape.scheduledPublishAt.safeParse(publishAt).success) {
    return Promise.reject(new DbError("Choose a valid publish time.", "invalid"));
  }
  const time = new Date(publishAt);
  return updatePublication(db, uid, id, now, (current) => {
    const draft = current.contentState === "private" ? transition(current, "draft", now) : current;
    const scheduled = canSchedule(draft.contentState, time, now);
    if (!scheduled.ok) throw new DbError(scheduled.reason, "invalid");
    return { ...draft, draftToken: draft.draftToken ?? randomUUID(), scheduledPublishAt: time.toISOString() };
  });
}

export function cancelDocumentPublish(db: Firestore, uid: string, id: string, now = new Date()): Promise<Publication> {
  return updatePublication(db, uid, id, now, (current) => {
    if (current.contentState !== "draft") throw new DbError("Only drafts can have a schedule.", "invalid");
    return { ...current, scheduledPublishAt: null };
  });
}

export async function patchDocumentPublication(
  db: Firestore, uid: string, id: string, nextState: ContentState, scheduledPublishAt?: string | null,
): Promise<Publication> {
  if (typeof scheduledPublishAt === "string") {
    if (nextState !== "draft") throw new DbError("Only drafts can be scheduled.", "invalid");
    return scheduleDocumentPublish(db, uid, id, scheduledPublishAt);
  }
  if (nextState !== "draft" || scheduledPublishAt !== null) {
    return transitionDocument(db, uid, id, nextState);
  }
  const now = new Date();
  return updatePublication(db, uid, id, now, (current) => current.contentState === "draft"
    ? { ...current, scheduledPublishAt: null }
    : transition(current, "draft", now));
}

export async function publishScheduledDocuments(db: Firestore, now = new Date()): Promise<number> {
  const due = db.collection("documents")
    .where("contentState", "==", "draft")
    .where("scheduledPublishAt", "<=", now.toISOString())
    .orderBy("scheduledPublishAt");
  let next: Query = due.limit(25);
  let count = 0;
  for (;;) {
    const batch = await next.get();
    if (batch.empty) return count;
    const published = await Promise.all(batch.docs.map(({ ref }) => db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists || snapshot.get("deleting") || snapshot.get("contentState") !== "draft") return false;
      const access = await transaction.get(draftAccessRef(snapshot.ref));
      const publication = readPublication(snapshot, access);
      const time = Date.parse(publication.scheduledPublishAt ?? "");
      if (!Number.isFinite(time) || time > now.getTime()) return false;
      await writePublication(db, transaction, snapshot, transition(publication, "public", now), now);
      return true;
    })));
    count += published.filter(Boolean).length;
    next = due.startAfter(batch.docs[batch.docs.length - 1]).limit(25);
  }
}
