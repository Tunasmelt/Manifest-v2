// FEAT-008 draft links and collaborators on Postgres (ADR-008, Phase 8 step 9). Imports no Firebase module.
import { createHash, timingSafeEqual } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { DbError } from "../../packages/db/src/errors";
import {
  ContentStateSchema, DocumentSchema,
  type CanvasContent, type CanvasFormat, type ContentState, type Document, type Page, type TypographyPreset,
} from "../../packages/types/src/document";
import { documentAccess, type CollaboratorRole } from "./access";

export type { CollaboratorRole };

export interface Collaborator {
  uid: string;
  username: string;
  role: CollaboratorRole;
}

export interface DocumentRow {
  document_id: string;
  owner_id: string;
  title: string;
  format: CanvasFormat;
  typography_preset: TypographyPreset;
  word_count: number;
  page_count: number;
  read_time_minutes: number;
  document_created_at: Date;
  document_updated_at: Date;
  /** The whole document row as JSON, so publication columns (005) are read when present. */
  stored?: Record<string, unknown> | null;
}

export interface PageRow {
  id: string;
  document_id: string;
  position?: number;
  content: CanvasContent;
  created_at: Date;
  updated_at: Date;
}

type Db = Pool | PoolClient;

const ROLES: readonly CollaboratorRole[] = ["viewer", "commenter", "editor"];
const MAX_USERNAME = 64;

export const DOCUMENT_FIELDS = `d.owner_id, d.title, d.format, d.typography_preset, d.word_count, d.page_count,
  d.read_time_minutes, d.created_at as document_created_at, d.updated_at as document_updated_at, to_jsonb(d) as stored`;

// Documents stored before 005-publish.sql have no content state and stay private.
export function storedState(row: DocumentRow): ContentState {
  const state = ContentStateSchema.safeParse(row.stored?.content_state);
  return state.success ? state.data : "private";
}

function storedTime(value: unknown): string | undefined {
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : undefined;
}

/** A document without its draft token; only the owner's editor reads add the token. */
export function documentFromRow(row: DocumentRow): Document {
  const stored = row.stored ?? {};
  const scheduledPublishAt = storedTime(stored.scheduled_publish_at);
  const publishedAt = storedTime(stored.published_at);
  return {
    id: row.document_id, ownerId: row.owner_id, title: row.title, format: row.format, typographyPreset: row.typography_preset,
    contentState: storedState(row), wordCount: row.word_count, pageCount: row.page_count, readTimeMinutes: row.read_time_minutes,
    createdAt: row.document_created_at.toISOString(), updatedAt: row.document_updated_at.toISOString(),
    ...(scheduledPublishAt !== undefined && { scheduledPublishAt }),
    ...(publishedAt !== undefined && { publishedAt }),
    ...(typeof stored.mood === "string" && { mood: stored.mood }),
  };
}

export function pageFromRow(row: PageRow): Page {
  return {
    id: row.id, documentId: row.document_id, position: row.position ?? 0, content: row.content,
    createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString(),
  };
}

async function hasCollaborators(db: Db): Promise<boolean> {
  const { rows } = await db.query<{ present: boolean }>(
    "select to_regclass('manifest_editor.collaborators') is not null as present",
  );
  return rows[0]?.present === true;
}

/**
 * The document's collaborators as an access map, holding only `uid` when given.
 * Databases without 006-collaborators.sql have no collaborators.
 */
