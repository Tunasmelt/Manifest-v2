// FEAT-011 (ADR-008, Phase 8 step 12): comments, polls and votes through POST /editor/interact. Imports no Firebase module.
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

export interface InteractionCounts { commentCount: number; pollVoteCount: number }

export interface AddCommentInput { documentId: string; pageId: string; blockId: string; body: string }
export interface CreatePollInput { documentId: string; afterPageIndex: number; afterPageId?: string; question: string; options: string[] }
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

/** The Firebase callable's commands, kept for functions/src until FEAT-025. */
export type ReaderInteraction =
  | { kind: "listComments"; documentId: string; pageId: string }
  | ({ kind: "addComment" } & AddCommentInput)
  | { kind: "deleteComment"; documentId: string; commentId: string }
  | { kind: "listPolls"; documentId: string }
  | ({ kind: "setPollVote" } & SetPollVoteInput);

/** POST /editor/interact commands of the Neon editor. */
export type InteractionCommand =
  | { kind: "comments"; documentId: string; pageId: string }
  | ({ kind: "addComment" } & AddCommentInput)
  | { kind: "deleteComment"; documentId: string; commentId: string }
  | { kind: "polls"; documentId: string }
  | ({ kind: "createPoll" } & CreatePollInput)
  | ({ kind: "vote" } & SetPollVoteInput)
  | { kind: "counts"; documentId: string };

export type InteractionResults = {
  comments: Comment[];
  addComment: Comment;
  deleteComment: null;
  polls: Poll[];
  createPoll: Poll;
  vote: Poll;
  counts: InteractionCounts;
};

/** Answers a POST /editor/interact response, or throws the DbError kind its status maps to. */
export async function interactionAnswer<C extends InteractionCommand>(response: Response): Promise<InteractionResults[C["kind"]]> {
  const payload = await response.json().catch(() => null) as { data?: unknown; error?: unknown } | null;
  if (response.ok && payload && "data" in payload) return payload.data as InteractionResults[C["kind"]];
  const message = typeof payload?.error === "string" ? payload.error : "The Neon editor could not complete the request.";
  switch (response.status) {
    case 400: throw new DbError(message, "invalid");
    case 401:
    case 403: throw new DbError(message, "forbidden");
    case 404: throw new DbError(message, "not-found");
    case 409: throw new DbError(message, "conflict");
    case 429:
    case 502:
    case 503:
    case 504: throw new DbError(message, "network");
    default: throw new DbError(message, "unknown");
  }
}
