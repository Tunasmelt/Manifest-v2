// FEAT-012 anthologies and their entries on Postgres (ADR-008, Phase 8 step 13). Imports no Firebase module.
import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { canTransition } from "../../packages/core/src/content-state";
import { DbError } from "../../packages/db/src/errors";
import type { Anthology, AnthologyEntry, VisibleAnthology } from "../../packages/db/src/anthologies";
import { ContentStateSchema, type ContentState } from "../../packages/types/src/document";

export type { Anthology, AnthologyEntry, VisibleAnthology };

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
  if (typeof uid !== "string" || !uid.trim() || uid.length > 128) {
    throw new DbError("Sign in to manage anthologies.", "forbidden");
  }
  return uid;
}

function idOf(value: unknown, message: string, kind: "invalid" | "not-found" | "forbidden"): string {
  if (typeof value !== "string" || !UUID.test(value)) throw new DbError(message, kind);
  return value.toLowerCase();
}

const anthologyIdOf = (value: unknown) => idOf(value, "Anthology not found.", "not-found");

/** Trimmed text of at most `limit` characters; `required` refuses empty text, otherwise empty or null is null. */
function text(value: unknown, label: string, limit: number, required: boolean): string | null {
  if (value === null || value === undefined) {
    if (required) throw new DbError(`${label} must be between 1 and ${limit} characters.`, "invalid");
    return null;
  }
  if (typeof value !== "string" || value.includes("\u0000")) throw new DbError(`${label} is invalid.`, "invalid");
  const trimmed = value.trim();
  if ((required && !trimmed) || trimmed.length > limit) {
    throw new DbError(`${label} must be ${required ? "between 1 and " : "at most "}${limit} characters.`, "invalid");
  }
  return trimmed || null;
}

interface AnthologyRow {
  id: string; owner_id: string; title: string; tagline: string | null; cover_storage_path: string | null;
  content_state: ContentState; created_at: Date; updated_at: Date;
}

interface EntryRow {
  anthology_id: string; document_id: string; position: number; chapter_title: string | null; chapter_note: string | null;
}

const coverUrl = (storagePath: string) => `/api/images/${storagePath}`;

function toEntry(row: EntryRow): AnthologyEntry {
  return {
    documentId: row.document_id, position: row.position,
    ...(row.chapter_title !== null && { chapterTitle: row.chapter_title }),
    ...(row.chapter_note !== null && { chapterNote: row.chapter_note }),
  };
}

function toAnthology<E>(row: AnthologyRow, entries: E[]): Omit<Anthology, "entries"> & { entries: E[] } {
  return {
    id: row.id, ownerId: row.owner_id, title: row.title,
    ...(row.tagline !== null && { tagline: row.tagline }),
    ...(row.cover_storage_path !== null && { coverImageUrl: coverUrl(row.cover_storage_path) }),
    contentState: row.content_state, createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString(),
    entries,
  };
}

// Entries in order with positions 0 to n-1, whatever gaps a deleted document left (EC-1).
const ENTRIES = `select anthology_id, document_id, (row_number() over (partition by anthology_id order by position, document_id) - 1)::integer as position,
    chapter_title, chapter_note
  from manifest_editor.anthology_entries`;

/** Locks the caller's anthology for a change; missing is not-found, another owner's is forbidden. */
async function lockOwned(client: PoolClient, uid: string, id: string): Promise<AnthologyRow> {
  const { rows } = await client.query<AnthologyRow>("select * from manifest_editor.anthologies where id = $1 for update", [id]);
  if (!rows[0]) throw new DbError("Anthology not found.", "not-found");
  if (rows[0].owner_id !== uid) throw new DbError("You cannot manage this anthology.", "forbidden");
  return rows[0];
}

async function renumber(client: PoolClient, id: string) {
  await client.query(
    `update manifest_editor.anthology_entries e set position = ordered.position
     from (${ENTRIES} where anthology_id = $1) ordered
     where e.anthology_id = $1 and e.document_id = ordered.document_id and e.position <> ordered.position`,
    [id],
  );
}

const touch = (client: PoolClient, id: string) => client.query(
  "update manifest_editor.anthologies set updated_at = greatest(clock_timestamp(), updated_at + interval '1 millisecond') where id = $1",
  [id],
);

/**
 * Runs one change of the caller's anthology in a transaction, keeping positions 0 to n-1 and updating updated_at.
 * `run` answers false when it changed nothing.
 */
