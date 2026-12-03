import { httpsCallable, type Functions } from "firebase/functions";
import { DbError } from "./errors";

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

export function commentRow(comment: Comment) {
  return {
    id: comment.id,
    block_id: comment.blockId,
    body: comment.body,
    created_at: comment.createdAt,
    user_id: comment.userId,
    profiles: {
      username: comment.author.username,
      display_name: comment.author.displayName,
      avatar_url: comment.author.avatarUrl ?? null,
    },
  };
}

export function pollRow({ afterPageIndex, ...poll }: Poll) {
  return { ...poll, after_page_index: afterPageIndex };
}

export type ReaderInteraction =
  | { kind: "listComments"; documentId: string; pageId: string }
  | ({ kind: "addComment" } & AddCommentInput)
  | { kind: "deleteComment"; documentId: string; commentId: string }
  | { kind: "listPolls"; documentId: string }
  | ({ kind: "setPollVote" } & SetPollVoteInput);

type InteractionResults = {
  listComments: Comment[];
  addComment: Comment;
  deleteComment: null;
  listPolls: Poll[];
  setPollVote: Poll;
};

export async function sendReaderInteraction<C extends ReaderInteraction>(
  functions: Functions, command: C,
): Promise<InteractionResults[C["kind"]]> {
  try {
    return (await httpsCallable<C, InteractionResults[C["kind"]]>(functions, "readerInteractions")(command)).data;
  } catch (error) {
    throw DbError.from(error);
  }
}
