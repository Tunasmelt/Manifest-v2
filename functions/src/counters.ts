import { randomUUID } from "node:crypto";
import type { DocumentSnapshot, Firestore } from "firebase-admin/firestore";
import { DbError } from "../../packages/db/src/errors";
import type { AddCommentInput, Comment, CreatePollInput, Poll, SetPollVoteInput } from "../../packages/db/src/interactions";
import { DocumentSchema, PageSchema } from "../../packages/types/src/document";
import { ProfileSchema } from "../../packages/types/src/profile";

export type { AddCommentInput, Comment, CreatePollInput, Poll, SetPollVoteInput } from "../../packages/db/src/interactions";

type StoredPoll = Pick<Poll, "question" | "options"> & { pageId: string };

function documentRef(db: Firestore, id: string) {
  if (!DocumentSchema.shape.id.safeParse(id).success) throw new DbError("Invalid document ID.", "invalid");
  return db.collection("documents").doc(id);
}

function requireDocument(snapshot: DocumentSnapshot | undefined, publicOnly = true): asserts snapshot is DocumentSnapshot {
  if (!snapshot?.exists || snapshot.get("deleting")) throw new DbError("Document not found.", "not-found");
  if (publicOnly && snapshot.get("contentState") !== "public") {
    throw new DbError("This document is not public.", "forbidden");
  }
}

function requireUid(uid: string) {
  if (!uid) throw new DbError("Sign in to interact with this document.", "forbidden");
}

function requirePageId(pageId: string) {
  if (!PageSchema.shape.id.safeParse(pageId).success) throw new DbError("Invalid page ID.", "invalid");
}

function cleanText(value: unknown, limit: number, label: string): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > limit) {
    throw new DbError(label + " must be between 1 and " + limit + " characters.", "invalid");
  }
  return value.trim();
}

export async function addComment(db: Firestore, uid: string, input: AddCommentInput): Promise<Comment> {
  requireUid(uid);
  const body = cleanText(input.body, 500, "Comment");
  const doc = documentRef(db, input.documentId);
  requirePageId(input.pageId);
  const page = doc.collection("pages").doc(input.pageId);
  const profile = db.collection("users").doc(uid);
  const comment = doc.collection("comments").doc(randomUUID());
  const createdAt = new Date().toISOString();

  return db.runTransaction(async (tx) => {
    const [document, pageSnapshot, profileSnapshot] = await tx.getAll(doc, page, profile);
    requireDocument(document);
    const parsedPage = PageSchema.safeParse(pageSnapshot?.data());
    if (!parsedPage.success || !parsedPage.data.content.blocks.some(block => block.id === input.blockId)) {
      throw new DbError("Block not found.", "not-found");
    }
    const parsedProfile = ProfileSchema.safeParse(profileSnapshot?.data());
    if (!parsedProfile.success) throw new DbError("Reader profile not found.", "not-found");
    const { username, displayName, avatarUrl } = parsedProfile.data;
    const result = {
      id: comment.id, blockId: input.blockId, body, userId: uid, createdAt,
      author: { username, displayName, ...(avatarUrl && { avatarUrl }) },
    };
    tx.create(comment, { ...result, pageId: input.pageId });
    tx.update(doc, { commentCount: (document.get("commentCount") ?? 0) + 1 });
    return result;
  });
}

export async function listComments(db: Firestore, documentId: string, pageId: string): Promise<Comment[]> {
  const doc = documentRef(db, documentId);
  requirePageId(pageId);
  return db.runTransaction(async (tx) => {
    requireDocument(await tx.get(doc));
    if (!(await tx.get(doc.collection("pages").doc(pageId))).exists) throw new DbError("Page not found.", "not-found");
    const rows = await tx.get(doc.collection("comments").where("pageId", "==", pageId));
    return rows.docs.map(row => {
      const { blockId, body, createdAt, userId, author } = row.data() as Comment;
      return { id: row.id, blockId, body, createdAt, userId, author };
    }).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  }, { readOnly: true });
}

export async function deleteComment(db: Firestore, uid: string, documentId: string, commentId: string): Promise<void> {
  requireUid(uid);
  const doc = documentRef(db, documentId);
  if (!DocumentSchema.shape.id.safeParse(commentId).success) throw new DbError("Invalid comment ID.", "invalid");
  const comment = doc.collection("comments").doc(commentId);

  await db.runTransaction(async (tx) => {
    const [document, stored] = await tx.getAll(doc, comment);
    requireDocument(document, false);
    if (!stored?.exists) return;
    if (stored.get("userId") !== uid) throw new DbError("Only the reader who wrote a comment can delete it.", "forbidden");
    tx.delete(comment);
    tx.update(doc, { commentCount: Math.max(0, (document.get("commentCount") ?? 0) - 1) });
  });
}