export async function collaboratorMap(
  db: Db, documentId: string, uid?: string | null,
): Promise<Record<string, CollaboratorRole>> {
  if (uid === null || uid === "" || !(await hasCollaborators(db))) return {};
  const { rows } = await db.query<{ user_id: string; role: CollaboratorRole }>(
    `select user_id, role from manifest_editor.collaborators
     where document_id = $1 and ($2::text is null or user_id = $2)`,
    [documentId, uid ?? null],
  );
  return Object.fromEntries(rows.map((row) => [row.user_id, row.role]));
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

function documentIdOf(value: unknown): string {
  if (!DocumentSchema.shape.id.safeParse(value).success) throw new DbError("Invalid document ID.", "invalid");
  return (value as string).toLowerCase();
}

function signedInUid(uid: unknown): string {
  if (typeof uid !== "string" || !uid) throw new DbError("Sign in to manage collaborators.", "forbidden");
  return uid;
}

function roleOf(value: unknown): CollaboratorRole {
  if (!ROLES.includes(value as CollaboratorRole)) throw new DbError("Choose a viewer, commenter or editor role.", "invalid");
  return value as CollaboratorRole;
}

// Locks the document and requires its owner.
async function ownedDocument(client: PoolClient, authorUid: string, documentId: string): Promise<void> {
  const { rows } = await client.query<{ owner_id: string; content_state: string | null }>(
    `select owner_id, to_jsonb(d) ->> 'content_state' as content_state
     from manifest_editor.documents d where id = $1 for update`, [documentId],
  );
  const row = rows[0];
  if (!row) throw new DbError("Document not found.", "not-found");
  const state = ContentStateSchema.safeParse(row.content_state);
  if (!documentAccess({ ownerId: row.owner_id, contentState: state.success ? state.data : "private" }, authorUid).manage) {
    throw new DbError("Only the author can manage collaborators.", "forbidden");
  }
}

export async function inviteCollaborator(
  pool: Pool, authorUid: string, documentId: string, username: unknown, role: unknown,
): Promise<Collaborator> {
  const author = signedInUid(authorUid);
  const id = documentIdOf(documentId);
  const chosen = roleOf(role);
  if (typeof username !== "string" || !username.trim() || username.length > MAX_USERNAME) {
    throw new DbError("Enter a username.", "invalid");
  }
  const wanted = username.trim().toLowerCase();
  return transaction(pool, async (client) => {
    await ownedDocument(client, author, id);
    const { rows } = await client.query<{ id: string; username: string }>(
      "select id, username from manifest.profiles where username = $1", [wanted],
    );
    const profile = rows[0];
    if (!profile) throw new DbError("No writer has that username.", "not-found");
    if (profile.id === author) throw new DbError("You already own this document.", "invalid");
    await client.query(
      `insert into manifest_editor.collaborators (document_id, user_id, role) values ($1, $2, $3)
       on conflict (document_id, user_id) do update set role = excluded.role`,
      [id, profile.id, chosen],
    );
    return { uid: profile.id, username: profile.username, role: chosen };
  });
}

export async function revokeCollaborator(
  pool: Pool, authorUid: string, documentId: string, collaboratorUid: unknown,
): Promise<{ uid: string }> {
  const author = signedInUid(authorUid);
  const id = documentIdOf(documentId);
  if (typeof collaboratorUid !== "string" || !collaboratorUid || collaboratorUid.length > 128) {
    throw new DbError("Invalid collaborator.", "invalid");
  }
  return transaction(pool, async (client) => {
    await ownedDocument(client, author, id);
    await client.query(
      "delete from manifest_editor.collaborators where document_id = $1 and user_id = $2", [id, collaboratorUid],
    );
    return { uid: collaboratorUid };
  });
}

export async function listCollaborators(pool: Pool, authorUid: string, documentId: string): Promise<Collaborator[]> {
  const author = signedInUid(authorUid);
  const id = documentIdOf(documentId);
  return transaction(pool, async (client) => {
    await ownedDocument(client, author, id);
    const { rows } = await client.query<{ user_id: string; username: string; role: CollaboratorRole }>(
      `select c.user_id, p.username, c.role from manifest_editor.collaborators c
       join manifest.profiles p on p.id = c.user_id
       where c.document_id = $1 order by c.created_at, c.user_id`, [id],
    );
    return rows.map((row) => ({ uid: row.user_id, username: row.username, role: row.role }));
  });
}

/** Documents shared with `uid`, newest `updatedAt` first. Never the caller's own documents. */
export async function listSharedDocuments(pool: Pool, uid: string): Promise<{ document: Document; role: CollaboratorRole }[]> {
  const user = signedInUid(uid);
  if (!(await hasCollaborators(pool))) return [];
  const { rows } = await pool.query<DocumentRow & { role: CollaboratorRole }>(
    `select d.id as document_id, ${DOCUMENT_FIELDS}, c.role
     from manifest_editor.collaborators c join manifest_editor.documents d on d.id = c.document_id
     where c.user_id = $1 and d.owner_id <> $1
     order by d.updated_at desc, d.id desc`, [user],
  );
  return rows.map((row) => ({ document: documentFromRow(row), role: row.role }));
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

export function tokenMatches(stored: unknown, presented: string): boolean {
  if (typeof stored !== "string" || !stored) return false;
  return timingSafeEqual(digest(stored.toLowerCase()), digest(presented.toLowerCase()));
}

/**
 * A document and its pages for the reader: the owner, a collaborator, anyone while it is public,
 * or anyone presenting the stored draft token while it is a draft. Never carries the draft token.
 */
export async function readDocument(
  pool: Pool, documentId: string, { uid, draftToken }: { uid?: string | null; draftToken?: unknown } = {},
): Promise<{ document: Document; pages: Page[] }> {
  const id = documentIdOf(documentId);
  if (draftToken !== undefined && draftToken !== null && (typeof draftToken !== "string" || draftToken.length > 256)) {
    throw new DbError("Invalid draft link.", "invalid");
  }
  const { rows } = await pool.query<DocumentRow & PageRow>(
    `select p.*, ${DOCUMENT_FIELDS}
     from manifest_editor.documents d join manifest_editor.pages p on p.document_id = d.id
     where d.id = $1`, [id],
  );
  const row = rows[0];
  if (!row) throw new DbError("Document not found.", "not-found");
  const state = storedState(row);
  const reader = typeof uid === "string" && uid ? uid : null;
  const collaborators = reader && reader !== row.owner_id ? await collaboratorMap(pool, id, reader) : {};
  const member = reader !== null && (reader === row.owner_id || Object.prototype.hasOwnProperty.call(collaborators, reader));
  const token = typeof draftToken === "string" && draftToken ? draftToken : undefined;

  let allowed: boolean;
  if (member) allowed = documentAccess({ ownerId: row.owner_id, contentState: state, collaborators }, reader).read;
  else if (token !== undefined) allowed = state === "draft" && tokenMatches(row.stored?.draft_token, token);
  else allowed = state === "public";
  if (!allowed) throw new DbError("You cannot read this document.", "forbidden");

  const pages = rows.map(pageFromRow).sort((left, right) => left.position - right.position);
  return { document: documentFromRow(row), pages };
}
