// FEAT-011 comments, polls and votes on Postgres (ADR-008, Phase 8 step 12). Imports no Firebase module.
import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { DbError } from "../../packages/db/src/errors";
import type {
  AddCommentInput, Comment, CreatePollInput, InteractionCounts, Poll, SetPollVoteInput,
} from "../../packages/db/src/interactions";

export type { AddCommentInput, Comment, CreatePollInput, InteractionCounts, Poll, SetPollVoteInput };

type Db = Pool | PoolClient;
type Uid = string | null | undefined;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function transaction<T>(pool: Pool, run: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query("begin");
    const result = await run(client);
    await client.query("commit");
    return result;
  } catch (error) {
    try {
      await client.query("rollback");
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    client.release(discard);
  }
}

function writer(uid: Uid): string {
  if (typeof uid !== "string" || !uid || uid.length > 128) {
    throw new DbError("Sign in to comment, vote or add a poll.", "forbidden");
  }
  return uid;
}

function idOf(value: unknown, message: string, kind: "invalid" | "not-found"): string {
  if (typeof value !== "string" || !UUID.test(value)) throw new DbError(message, kind);
  return value.toLowerCase();
}

const documentIdOf = (value: unknown) => idOf(value, "Document not found.", "not-found");

function cleanText(value: unknown, limit: number, label: string): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > limit) throw new DbError(`${label} must be between 1 and ${limit} characters.`, "invalid");
  return text;
}

async function documentOf(db: Db, documentId: string, lock = ""): Promise<{ owner_id: string; content_state: string }> {
  const { rows } = await db.query<{ owner_id: string; content_state: string }>(
    `select owner_id, content_state from manifest_editor.documents where id = $1 ${lock}`, [documentId],
  );
  if (!rows[0]) throw new DbError("Document not found.", "not-found");
  return rows[0];
}

async function publicDocument(db: Db, documentId: string, lock = "") {
  const document = await documentOf(db, documentId, lock);
  if (document.content_state !== "public") throw new DbError("This document is not public.", "forbidden");
  return document;
}

async function requireProfile(db: Db, uid: string) {
  const { rowCount } = await db.query("select 1 from manifest.profiles where id = $1", [uid]);
  if (!rowCount) throw new DbError("Choose a username before commenting or voting.", "not-found");
}

interface CommentRow {
  id: string; block_id: string; body: string; created_at: Date; user_id: string;
  username: string; display_name: string; avatar_url: string | null;
}

function toComment(row: CommentRow): Comment {
  return {
    id: row.id, blockId: row.block_id, body: row.body, createdAt: row.created_at.toISOString(), userId: row.user_id,
    author: {
      username: row.username, displayName: row.display_name,
      ...(typeof row.avatar_url === "string" && { avatarUrl: row.avatar_url }),
    },
  };
}

const COMMENTS = `select c.id, c.block_id, c.body, c.created_at, c.user_id,
    pr.username, pr.display_name, to_jsonb(pr) ->> 'avatar_url' as avatar_url
  from manifest_editor.comments c join manifest.profiles pr on pr.id = c.user_id`;

/** Adds a comment to a block of a public document's page. */
export async function addComment(pool: Pool, uid: Uid, input: AddCommentInput): Promise<Comment> {
  const user = writer(uid);
  const body = cleanText(input?.body, 500, "Comment");
  const documentId = documentIdOf(input.documentId);
  const pageId = idOf(input.pageId, "Page not found.", "not-found");
  if (typeof input.blockId !== "string" || !input.blockId || input.blockId.length > 200) {
    throw new DbError("Block not found.", "not-found");
  }
  return transaction(pool, async (client) => {
    await publicDocument(client, documentId, "for share");
    const page = await client.query(
      `select 1 from manifest_editor.pages
       where id = $1 and document_id = $2 and content -> 'blocks' @> jsonb_build_array(jsonb_build_object('id', $3::text))`,
      [pageId, documentId, input.blockId],
    );
    if (!page.rowCount) throw new DbError("Block not found.", "not-found");
    await requireProfile(client, user);
    const id = randomUUID();
    await client.query(
      `insert into manifest_editor.comments (id, document_id, page_id, block_id, user_id, body) values ($1, $2, $3, $4, $5, $6)`,
      [id, documentId, pageId, input.blockId, user, body],
    );
    const { rows } = await client.query<CommentRow>(`${COMMENTS} where c.id = $1`, [id]);
    return toComment(rows[0]!);
  });
}