async function change(
  pool: Pool, uid: Uid, anthologyId: unknown, run: (client: PoolClient, row: AnthologyRow, id: string) => Promise<boolean>,
): Promise<void> {
  const user = writer(uid);
  const id = anthologyIdOf(anthologyId);
  await transaction(pool, async (client) => {
    const row = await lockOwned(client, user, id);
    if (!(await run(client, row, id))) return;
    await renumber(client, id);
    await touch(client, id);
  });
}

/** Creates a private anthology with no entries, owned by the caller. */
export async function createAnthology(pool: Pool, uid: Uid, input: { title: unknown; tagline?: unknown }): Promise<Anthology> {
  const user = writer(uid);
  const title = text(input?.title, "Title", 120, true)!;
  const tagline = text(input?.tagline, "Tagline", 300, false);
  try {
    const { rows } = await pool.query<AnthologyRow>(
      `insert into manifest_editor.anthologies (id, owner_id, title, tagline) values ($1, $2, $3, $4) returning *`,
      [randomUUID(), user, title, tagline],
    );
    return toAnthology(rows[0]!, []);
  } catch (error) {
    if ((error as { code?: string })?.code === "23503") throw new DbError("Choose a username before making an anthology.", "not-found");
    throw error;
  }
}

/** Updates the title and tagline; a null or empty tagline clears it. */
export async function updateAnthology(
  pool: Pool, uid: Uid, anthologyId: unknown, input: { title?: unknown; tagline?: unknown },
): Promise<void> {
  writer(uid);
  const title = input?.title === undefined ? undefined : text(input.title, "Title", 120, true);
  const tagline = input?.tagline === undefined ? undefined : text(input.tagline, "Tagline", 300, false);
  await change(pool, uid, anthologyId, async (client, _row, id) => {
    await client.query(
      `update manifest_editor.anthologies set title = coalesce($2, title),
         tagline = case when $3::boolean then $4 else tagline end where id = $1`,
      [id, title ?? null, tagline !== undefined, tagline ?? null],
    );
    return true;
  });
}

/** Deletes the anthology and its entries, answering its old cover storage path or null. */
export async function deleteAnthology(pool: Pool, uid: Uid, anthologyId: unknown): Promise<string | null> {
  const user = writer(uid);
  const id = anthologyIdOf(anthologyId);
  return transaction(pool, async (client) => {
    const row = await lockOwned(client, user, id);
    await client.query("delete from manifest_editor.anthologies where id = $1", [id]);
    return row.cover_storage_path;
  });
}

/** Moves the anthology through content states like a document; the same state changes nothing. */
export async function setAnthologyState(pool: Pool, uid: Uid, anthologyId: unknown, state: unknown): Promise<void> {
  writer(uid);
  const parsed = ContentStateSchema.safeParse(state);
  if (!parsed.success) throw new DbError("Invalid content state.", "invalid");
  const next = parsed.data;
  await change(pool, uid, anthologyId, async (client, row, id) => {
    if (row.content_state === next) return false;
    const result = canTransition(row.content_state, next);
    if (!result.ok) throw new DbError(result.reason, "invalid");
    await client.query("update manifest_editor.anthologies set content_state = $2 where id = $1", [id, next]);
    return true;
  });
}

/** Adds one of the owner's own documents once, at `position` or the end. */
export async function addAnthologyEntry(
  pool: Pool, uid: Uid, anthologyId: unknown, documentId: unknown, position?: unknown,
): Promise<void> {
  const user = writer(uid);
  const document = idOf(documentId, "You can only add your own documents.", "forbidden");
  if (position !== undefined && position !== null && (!Number.isSafeInteger(position) || (position as number) < 0)) {
    throw new DbError("Invalid chapter position.", "invalid");
  }
  await change(pool, uid, anthologyId, async (client, _row, id) => {
    const owned = await client.query(
      "select 1 from manifest_editor.documents where id = $1 and owner_id = $2 for share", [document, user],
    );
    if (!owned.rowCount) throw new DbError("You can only add your own documents.", "forbidden");
    const existing = await client.query(
      "select 1 from manifest_editor.anthology_entries where anthology_id = $1 and document_id = $2", [id, document],
    );
    if (existing.rowCount) throw new DbError("That document is already in this anthology.", "conflict");
    await renumber(client, id);
    const { rows } = await client.query<{ count: number }>(
      "select count(*)::integer as count from manifest_editor.anthology_entries where anthology_id = $1", [id],
    );
    const at = Math.min(typeof position === "number" ? position : rows[0]!.count, rows[0]!.count);
    await client.query(
      "update manifest_editor.anthology_entries set position = position + 1 where anthology_id = $1 and position >= $2", [id, at],
    );
    await client.query(
      "insert into manifest_editor.anthology_entries (anthology_id, document_id, position) values ($1, $2, $3)", [id, document, at],
    );
    return true;
  });
}