export async function createPoll(db: Firestore, uid: string, input: CreatePollInput): Promise<Poll> {
  requireUid(uid);
  const doc = documentRef(db, input.documentId);
  const question = cleanText(input.question, 300, "Question");
  if (!Number.isInteger(input.afterPageIndex) || input.afterPageIndex < 0) throw new DbError("Invalid page position.", "invalid");
  if (!Array.isArray(input.options) || input.options.length < 2 || input.options.length > 6) {
    throw new DbError("Choose between two and six options.", "invalid");
  }
  const options = input.options.map(label => ({ id: randomUUID(), label: cleanText(label, 100, "Option"), votes: 0 }));
  const poll = doc.collection("polls").doc(randomUUID());

  return db.runTransaction(async (tx) => {
    const document = await tx.get(doc);
    requireDocument(document, false);
    if (document.get("ownerId") !== uid) throw new DbError("Only the document author can create a poll.", "forbidden");
    const pages = await tx.get(doc.collection("pages").where("position", "==", input.afterPageIndex).limit(1));
    if (pages.empty) throw new DbError("Page not found.", "not-found");
    tx.create(poll, { pageId: pages.docs[0]!.id, question, options } satisfies StoredPoll);
    return { id: poll.id, question, options, afterPageIndex: input.afterPageIndex, myVotedOption: null };
  });
}

export async function listPolls(db: Firestore, documentId: string, uid?: string): Promise<Poll[]> {
  const doc = documentRef(db, documentId);
  return db.runTransaction(async (tx) => {
    requireDocument(await tx.get(doc));
    const polls = await tx.get(doc.collection("polls"));
    if (polls.empty) return [];
    const pages = await tx.get(doc.collection("pages").select("position"));
    const positions = new Map(pages.docs.map(page => [page.id, page.get("position") as number]));
    const votes = uid ? await tx.getAll(...polls.docs.map(poll => poll.ref.collection("votes").doc(uid))) : [];

    return polls.docs.flatMap((poll, index) => {
      const { pageId, question, options } = poll.data() as StoredPoll;
      const afterPageIndex = positions.get(pageId);
      return afterPageIndex === undefined ? [] : [{
        id: poll.id, question, options, afterPageIndex, myVotedOption: votes[index]?.get("optionId") ?? null,
      }];
    }).sort((a, b) => a.afterPageIndex - b.afterPageIndex || a.id.localeCompare(b.id));
  }, { readOnly: true });
}

export async function setPollVote(db: Firestore, uid: string, input: SetPollVoteInput): Promise<Poll> {
  requireUid(uid);
  const doc = documentRef(db, input.documentId);
  const { pollId, optionId } = input;
  if (!DocumentSchema.shape.id.safeParse(pollId).success || (optionId !== null && typeof optionId !== "string")) {
    throw new DbError("Invalid poll or option.", "invalid");
  }
  const poll = doc.collection("polls").doc(pollId);
  const vote = poll.collection("votes").doc(uid);

  return db.runTransaction(async (tx) => {
    const [document, stored, oldVote] = await tx.getAll(doc, poll, vote);
    requireDocument(document);
    const record = stored?.data() as StoredPoll | undefined;
    if (!record) throw new DbError("Poll not found.", "not-found");
    const page = await tx.get(doc.collection("pages").doc(record.pageId));
    if (!page.exists) throw new DbError("Page not found.", "not-found");
    if (optionId !== null && !record.options.some(option => option.id === optionId)) {
      throw new DbError("Option not found in this poll.", "invalid");
    }
    const previous = oldVote?.get("optionId") ?? null;
    const options = previous === optionId ? record.options : record.options.map(option => ({
      ...option,
      votes: Math.max(0, option.votes + Number(option.id === optionId) - Number(option.id === previous)),
    }));

    if (previous !== optionId) {
      const storedCount: unknown = document.get("pollVoteCount");
      const hasCount = typeof storedCount === "number" && Number.isSafeInteger(storedCount) && storedCount >= 0;
      const total = hasCount ? storedCount : (await tx.get(doc.collection("polls").select("options"))).docs.reduce(
        (sum, row) => sum + (row.get("options") as StoredPoll["options"]).reduce((count, option) => count + option.votes, 0), 0,
      );
      const change = Number(optionId !== null) - Number(previous !== null);
      if (optionId === null) tx.delete(vote);
      else tx.set(vote, { optionId });
      tx.update(poll, { options });
      if (change || !hasCount) tx.update(doc, { pollVoteCount: Math.max(0, total + change) });
    }
    return { id: pollId, afterPageIndex: page.get("position"), question: record.question, options, myVotedOption: optionId };
  });
}