/** A public document page's comments, oldest first. */
export async function listComments(pool: Pool, documentId: unknown, pageId: unknown): Promise<Comment[]> {
  const document = documentIdOf(documentId);
  const page = idOf(pageId, "Page not found.", "not-found");
  await publicDocument(pool, document);
  const found = await pool.query("select 1 from manifest_editor.pages where id = $1 and document_id = $2", [page, document]);
  if (!found.rowCount) throw new DbError("Page not found.", "not-found");
  const { rows } = await pool.query<CommentRow>(
    `${COMMENTS} where c.document_id = $1 and c.page_id = $2 order by c.created_at, c.id`, [document, page],
  );
  return rows.map(toComment);
}

/** Deletes the caller's own comment; a missing comment changes nothing. */
export async function deleteComment(pool: Pool, uid: Uid, documentId: unknown, commentId: unknown): Promise<void> {
  const user = writer(uid);
  const document = documentIdOf(documentId);
  const comment = idOf(commentId, "Invalid comment ID.", "invalid");
  await transaction(pool, async (client) => {
    await documentOf(client, document);
    const { rows } = await client.query<{ user_id: string }>(
      "select user_id from manifest_editor.comments where id = $1 and document_id = $2 for update", [comment, document],
    );
    if (!rows[0]) return;
    if (rows[0].user_id !== user) throw new DbError("Only the reader who wrote a comment can delete it.", "forbidden");
    await client.query("delete from manifest_editor.comments where id = $1", [comment]);
  });
}

interface PollRow {
  id: string; question: string; after_page_index: number;
  options: { id: string; label: string; votes: number }[]; my_voted_option: string | null;
}

async function readPolls(db: Db, documentId: string, uid: string | null, pollId: string | null = null): Promise<Poll[]> {
  const { rows } = await db.query<PollRow>(
    `select p.id, p.question, pg.position as after_page_index,
       coalesce((select json_agg(json_build_object('id', o.id, 'label', o.label, 'votes',
           (select count(*)::integer from manifest_editor.poll_votes v where v.poll_id = o.poll_id and v.option_id = o.id))
           order by o.position)
         from manifest_editor.poll_options o where o.poll_id = p.id), '[]'::json) as options,
       case when $2::text is null then null
         else (select v.option_id::text from manifest_editor.poll_votes v where v.poll_id = p.id and v.user_id = $2) end
         as my_voted_option
     from manifest_editor.polls p join manifest_editor.pages pg on pg.id = p.page_id
     where p.document_id = $1 and ($3::uuid is null or p.id = $3)
     order by pg.position, p.created_at, p.id`,
    [documentId, uid, pollId],
  );
  return rows.map((row) => ({
    id: row.id, afterPageIndex: row.after_page_index, question: row.question, options: row.options,
    myVotedOption: row.my_voted_option ?? null,
  }));
}

/** Adds a poll after a page; only the document's owner, before or after publication. */
export async function createPoll(pool: Pool, uid: Uid, input: CreatePollInput): Promise<Poll> {
  const user = writer(uid);
  const question = cleanText(input?.question, 300, "Question");
  if (!Number.isInteger(input.afterPageIndex) || input.afterPageIndex < 0) throw new DbError("Invalid page position.", "invalid");
  if (!Array.isArray(input.options) || input.options.length < 2 || input.options.length > 6) {
    throw new DbError("Choose between two and six options.", "invalid");
  }
  const labels = input.options.map((label) => cleanText(label, 100, "Option"));
  const documentId = documentIdOf(input.documentId);
  const afterPageId = input.afterPageId === undefined ? undefined : idOf(input.afterPageId, "Invalid poll page ID.", "invalid");
  return transaction(pool, async (client) => {
    const document = await documentOf(client, documentId, "for update");
    if (document.owner_id !== user) throw new DbError("Only the document author can add a poll.", "forbidden");
    const { rows } = await client.query<{ id: string }>(
      "select id from manifest_editor.pages where document_id = $1 and position = $2", [documentId, input.afterPageIndex],
    );
    if (!rows[0]) throw new DbError("Page not found.", "not-found");
    if (afterPageId !== undefined && rows[0].id !== afterPageId) {
      throw new DbError("Page order changed. Choose the poll page again.", "conflict");
    }
    const id = randomUUID();
    await client.query(
      "insert into manifest_editor.polls (id, document_id, page_id, question) values ($1, $2, $3, $4)",
      [id, documentId, rows[0].id, question],
    );
    const options = labels.map((label) => ({ id: randomUUID(), label, votes: 0 }));
    await client.query(
      `insert into manifest_editor.poll_options (id, poll_id, position, label)
       select option.id, $1, (option.ordinality - 1)::integer, option.label
       from unnest($2::uuid[], $3::text[]) with ordinality as option(id, label, ordinality)`,
      [id, options.map((option) => option.id), labels],
    );
    return { id, afterPageIndex: input.afterPageIndex, question, options, myVotedOption: null };
  });
}