/** Puts the current entries in a new order, keeping their chapter titles and notes. */
export async function reorderAnthologyEntries(pool: Pool, uid: Uid, anthologyId: unknown, orderedDocumentIds: unknown): Promise<void> {
  writer(uid);
  const refused = () => new DbError("Reorder the current chapters without adding or removing any.", "invalid");
  if (!Array.isArray(orderedDocumentIds) || orderedDocumentIds.length > 10000) throw refused();
  const ids = orderedDocumentIds.map((value) => idOf(value, "Invalid chapter.", "invalid"));
  await change(pool, uid, anthologyId, async (client, _row, id) => {
    const { rows } = await client.query<{ document_id: string }>(
      "select document_id from manifest_editor.anthology_entries where anthology_id = $1", [id],
    );
    const current = new Set(rows.map((row) => row.document_id));
    if (ids.length !== current.size || new Set(ids).size !== ids.length || ids.some((documentId) => !current.has(documentId))) {
      throw refused();
    }
    await client.query(
      `update manifest_editor.anthology_entries e set position = (ordered.ordinality - 1)::integer
       from unnest($2::uuid[]) with ordinality as ordered(document_id, ordinality)
       where e.anthology_id = $1 and e.document_id = ordered.document_id`,
      [id, ids],
    );
    return true;
  });
}

/** Sets an entry's chapter title and note; null or empty clears them. A missing entry is not-found. */
export async function updateAnthologyEntry(
  pool: Pool, uid: Uid, anthologyId: unknown, documentId: unknown, input: { chapterTitle?: unknown; chapterNote?: unknown },
): Promise<void> {
  writer(uid);
  const document = idOf(documentId, "Chapter not found.", "not-found");
  const chapterTitle = text(input?.chapterTitle, "Chapter title", 120, false);
  const chapterNote = text(input?.chapterNote, "Chapter note", 500, false);
  await change(pool, uid, anthologyId, async (client, _row, id) => {
    const { rowCount } = await client.query(
      `update manifest_editor.anthology_entries set chapter_title = $3, chapter_note = $4
       where anthology_id = $1 and document_id = $2`,
      [id, document, chapterTitle, chapterNote],
    );
    if (!rowCount) throw new DbError("Chapter not found.", "not-found");
    return true;
  });
}

/** Removes an entry; a missing entry changes nothing. */
export async function removeAnthologyEntry(pool: Pool, uid: Uid, anthologyId: unknown, documentId: unknown): Promise<void> {
  const user = writer(uid);
  const id = anthologyIdOf(anthologyId);
  if (typeof documentId !== "string" || !UUID.test(documentId)) {
    // Still refuses another owner's or a missing anthology.
    await transaction(pool, (client) => lockOwned(client, user, id));
    return;
  }
  const document = documentId.toLowerCase();
  await transaction(pool, async (client) => {
    await lockOwned(client, user, id);
    const { rowCount } = await client.query(
      "delete from manifest_editor.anthology_entries where anthology_id = $1 and document_id = $2", [id, document],
    );
    if (!rowCount) return;
    await renumber(client, id);
    await touch(client, id);
  });
}

/**
 * Locks the owner's anthology, stores a new cover through `put` (given the owner's ID) and sets its storage path,
 * answering the new and previous paths. The caller deletes the previous object after the commit.
 */
export async function replaceAnthologyCover(
  pool: Pool, uid: Uid, anthologyId: unknown, put: (ownerId: string, anthologyId: string) => Promise<string>,
): Promise<{ storagePath: string; previous: string | null }> {
  const user = writer(uid);
  const id = anthologyIdOf(anthologyId);
  return transaction(pool, async (client) => {
    const row = await lockOwned(client, user, id);
    const storagePath = await put(row.owner_id, id);
    await client.query("update manifest_editor.anthologies set cover_storage_path = $2 where id = $1", [id, storagePath]);
    await touch(client, id);
    return { storagePath, previous: row.cover_storage_path };
  });
}

/** Who may read an anthology cover: anyone while the anthology is public, otherwise its owner. Null when it is no cover. */
export async function anthologyCoverAccess(db: Db, storagePath: string): Promise<{ ownerId: string; isPublic: boolean } | null> {
  let rows: { owner_id: string; content_state: string }[];
  try {
    ({ rows } = await db.query<{ owner_id: string; content_state: string }>(
      "select owner_id, content_state from manifest_editor.anthologies where cover_storage_path = $1", [storagePath],
    ));
  } catch (error) {
    // Before 010-anthologies.sql is applied there are no covers.
    if ((error as { code?: string })?.code === "42P01") return null;
    throw error;
  }
  return rows[0] ? { ownerId: rows[0].owner_id, isPublic: rows[0].content_state === "public" } : null;
}

