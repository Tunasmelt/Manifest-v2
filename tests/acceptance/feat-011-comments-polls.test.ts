import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { addComment, createPoll, deleteComment, listComments, listPolls, setPollVote } from "../../functions/src/counters";
import type { Document, Page } from "../../packages/types/src/document";

const projectId = "demo-manifest-feat011";
const authorUid = "feat011-author";
const readerUid = "feat011-reader";
const otherUid = "feat011-other";
const documentId = "00000000-0000-4000-8000-000000000011";
const pageId = "00000000-0000-4000-8000-000000000111";
const blockId = "00000000-0000-4000-8000-000000001111";
const createdAt = "2026-01-01T00:00:00.000Z";
const comment = { documentId, pageId, blockId, body: "The last sentence stayed with me." };
const pollInput = {
  documentId,
  afterPageIndex: 0,
  question: "Which path should we take?",
  options: ["Along the river", "Over the hill"],
};

let environment: RulesTestEnvironment;
let app: App;
let db: Firestore;

beforeAll(async () => {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  const endpoint = host && new URL("http://" + host);
  if (!endpoint || !["127.0.0.1", "localhost"].includes(endpoint.hostname) || !endpoint.port) {
    throw new Error("Comments and polls acceptance tests require a local Firestore emulator.");
  }
  environment = await initializeTestEnvironment({
    projectId,
    firestore: { host: endpoint.hostname, port: Number(endpoint.port) },
  });
  app = initializeApp({ projectId }, projectId);
  db = getFirestore(app);
});

beforeEach(async () => {
  const document = {
    id: documentId,
    ownerId: authorUid,
    title: "A walk by the river",
    format: "portrait",
    typographyPreset: "journal",
    contentState: "public",
    wordCount: 6,
    pageCount: 1,
    publishedAt: createdAt,
    createdAt,
    updatedAt: createdAt,
    commentCount: 0,
  } satisfies Document & { commentCount: number };
  const page: Page = {
    id: pageId,
    documentId,
    position: 0,
    content: {
      blocks: [{
        type: "text",
        id: blockId,
        x: 24,
        y: 32,
        width: 320,
        content: JSON.stringify({
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "We stopped to watch the river." }] }],
        }),
        alignment: "left",
      }],
    },
    createdAt,
    updatedAt: createdAt,
  };
  const ref = db.collection("documents").doc(documentId);
  const batch = db.batch().set(ref, document).set(ref.collection("pages").doc(pageId), page);
  for (const [uid, username, displayName] of [
    [authorUid, "river_writer", "River Writer"],
    [readerUid, "river_reader", "River Reader"],
    [otherUid, "other_reader", "Other Reader"],
  ]) {
    batch.set(db.collection("users").doc(uid), { id: uid, username, displayName, createdAt });
  }
  await batch.commit();
});

afterEach(async () => {
  await environment?.clearFirestore();
});

afterAll(async () => {
  await Promise.all([environment?.cleanup(), app && deleteApp(app)]);
});

it("[REQ-048.a] a public block comment is listed with the reader's username", async () => {
  const result = addComment(db, readerUid, { ...comment, body: "  " + comment.body + "  " });
  await expect(result).resolves.toMatchObject({ body: comment.body });
  const { id } = await result;
  await expect(listComments(db, documentId, pageId)).resolves.toMatchObject([{
    id,
    blockId,
    body: comment.body,
    userId: readerUid,
    author: { username: "river_reader" },
  }]);
});

it("[REQ-048.b] comments over 500 characters and comments on private documents are rejected", async () => {
  await expect(addComment(db, readerUid, { ...comment, body: "x".repeat(501) }))
    .rejects.toMatchObject({ kind: "invalid" });
  await expect(addComment(db, readerUid, { ...comment, body: "x".repeat(500) }))
    .resolves.toMatchObject({ body: "x".repeat(500) });
  await db.collection("documents").doc(documentId).update({ contentState: "private" });
  await expect(addComment(db, readerUid, comment)).rejects.toMatchObject({ kind: "forbidden" });
});

it("[REQ-049.a] adding and deleting a comment changes the document's comment count", async () => {
  const ref = db.collection("documents").doc(documentId);
  expect((await ref.get()).get("commentCount")).toBe(0);
  const result = addComment(db, readerUid, comment);
  await expect(result).resolves.toMatchObject({ body: comment.body });
  expect((await ref.get()).get("commentCount")).toBe(1);
  await expect(deleteComment(db, readerUid, documentId, (await result).id)).resolves.toBeUndefined();
  expect((await ref.get()).get("commentCount")).toBe(0);
  await expect(listComments(db, documentId, pageId)).resolves.toEqual([]);
});

it("[REQ-050.a] only the document's author can add a poll after a page", async () => {
  await expect(createPoll(db, readerUid, pollInput)).rejects.toMatchObject({ kind: "forbidden" });
  const result = createPoll(db, authorUid, pollInput);
  await expect(result).resolves.toMatchObject({
    afterPageIndex: 0,
    question: pollInput.question,
    options: pollInput.options.map((label) => ({ label, votes: 0 })),
  });
  await expect(listPolls(db, documentId)).resolves.toMatchObject([{ id: (await result).id }]);
});

it("[REQ-051.a] repeating a vote does not double-count and changing it moves one tally", async () => {
  const result = createPoll(db, authorUid, pollInput);
  await expect(result).resolves.toMatchObject({ question: pollInput.question });
  const { id: pollId, options: [river, hill] } = await result;
  const vote = (uid: string, optionId: string | null) => setPollVote(db, uid, { documentId, pollId, optionId });
  const totals = (riverVotes: number, hillVotes: number, myVotedOption: string | null) => ({
    id: pollId,
    options: [{ id: river.id, votes: riverVotes }, { id: hill.id, votes: hillVotes }],
    myVotedOption,
  });

  await Promise.all([vote(readerUid, river.id), vote(readerUid, river.id)]);
  await vote(otherUid, hill.id);
  await expect(listPolls(db, documentId, readerUid)).resolves.toMatchObject([totals(1, 1, river.id)]);
  await expect(vote(readerUid, hill.id)).resolves.toMatchObject(totals(0, 2, hill.id));
  await expect(listPolls(db, documentId)).resolves.toMatchObject([totals(0, 2, null)]);
  await expect(vote(readerUid, null)).resolves.toMatchObject(totals(0, 1, null));
  await expect(listPolls(db, documentId, otherUid)).resolves.toMatchObject([totals(0, 1, hill.id)]);
});

it("[EC-1] another user cannot delete a reader's comment", async () => {
  const result = addComment(db, readerUid, comment);
  await expect(result).resolves.toMatchObject({ body: comment.body });
  const { id } = await result;

  await expect(deleteComment(db, otherUid, documentId, id)).rejects.toMatchObject({ kind: "forbidden" });
  await expect(listComments(db, documentId, pageId)).resolves.toMatchObject([{ id, userId: readerUid }]);
});