/** A public document's polls with tallies and only the viewer's own vote (null signed out). */
export async function listPolls(pool: Pool, documentId: unknown, uid?: Uid): Promise<Poll[]> {
  const document = documentIdOf(documentId);
  await publicDocument(pool, document);
  return readPolls(pool, document, typeof uid === "string" && uid ? uid : null);
}

/** Casts, moves or (optionId null) retracts the caller's one vote, and answers the updated poll. */
export async function setPollVote(pool: Pool, uid: Uid, input: SetPollVoteInput): Promise<Poll> {
  const user = writer(uid);
  const pollId = idOf(input?.pollId, "Invalid poll.", "invalid");
  const optionId = input.optionId === null ? null : idOf(input.optionId, "Invalid poll option.", "invalid");
  const documentId = documentIdOf(input.documentId);
  return transaction(pool, async (client) => {
    await publicDocument(client, documentId, "for share");
    const poll = await client.query("select 1 from manifest_editor.polls where id = $1 and document_id = $2", [pollId, documentId]);
    if (!poll.rowCount) throw new DbError("Poll not found.", "not-found");
    if (optionId === null) {
      await client.query("delete from manifest_editor.poll_votes where poll_id = $1 and user_id = $2", [pollId, user]);
    } else {
      const option = await client.query(
        "select 1 from manifest_editor.poll_options where poll_id = $1 and id = $2", [pollId, optionId],
      );
      if (!option.rowCount) throw new DbError("Option not found in this poll.", "invalid");
      await requireProfile(client, user);
      await client.query(
        `insert into manifest_editor.poll_votes (poll_id, user_id, option_id) values ($1, $2, $3)
         on conflict (poll_id, user_id) do update set option_id = excluded.option_id
         where manifest_editor.poll_votes.option_id <> excluded.option_id`,
        [pollId, user, optionId],
      );
    }
    const [updated] = await readPolls(client, documentId, user, pollId);
    if (!updated) throw new DbError("Poll not found.", "not-found");
    return updated;
  });
}

/** A public document's comment count and total poll votes, counted from their rows. */
export async function readInteractionCounts(pool: Pool, documentId: unknown): Promise<InteractionCounts> {
  const document = documentIdOf(documentId);
  await publicDocument(pool, document);
  const { rows } = await pool.query<{ comment_count: number; poll_vote_count: number }>(
    `select (select count(*)::integer from manifest_editor.comments where document_id = $1) as comment_count,
            (select count(*)::integer from manifest_editor.poll_votes v
               join manifest_editor.polls p on p.id = v.poll_id where p.document_id = $1) as poll_vote_count`,
    [document],
  );
  return { commentCount: rows[0]!.comment_count, pollVoteCount: rows[0]!.poll_vote_count };
}

/** Commands that need a session; comments, polls and counts answer signed out too. */
export const SIGNED_IN_INTERACTIONS = new Set(["addComment", "deleteComment", "createPoll", "vote"]);

/** One POST /editor/interact command; `uid` is null signed out. Writes with no result answer null. */
export async function interactionCommand(pool: Pool, uid: string | null, command: Record<string, unknown>): Promise<unknown> {
  const input = command as never;
  switch (command.kind) {
    case "comments": return listComments(pool, command.documentId, command.pageId);
    case "addComment": return addComment(pool, uid, input);
    case "deleteComment":
      await deleteComment(pool, uid, command.documentId, command.commentId);
      return null;
    case "polls": return listPolls(pool, command.documentId, uid);
    case "createPoll": return createPoll(pool, uid, input);
    case "vote": return setPollVote(pool, uid, input);
    case "counts": return readInteractionCounts(pool, command.documentId);
    default: throw new DbError("Unknown interaction command.", "invalid");
  }
}