async function entriesOf(db: Db, ids: string[]): Promise<Map<string, AnthologyEntry[]>> {
  const byAnthology = new Map<string, AnthologyEntry[]>(ids.map((id) => [id, []]));
  if (!ids.length) return byAnthology;
  const { rows } = await db.query<EntryRow>(
    `select * from (${ENTRIES} where anthology_id = any($1::uuid[])) e order by anthology_id, position`, [ids],
  );
  for (const row of rows) byAnthology.get(row.anthology_id)?.push(toEntry(row));
  return byAnthology;
}

/** The caller's anthologies, newest updatedAt first, entries in order. */
export async function listOwnedAnthologies(pool: Pool, uid: Uid): Promise<Anthology[]> {
  const user = writer(uid);
  const { rows } = await pool.query<AnthologyRow>(
    "select * from manifest_editor.anthologies where owner_id = $1 order by updated_at desc, id", [user],
  );
  const entries = await entriesOf(pool, rows.map((row) => row.id));
  return rows.map((row) => toAnthology(row, entries.get(row.id) ?? []));
}

interface VisibleEntryRow extends EntryRow {
  title: string; format: string; word_count: number; page_count: number; read_time_minutes: number | null; content_state: ContentState;
}

/**
 * A public anthology for anyone, listing only its currently public documents; a private or draft one only for its owner,
 * whose preview lists all of them. Otherwise not-found.
 */
export async function readAnthology(pool: Pool, anthologyId: unknown, uid?: Uid): Promise<VisibleAnthology> {
  const id = anthologyIdOf(anthologyId);
  const viewer = typeof uid === "string" && uid ? uid : null;
  const { rows } = await pool.query<AnthologyRow>("select * from manifest_editor.anthologies where id = $1", [id]);
  const row = rows[0];
  const owner = row !== undefined && viewer === row.owner_id;
  if (!row || (row.content_state !== "public" && !owner)) throw new DbError("Anthology not found.", "not-found");
  const entries = await pool.query<VisibleEntryRow>(
    `select e.*, d.title, d.format, d.word_count, d.page_count, d.read_time_minutes, d.content_state
     from (${ENTRIES} where anthology_id = $1) e
       join manifest_editor.documents d on d.id = e.document_id and d.owner_id = $2
     where $3::boolean or d.content_state = 'public'
     order by e.position`,
    [id, row.owner_id, owner],
  );
  return toAnthology(row, entries.rows.map((entry) => ({
    ...toEntry(entry),
    document: {
      id: entry.document_id, title: entry.title, format: entry.format as never, wordCount: entry.word_count,
      pageCount: entry.page_count, readTimeMinutes: entry.read_time_minutes ?? 0, contentState: entry.content_state,
    },
  })));
}

/** Commands that answer signed out: only reading one anthology. */
export const SIGNED_OUT_ANTHOLOGY = new Set(["anthology"]);

/**
 * One POST /editor/anthology command; `uid` is null signed out. Writes with no result answer null.
 * A deleted anthology's cover storage path is pushed to `removed`, for deletion after the commit.
 */
export async function anthologyCommand(
  pool: Pool, uid: string | null, command: Record<string, unknown>, removed: string[] = [],
): Promise<unknown> {
  const id = command.anthologyId;
  switch (command.kind) {
    case "deleteAnthology": {
      const cover = await deleteAnthology(pool, uid, id);
      if (cover) removed.push(cover);
      return null;
    }
    case "anthologies": return listOwnedAnthologies(pool, uid);
    case "anthology": return readAnthology(pool, id, uid);
    case "createAnthology": return createAnthology(pool, uid, { title: command.title, tagline: command.tagline });
    case "updateAnthology":
      await updateAnthology(pool, uid, id, { title: command.title, tagline: command.tagline });
      return null;
    case "anthologyState":
      await setAnthologyState(pool, uid, id, command.state);
      return null;
    case "addEntry":
      await addAnthologyEntry(pool, uid, id, command.documentId, command.position);
      return null;
    case "reorderEntries":
      await reorderAnthologyEntries(pool, uid, id, command.documentIds);
      return null;
    case "updateEntry":
      await updateAnthologyEntry(pool, uid, id, command.documentId, {
        chapterTitle: command.chapterTitle, chapterNote: command.chapterNote,
      });
      return null;
    case "removeEntry":
      await removeAnthologyEntry(pool, uid, id, command.documentId);
      return null;
    default: throw new DbError("Unknown anthology command.", "invalid");
  }
}
