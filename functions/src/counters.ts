import type { Firestore } from "firebase-admin/firestore";
import { DbError } from "../../packages/db/src/errors";

export interface Comment {
  id: string;
  blockId: string;
  body: string;
  createdAt: string;
  userId: string;
  author: { username: string; displayName: string; avatarUrl?: string };
}
export interface Poll {
  id: string;
  afterPageIndex: number;
  question: string;
  options: { id: string; label: string; votes: number }[];
  myVotedOption: string | null;
}
export interface AddCommentInput { documentId: string; pageId: string; blockId: string; body: string }
export interface CreatePollInput { documentId: string; afterPageIndex: number; question: string; options: string[] }
export interface SetPollVoteInput { documentId: string; pollId: string; optionId: string | null }

function pending(): never {
  throw new DbError("Reader interactions are pending.", "unknown");
}

export async function addComment(_db: Firestore, _uid: string, _input: AddCommentInput): Promise<Comment> { pending(); }
export async function listComments(_db: Firestore, _documentId: string, _pageId: string): Promise<Comment[]> { pending(); }
export async function deleteComment(_db: Firestore, _uid: string, _documentId: string, _commentId: string): Promise<void> { pending(); }
export async function createPoll(_db: Firestore, _uid: string, _input: CreatePollInput): Promise<Poll> { pending(); }
export async function listPolls(_db: Firestore, _documentId: string, _uid?: string): Promise<Poll[]> { pending(); }
export async function setPollVote(_db: Firestore, _uid: string, _input: SetPollVoteInput): Promise<Poll> { pending(); }
