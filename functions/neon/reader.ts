// FEAT-009 highlights, bookmarks and reading progress on Postgres (ADR-008, Phase 8 step 10). Imports no Firebase module.
import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { anchorQuote } from "../../packages/core/src/anchor";
import { DbError } from "../../packages/db/src/errors";
import { DocumentSchema, type CanvasContent } from "../../packages/types/src/document";
import {
  HighlightColorSchema, readerBlockText, type HighlightColor, type HighlightInput, type ReaderHighlight,
} from "../../packages/types/src/highlight";
import { documentAccess } from "./access";
import { collaboratorMap, storedState, DOCUMENT_FIELDS, type DocumentRow } from "./sharing";

export type { HighlightInput, ReaderHighlight } from "../../packages/types/src/highlight";

export interface ReaderState {
  highlights: ReaderHighlight[];
  pageNumber: number | null;
  bookmarked: boolean;
}

type Db = Pool | PoolClient;

interface HighlightRow {
  id: string;
  user_id: string;
  document_id: string;
  page_id: string;
  block_id: string;
  quote: string;
  start_offset: number;
  end_offset: number;
  color: HighlightColor;
  created_at: Date;
  content: CanvasContent | null;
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

function userId(uid: string | null | undefined): string {
  if (typeof uid !== "string" || !uid || uid.length > 128) throw new DbError("Sign in to save reading activity.", "forbidden");
  return uid;
}

function idOf(value: unknown, message = "Invalid reader document ID."): string {
  if (!DocumentSchema.shape.id.safeParse(value).success) throw new DbError(message, "invalid");
  return (value as string).toLowerCase();
}

// The reader must be able to read the document by the FEAT-008 rules: owner, collaborator, or public.
async function readable(db: Db, uid: string, documentId: string, lock = false): Promise<DocumentRow> {
  const { rows } = await db.query<DocumentRow>(
    `select d.id as document_id, ${DOCUMENT_FIELDS} from manifest_editor.documents d where d.id = $1${lock ? " for share" : ""}`,
    [documentId],
  );
  const row = rows[0];
  if (!row) throw new DbError("Document not found.", "not-found");
  const collaborators = uid === row.owner_id ? {} : await collaboratorMap(db, documentId, uid);
  if (!documentAccess({ ownerId: row.owner_id, contentState: storedState(row), collaborators }, uid).read) {
    throw new DbError("Document unavailable.", "forbidden");
  }
  return row;
}

function blockText(content: CanvasContent | null | undefined, blockId: string): string | null {
  const block = content?.blocks.find((item) => item.id === blockId);
  return block?.type === "text" ? readerBlockText(block.content) : null;
}

function toHighlight(row: HighlightRow): ReaderHighlight {
  const original = { startOffset: row.start_offset, endOffset: row.end_offset };
  const text = blockText(row.content, row.block_id);
  return {
    id: row.id, userId: row.user_id, documentId: row.document_id, pageId: row.page_id, blockId: row.block_id,
    quote: row.quote, startOffset: row.start_offset, endOffset: row.end_offset, color: row.color,
    createdAt: row.created_at.toISOString(),
    anchor: text === null ? null : anchorQuote(text, row.quote, original),
  };
}

export async function saveHighlight(pool: Pool, uid: string | null, input: HighlightInput): Promise<ReaderHighlight> {
  const reader = userId(uid);
  if (!input || typeof input !== "object" || typeof input.quote !== "string" || !input.quote.trim() || input.quote.length > 4096
      || typeof input.blockId !== "string" || !input.blockId || input.blockId.length > 256
      || !Number.isSafeInteger(input.startOffset) || input.startOffset < 0
      || !Number.isSafeInteger(input.endOffset) || input.endOffset - input.startOffset !== input.quote.length
      || !HighlightColorSchema.safeParse(input.color).success) {
    throw new DbError("Select a valid passage and highlight colour.", "invalid");
  }
  const documentId = idOf(input.documentId);
  const pageId = idOf(input.pageId, "Invalid reader page ID.");
  const { blockId, quote, startOffset, endOffset, color } = input;
  return transaction(pool, async (client) => {
    await readable(client, reader, documentId, true);
    const { rows } = await client.query<{ content: CanvasContent }>(
      "select content from manifest_editor.pages where id = $1 and document_id = $2", [pageId, documentId],
    );
    if (!rows[0]) throw new DbError("Page not found.", "not-found");
    const text = blockText(rows[0].content, blockId);
    if (text === null || endOffset > text.length || text.slice(startOffset, endOffset) !== quote) {
      throw new DbError("The selected passage has changed. Reload the page of the document.", "invalid");
    }
    const inserted = await client.query<Omit<HighlightRow, "content">>(
      `insert into manifest_editor.highlights (id, user_id, document_id, page_id, block_id, quote, start_offset, end_offset, color)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning *`,
      [randomUUID(), reader, documentId, pageId, blockId, quote, startOffset, endOffset, color],
    );
    return toHighlight({ ...inserted.rows[0]!, content: rows[0].content });
  });
}

async function highlightsOf(db: Db, uid: string, documentId: string): Promise<ReaderHighlight[]> {
  const { rows } = await db.query<HighlightRow>(
    `select h.*, p.content from manifest_editor.highlights h
     left join manifest_editor.pages p on p.id = h.page_id
     where h.document_id = $1 and h.user_id = $2
     order by h.created_at, h.id`, [documentId, uid],
  );
  return rows.map(toHighlight);
}

export async function listHighlights(pool: Pool, uid: string | null, documentId: string): Promise<ReaderHighlight[]> {
  const reader = userId(uid);
  const id = idOf(documentId);
  return transaction(pool, async (client) => {
    await readable(client, reader, id);
    return highlightsOf(client, reader, id);
  });
}

async function ownHighlight(client: PoolClient, uid: string, documentId: string, highlightId: string): Promise<void> {
  const { rows } = await client.query<{ user_id: string }>(
    "select user_id from manifest_editor.highlights where id = $1 and document_id = $2 for update", [highlightId, documentId],
  );
  if (!rows[0]) throw new DbError("Highlight not found.", "not-found");
  if (rows[0].user_id !== uid) throw new DbError("Highlight unavailable.", "forbidden");
}

export async function changeHighlightColor(
  pool: Pool, uid: string | null, documentId: string, highlightId: string, color: HighlightColor,
): Promise<void> {
  const reader = userId(uid);
  if (!HighlightColorSchema.safeParse(color).success) throw new DbError("Choose a highlight colour.", "invalid");
  const id = idOf(documentId);
  const highlight = idOf(highlightId, "Invalid highlight ID.");
  await transaction(pool, async (client) => {
    await readable(client, reader, id);
    await ownHighlight(client, reader, id, highlight);
    await client.query("update manifest_editor.highlights set color = $1 where id = $2", [color, highlight]);
  });
}

export async function removeHighlight(pool: Pool, uid: string | null, documentId: string, highlightId: string): Promise<void> {
  const reader = userId(uid);
  const id = idOf(documentId);
  const highlight = idOf(highlightId, "Invalid highlight ID.");
  await transaction(pool, async (client) => {
    await readable(client, reader, id);
    await ownHighlight(client, reader, id, highlight);
    await client.query("delete from manifest_editor.highlights where id = $1", [highlight]);
  });
}

export async function setDocumentBookmark(
  pool: Pool, uid: string | null, documentId: string, bookmarked: boolean,
): Promise<{ bookmarked: boolean; bookmarkCount: number }> {
  const reader = userId(uid);
  if (typeof bookmarked !== "boolean") throw new DbError("Choose a bookmark state.", "invalid");
  const id = idOf(documentId);
  return transaction(pool, async (client) => {
    await readable(client, reader, id, true);
    if (bookmarked) {
      await client.query(
        `insert into manifest_editor.bookmarks (user_id, document_id) values ($1, $2)
         on conflict (user_id, document_id) do nothing`, [reader, id],
      );
    } else {
      await client.query("delete from manifest_editor.bookmarks where user_id = $1 and document_id = $2", [reader, id]);
    }
    const { rows } = await client.query<{ count: number }>(
      "select count(*)::integer as count from manifest_editor.bookmarks where document_id = $1", [id],
    );
    return { bookmarked, bookmarkCount: rows[0]?.count ?? 0 };
  });
}

export async function saveReadingProgress(pool: Pool, uid: string | null, documentId: string, pageNumber: number): Promise<void> {
  const reader = userId(uid);
  if (!Number.isSafeInteger(pageNumber) || pageNumber < 1) throw new DbError("Invalid page number.", "invalid");
  const id = idOf(documentId);
  await transaction(pool, async (client) => {
    const document = await readable(client, reader, id, true);
    if (pageNumber > document.page_count) throw new DbError("Invalid page number.", "invalid");
    await client.query(
      `insert into manifest_editor.reading_progress (user_id, document_id, page_number, updated_at) values ($1, $2, $3, now())
       on conflict (user_id, document_id) do update set page_number = excluded.page_number, updated_at = excluded.updated_at`,
      [reader, id, pageNumber],
    );
  });
}

async function progressOf(db: Db, uid: string, document: DocumentRow): Promise<number | null> {
  const { rows } = await db.query<{ page_number: number }>(
    "select page_number from manifest_editor.reading_progress where user_id = $1 and document_id = $2",
    [uid, document.document_id],
  );
  const pageNumber = rows[0]?.page_number;
  if (pageNumber === undefined) return null;
  return document.page_count > 0 ? Math.min(pageNumber, document.page_count) : pageNumber;
}

export async function readReadingProgress(pool: Pool, uid: string | null, documentId: string): Promise<number | null> {
  const reader = userId(uid);
  const id = idOf(documentId);
  return transaction(pool, async (client) => progressOf(client, reader, await readable(client, reader, id)));
}

export async function readReaderState(pool: Pool, uid: string | null, documentId: string): Promise<ReaderState> {
  const reader = userId(uid);
  const id = idOf(documentId);
  return transaction(pool, async (client) => {
    const document = await readable(client, reader, id);
    const highlights = await highlightsOf(client, reader, id);
    const pageNumber = await progressOf(client, reader, document);
    const { rowCount } = await client.query(
      "select 1 from manifest_editor.bookmarks where user_id = $1 and document_id = $2", [reader, id],
    );
    return { highlights, pageNumber, bookmarked: (rowCount ?? 0) > 0 };
  });
}
