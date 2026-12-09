// FEAT-007 publication on Postgres (ADR-008, Phase 8 step 8). Imports no Firebase module.
import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { canSchedule, canTransition, isMood } from "../../packages/core/src";
import { DbError } from "../../packages/db/src/errors";
import { ContentStateSchema, DocumentSchema, type ContentState } from "../../packages/types/src/document";
import { documentAccess } from "./access";

export interface Publication {
  contentState: ContentState;
  draftToken: string | null;
  scheduledPublishAt: string | null;
  publishedAt: string | null;
}

interface PublicationRow {
  owner_id: string;
  content_state: ContentState;
  draft_token: string | null;
  scheduled_publish_at: Date | null;
  published_at: Date | null;
  updated_at: Date;
}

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

function toPublication(row: PublicationRow): Publication {
  return {
    contentState: row.content_state,
    draftToken: row.draft_token,
    scheduledPublishAt: row.scheduled_publish_at?.toISOString() ?? null,
    publishedAt: row.published_at?.toISOString() ?? null,
  };
}

function validNow(now: Date): Date {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) throw new DbError("Invalid time.", "invalid");
  return now;
}

async function updatePublication(
  pool: Pool, uid: string, id: string, now: Date,
  update: (publication: Publication) => Publication, mood?: string | null,
): Promise<Publication> {
  if (typeof uid !== "string" || !uid) throw new DbError("Sign in to publish.", "forbidden");
  if (!DocumentSchema.shape.id.safeParse(id).success) throw new DbError("Invalid document ID.", "invalid");
  validNow(now);
  return transaction(pool, async (client) => {
    const { rows } = await client.query<PublicationRow>(
      `select owner_id, content_state, draft_token, scheduled_publish_at, published_at, updated_at
       from manifest_editor.documents where id = $1 for update`, [id],
    );
    const row = rows[0];
    if (!row) throw new DbError("Document not found.", "not-found");
    if (!documentAccess({ ownerId: row.owner_id, contentState: row.content_state }, uid).manage) {
      throw new DbError("Only the author can change publication.", "forbidden");
    }
    const publication = update(toPublication(row));
    const updatedAt = new Date(Math.max(now.getTime(), row.updated_at.getTime() + 1));
    const values: unknown[] = [
      id, publication.contentState, publication.draftToken, publication.scheduledPublishAt, publication.publishedAt, updatedAt,
    ];
    if (mood !== undefined) values.push(mood);
    await client.query(
      `update manifest_editor.documents set content_state = $2, draft_token = $3, scheduled_publish_at = $4,
       published_at = $5, updated_at = $6${mood !== undefined ? ", mood = $7" : ""} where id = $1`, values,
    );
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

export async function transitionDocument(
  pool: Pool, uid: string, id: string, nextState: ContentState, now = new Date(), mood?: string | null,
): Promise<Publication> {
  if (!ContentStateSchema.safeParse(nextState).success ||
      (mood !== undefined && (nextState !== "public" || (mood !== null && (typeof mood !== "string" || !isMood(mood)))))) {
    throw new DbError("Invalid publication options.", "invalid");
  }
  return updatePublication(pool, uid, id, now, (current) => transition(current, nextState, now), mood);
}

export async function scheduleDocumentPublish(
  pool: Pool, uid: string, id: string, publishAt: string, now = new Date(),
): Promise<Publication> {
  if (typeof publishAt !== "string" || !DocumentSchema.shape.scheduledPublishAt.safeParse(publishAt).success) {
    throw new DbError("Choose a valid publish time.", "invalid");
  }
  const time = new Date(publishAt);
  return updatePublication(pool, uid, id, now, (current) => {
    const draft = current.contentState === "private" ? transition(current, "draft", now) : current;
    const scheduled = canSchedule(draft.contentState, time, now);
    if (!scheduled.ok) throw new DbError(scheduled.reason, "invalid");
    return { ...draft, draftToken: draft.draftToken ?? randomUUID(), scheduledPublishAt: time.toISOString() };
  });
}

export async function cancelDocumentPublish(pool: Pool, uid: string, id: string, now = new Date()): Promise<Publication> {
  return updatePublication(pool, uid, id, now, (current) => {
    if (current.contentState !== "draft") throw new DbError("Only drafts can have a schedule.", "invalid");
    return { ...current, scheduledPublishAt: null };
  });
}

// One statement: Postgres rechecks state and due time on each locked row, so a draft rolled back
// or rescheduled meanwhile is skipped, and a second run publishes nothing (EC-1, EC-2).
export async function publishScheduledDocuments(pool: Pool, now = new Date()): Promise<number> {
  validNow(now);
  const result = await pool.query(
    `update manifest_editor.documents set content_state = 'public', scheduled_publish_at = null,
       published_at = coalesce(published_at, $1),
       updated_at = greatest($1::timestamptz, updated_at + interval '1 millisecond')
     where content_state = 'draft' and scheduled_publish_at is not null and scheduled_publish_at <= $1`,
    [now],
  );
  return result.rowCount ?? 0;
}

export function createScheduledPublishHandler(pool: Pool) {
  return async (_request: Request): Promise<Response> => {
    try {
      const published = await publishScheduledDocuments(pool);
      return Response.json({ data: { published } }, { headers: { "cache-control": "no-store" } });
    } catch {
      console.error("Scheduled publish failed.");
      return Response.json({ error: "Scheduled publish failed.", kind: "unknown" }, { status: 500 });
    }
  };
}
