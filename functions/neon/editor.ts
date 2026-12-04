import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import { countWords, estimateReadMinutes } from "../../packages/core/src";
import { localDateKey } from "../../packages/core/src/streaks";
import { DbError, type DbErrorKind } from "../../packages/db/src/errors";
import {
  CanvasContentSchema, CanvasFormatSchema, DocumentSchema, PageSchema, TypographyPresetSchema,
  type CanvasContent, type CanvasFormat, type Document, type Page, type TypographyPreset,
} from "../../packages/types/src/document";
import type { Profile } from "../../packages/types/src/profile";

interface Actor {
  uid: string;
  name?: string;
}

interface ProfileRow {
  id: string;
  username: string;
  display_name: string;
  created_at: Date;
}

interface DocumentRow {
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
}

interface PageRow {
  id: string;
  document_id: string;
  position?: number;
  content: CanvasContent;
  created_at: Date;
  updated_at: Date;
}

type Schema<T> = { safeParse(value: unknown): { success: true; data: T } | { success: false } };
type VerifyFirebaseToken = (token: string) => Promise<Actor>;

const STATUS: Record<DbErrorKind, number> = {
  "not-found": 404, forbidden: 403, conflict: 409, network: 503, invalid: 400, unknown: 500,
};
const MAX_COMMAND_BYTES = 1024 * 1024;
const DOCUMENT_LIST_PAGE_SIZE = 20;
const EditorTitleSchema = DocumentSchema.shape.title.max(200).refine((value) => !value.includes("\u0000"));
const PageOrderSchema = PageSchema.shape.id.transform((id) => id.toLowerCase()).array().nonempty()
  .refine((ids) => new Set(ids).size === ids.length);
const DocumentListCursorSchema = DocumentSchema.pick({ id: true }).extend({
  updatedAt: DocumentSchema.shape.updatedAt.refine((value) => !value.startsWith("0000-")),
});

export function createEditorPool(connectionString: string): Pool {
  const pool = new Pool({ connectionString, max: 5, connectionTimeoutMillis: 5000 });
  pool.on("error", () => console.error("An idle editor database connection failed."));
  return pool;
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

export async function applyEditorMigration(pool: Pool, sql: string): Promise<void> {
  await transaction(pool, async (client) => { await client.query(sql); });
}

function validate<T>(schema: Schema<T>, value: unknown, message: string): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new DbError(message, "invalid");
  return result.data;
}

function isActor(value: unknown): value is Actor {
  if (!value || typeof value !== "object") return false;
  const { uid, name } = value as Partial<Actor>;
  return typeof uid === "string" && !!uid.trim() && uid.length <= 128 && (name === undefined || typeof name === "string");
}

function verifyWebAssertion(assertion: string, secret: string | undefined): Actor | null {
  if (!secret || Buffer.byteLength(secret) < 32 || assertion.length > 4096) return null;
  const match = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(assertion);
  if (!match) return null;
  const [, payload, signature] = match;
  const expected = createHmac("sha256", secret).update(payload).digest();
  const received = Buffer.from(signature, "base64url");
  if (received.length !== expected.length || !timingSafeEqual(expected, received)) return null;

  try {
    const claims: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!isActor(claims)) return null;
    const { exp } = claims as Actor & { exp?: number };
    const now = Math.floor(Date.now() / 1000);
    return typeof exp === "number" && Number.isInteger(exp) && exp > now && exp <= now + 60 ? claims : null;
  } catch {
    return null;
  }
}

async function authenticate(request: Request, verify: VerifyFirebaseToken, webSecret?: string): Promise<Actor | null> {
  const authorization = request.headers.get("authorization") ?? "";
  if (authorization.startsWith("Manifest-Web ")) {
    return verifyWebAssertion(authorization.slice("Manifest-Web ".length), webSecret);
  }
  if (!authorization.startsWith("Bearer ") || authorization.length > 16384) return null;
  try {
    const actor = await verify(authorization.slice("Bearer ".length));
    return isActor(actor) ? actor : null;
  } catch {
    return null;
  }
}

async function readCommand(request: Request): Promise<Record<string, unknown>> {
  const stream = request.body?.getReader();
  if (!stream) throw new DbError("Supply an editor command.", "invalid");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let payload = "";
  try {
    for (;;) {
      const { done, value } = await stream.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_COMMAND_BYTES) throw new DbError("Editor command is too large.", "invalid");
      payload += decoder.decode(value, { stream: true });
    }
    const command: unknown = JSON.parse(payload + decoder.decode());
    if (command && typeof command === "object" && !Array.isArray(command)) {
      return command as Record<string, unknown>;
    }
  } catch (error) {
    if (error instanceof DbError) throw error;
    throw new DbError("Invalid editor command JSON.", "invalid");
  } finally {
    await stream.cancel().catch(() => undefined);
    stream.releaseLock();
  }
  throw new DbError("Invalid editor command.", "invalid");
}

async function ensureProfile(pool: Pool, { uid, name }: Actor): Promise<Profile> {
  const fields = "id, username, display_name, created_at";
  const lookup = () => pool.query<ProfileRow>(
    `select ${fields} from manifest_editor.profiles where id = $1`, [uid],
  );
  let profile = (await lookup()).rows[0];
  if (!profile) {
    const username = "user_" + createHash("sha256").update(uid).digest("hex").slice(0, 24);
    const created = await pool.query<ProfileRow>(
      `insert into manifest_editor.profiles (id, username, display_name) values ($1, $2, $3)
       on conflict (id) do nothing returning ${fields}`,
      [uid, username, name?.trim().slice(0, 60) || "New writer"],
    );
    profile = created.rows[0] ?? (await lookup()).rows[0];
  }
  if (!profile) throw new Error("The editor profile could not be initialized.");
  return {
    id: profile.id, username: profile.username, displayName: profile.display_name,
    interests: null, createdAt: profile.created_at.toISOString(),
  };
}

function toDocument(row: DocumentRow): Document {
  return {
    id: row.document_id, ownerId: row.owner_id, title: row.title, format: row.format, typographyPreset: row.typography_preset,
    contentState: "private", wordCount: row.word_count, pageCount: row.page_count, readTimeMinutes: row.read_time_minutes,
    createdAt: row.document_created_at.toISOString(), updatedAt: row.document_updated_at.toISOString(),
  };
}

function toPage(row: PageRow): Page {
  return {
    id: row.id, documentId: row.document_id, position: row.position ?? 0, content: row.content,
    createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString(),
  };
}

function requireOwner(row: DocumentRow | undefined, uid: string): DocumentRow {
  if (!row) throw new DbError("Document not found.", "not-found");
  if (row.owner_id !== uid) throw new DbError("You cannot edit this document.", "forbidden");
  return row;
}

const DOCUMENT_FIELDS = `d.owner_id, d.title, d.format, d.typography_preset, d.word_count, d.page_count,
  d.read_time_minutes, d.created_at as document_created_at, d.updated_at as document_updated_at`;

async function listDocuments(pool: Pool, uid: string, cursorValue: unknown) {
  const cursor = validate(DocumentListCursorSchema.optional(), cursorValue, "Invalid document list cursor.");
  const { rows } = await pool.query<DocumentRow>(
    `select d.id as document_id, ${DOCUMENT_FIELDS}
     from manifest_editor.documents d
     where d.owner_id = $1 and ($2::timestamptz is null or (d.updated_at, d.id) < ($2::timestamptz, $3::uuid))
     order by d.updated_at desc, d.id desc
     limit $4`,
    [uid, cursor?.updatedAt ?? null, cursor?.id ?? null, DOCUMENT_LIST_PAGE_SIZE + 1],
  );
  const items = rows.slice(0, DOCUMENT_LIST_PAGE_SIZE).map(toDocument);
  const last = items.at(-1);
  const nextCursor = rows.length > DOCUMENT_LIST_PAGE_SIZE && last ? { updatedAt: last.updatedAt, id: last.id } : null;
  return { items, nextCursor };
}

async function loadDocument(db: Pool | PoolClient, documentId: string, uid: string) {
  // Read document totals and pages in the same statement snapshot. The page row
  // includes position once 002 is applied, while 001 documents can still open.
  const { rows } = await db.query<DocumentRow & PageRow>(
    `select p.*, ${DOCUMENT_FIELDS}
     from manifest_editor.documents d join manifest_editor.pages p on p.document_id = d.id
     where d.id = $1`, [documentId],
  );
  const document = toDocument(requireOwner(rows[0], uid));
  const pages = rows.map(toPage).sort((left, right) => left.position - right.position);
  return { document, pages };
}

async function lockDocument(client: PoolClient, documentId: string, uid: string): Promise<DocumentRow> {
  const { rows } = await client.query<DocumentRow>(
    `select d.id as document_id, ${DOCUMENT_FIELDS} from manifest_editor.documents d where d.id = $1 for update`,
    [documentId],
  );
  return requireOwner(rows[0], uid);
}

function editorTitle(value: unknown): string {
  return validate(EditorTitleSchema, value, "Invalid document title.").trim() || "Untitled";
}

async function renameDocument(pool: Pool, uid: string, documentId: string, value: unknown): Promise<Document> {
  const title = editorTitle(value);
  return transaction(pool, async (client) => {
    const document = await lockDocument(client, documentId, uid);
    if (document.title === title) return toDocument(document);

    const updatedAt = new Date(Math.max(Date.now(), document.document_updated_at.getTime() + 1));
    await client.query(
      "update manifest_editor.documents set title = $1, updated_at = $2 where id = $3",
      [title, updatedAt, documentId],
    );
    return toDocument({ ...document, title, document_updated_at: updatedAt });
  });
}

async function updateTypography(pool: Pool, uid: string, documentId: string, value: unknown): Promise<Document> {
  const preset = validate(TypographyPresetSchema, value, "Invalid typography preset.");
  return transaction(pool, async (client) => {
    const document = await lockDocument(client, documentId, uid);
    if (document.typography_preset === preset) return toDocument(document);

    const updatedAt = new Date(Math.max(Date.now(), document.document_updated_at.getTime() + 1));
    const minutes = estimateReadMinutes(document.word_count, preset);
    await client.query(
      "update manifest_editor.documents set typography_preset = $1, read_time_minutes = $2, updated_at = $3 where id = $4",
      [preset, minutes, updatedAt, documentId],
    );
    return toDocument({ ...document, typography_preset: preset, read_time_minutes: minutes, document_updated_at: updatedAt });
  });
}

async function deleteDocument(pool: Pool, uid: string, documentId: string, revision: unknown): Promise<{ id: string }> {
  const expected = validate(DocumentSchema.shape.updatedAt, revision, "Invalid document revision.");
  return transaction(pool, async (client) => {
    const document = await lockDocument(client, documentId, uid);
    if (document.document_updated_at.toISOString() !== expected) {
      throw new DbError("This document changed. Refresh the list before deleting it.", "conflict");
    }
    await client.query("delete from manifest_editor.documents where id = $1", [document.document_id]);
    return { id: document.document_id };
  });
}

async function createDocument(pool: Pool, uid: string, command: Record<string, unknown>) {
  const format = validate(CanvasFormatSchema, command.format, "Invalid document format.");
  const typographyPreset = validate(TypographyPresetSchema, command.typographyPreset, "Invalid typography preset.");
  const title = command.title === undefined ? "Untitled" : editorTitle(command.title);
  const id = randomUUID();
  const pageId = randomUUID();
  const now = new Date();

  return transaction(pool, async (client) => {
    await client.query(
      `insert into manifest_editor.documents (id, owner_id, title, format, typography_preset, created_at, updated_at)
       values ($1, $2, $3, $4, $5, $6, $6)`, [id, uid, title, format, typographyPreset, now],
    );
    await client.query(
      "insert into manifest_editor.pages (id, document_id, created_at, updated_at) values ($1, $2, $3, $3)",
      [pageId, id, now],
    );
    const { document, pages } = await loadDocument(client, id, uid);
    return { document, page: pages[0] };
  });
}

async function appendPage(pool: Pool, uid: string, documentId: string): Promise<Page> {
  return transaction(pool, async (client) => {
    const document = await lockDocument(client, documentId, uid);
    const now = new Date(Math.max(Date.now(), document.document_updated_at.getTime() + 1));
    const { rows } = await client.query<PageRow>(
      `insert into manifest_editor.pages (id, document_id, position, created_at, updated_at)
       values ($1, $2, $3, $4, $4) returning *`,
      [randomUUID(), documentId, document.page_count, now],
    );
    await client.query(
      "update manifest_editor.documents set page_count = page_count + 1, updated_at = $1 where id = $2",
      [now, documentId],
    );
    return toPage(rows[0]);
  });
}

async function reorderPages(pool: Pool, uid: string, documentId: string, value: unknown): Promise<{ pages: Page[] }> {
  const pageIds = validate(PageOrderSchema, value, "Invalid page order.");
  return transaction(pool, async (client) => {
    const document = await lockDocument(client, documentId, uid);
    const { rows } = await client.query<PageRow>(
      "select * from manifest_editor.pages where document_id = $1 order by position", [documentId],
    );
    const pages = rows.map(toPage);
    const pagesById = new Map(pages.map((page) => [page.id, page]));
    if (pageIds.length !== rows.length || pageIds.some((id) => !pagesById.has(id))) {
      throw new DbError("The document's pages changed. Reopen it before reordering.", "conflict");
    }
    if (rows.every((row, position) => row.id === pageIds[position])) {
      return { pages };
    }

    // Move every page above both sets of positions before writing the final order.
    const offset = Math.max(pages.length, pages[pages.length - 1].position + 1);
    await client.query(
      "update manifest_editor.pages set position = position + $2 where document_id = $1", [documentId, offset],
    );
    await client.query(
      `update manifest_editor.pages as page set position = (ordered.ordinality - 1)::integer
       from unnest($2::uuid[]) with ordinality as ordered(id, ordinality)
       where page.document_id = $1 and page.id = ordered.id`, [documentId, pageIds],
    );
    const updatedAt = new Date(Math.max(Date.now(), document.document_updated_at.getTime() + 1));
    await client.query(
      "update manifest_editor.documents set updated_at = $1 where id = $2", [updatedAt, documentId],
    );
    return { pages: pageIds.map((id, position) => ({ ...pagesById.get(id)!, position })) };
  });
}

async function deletePage(pool: Pool, uid: string, documentId: string, command: Record<string, unknown>): Promise<{ pages: Page[] }> {
  const pageId = validate(PageSchema.shape.id, command.pageId, "Invalid page ID.").toLowerCase();
  const expected = validate(PageSchema.shape.updatedAt, command.expectedUpdatedAt, "Invalid page revision.");
  return transaction(pool, async (client) => {
    const document = await lockDocument(client, documentId, uid);
    const { rows } = await client.query<PageRow>(
      "select * from manifest_editor.pages where document_id = $1 order by position", [documentId],
    );
    const existing = rows.map(toPage);
    const removed = existing.find((page) => page.id === pageId);
    if (!removed) throw new DbError("Page not found.", "not-found");
    if (existing.length === 1) throw new DbError("Keep at least one page in the document.", "conflict");
    if (removed.updatedAt !== expected) throw new DbError("This page changed. Reopen the document before deleting it.", "conflict");

    await client.query("delete from manifest_editor.pages where id = $1 and document_id = $2", [pageId, documentId]);
    // Shift later pages out of the way before closing the gap under the unique position index.
    const offset = existing.length;
    await client.query(
      "update manifest_editor.pages set position = position + $3 where document_id = $1 and position > $2",
      [documentId, removed.position, offset],
    );
    await client.query(
      "update manifest_editor.pages set position = position - $2 - 1 where document_id = $1 and position >= $2",
      [documentId, offset],
    );

    const pages = existing.filter((page) => page.id !== pageId).map((page, position) => ({ ...page, position }));
    const totalWords = pages.reduce((total, page) => total + countWords(page.content.blocks), 0);
    const updatedAt = new Date(Math.max(Date.now(), document.document_updated_at.getTime() + 1));
    await client.query(
      `update manifest_editor.documents set page_count = $1, word_count = $2, read_time_minutes = $3, updated_at = $4
       where id = $5`, [pages.length, totalWords, estimateReadMinutes(totalWords, document.typography_preset), updatedAt, documentId],
    );
    return { pages };
  });
}

function writingDay(now: Date, zone: unknown): string {
  if (zone === undefined) return localDateKey(now, "UTC");
  if (typeof zone !== "string" || !zone || zone.length > 100) {
    throw new DbError("Invalid writing time zone.", "invalid");
  }
  try {
    return localDateKey(now, zone);
  } catch (error) {
    if (error instanceof RangeError) throw new DbError("Invalid writing time zone.", "invalid");
    throw error;
  }
}

async function savePage(pool: Pool, uid: string, command: Record<string, unknown>) {
  const documentId = validate(DocumentSchema.shape.id, command.documentId, "Invalid document ID.");
  const pageId = validate(PageSchema.shape.id, command.pageId, "Invalid page ID.");
  const expected = validate(PageSchema.shape.updatedAt, command.expectedUpdatedAt, "Invalid page revision.");
  const content = validate(CanvasContentSchema, { blocks: command.blocks }, "Invalid page content.");
  if (content.blocks.some((block) => block.type === "image" &&
      (block.imageUrl !== undefined || block.storagePath !== undefined ||
       block.imageWidth !== undefined || block.imageHeight !== undefined))) {
    throw new DbError("Image uploads are unavailable in the text preview.", "invalid");
  }
  const now = new Date();
  const day = writingDay(now, command.timeZone);

  return transaction(pool, async (client) => {
    const document = await lockDocument(client, documentId, uid);
    const { rows } = await client.query<PageRow>(
      "select * from manifest_editor.pages where id = $1 and document_id = $2", [pageId, documentId],
    );
    if (!rows[0]) throw new DbError("Page not found.", "not-found");
    const page = toPage(rows[0]);
    if (expected !== page.updatedAt) throw new DbError("This page changed since it was loaded.", "conflict");

    const oldWords = countWords(page.content.blocks);
    const words = countWords(content.blocks);
    const totalWords = document.word_count + words - oldWords;
    const updatedAt = new Date(Math.max(now.getTime(), rows[0].updated_at.getTime() + 1, document.document_updated_at.getTime() + 1));
    await client.query(
      "update manifest_editor.pages set content = $1, updated_at = $2 where id = $3",
      [JSON.stringify(content), updatedAt, pageId],
    );
    await client.query(
      `update manifest_editor.documents set word_count = $1, read_time_minutes = $2, updated_at = $3
       where id = $4`, [totalWords, estimateReadMinutes(totalWords, document.typography_preset), updatedAt, documentId],
    );
    if (words > oldWords) {
      await client.query(
        `insert into manifest_editor.writing_sessions as existing (user_id, date, word_count) values ($1, $2, $3)
         on conflict (user_id, date) do update set word_count = existing.word_count + excluded.word_count`,
        [uid, day, words - oldWords],
      );
    }
    return { ...page, content, updatedAt: updatedAt.toISOString() };
  });
}

export function createNeonEditorHandler(pool: Pool, verifyFirebaseToken: VerifyFirebaseToken, webSecret?: string) {
  return async (request: Request): Promise<Response> => {
    const reply = (value: unknown, status = 200) => Response.json(value, {
      status, headers: { "cache-control": "no-store" },
    });
    if (new URL(request.url).pathname !== "/editor") {
      return reply({ error: "Editor endpoint not found.", kind: "not-found" }, 404);
    }
    if (request.method !== "POST") {
      return reply({ error: "Use POST for editor commands.", kind: "invalid" }, 405);
    }
    const actor = await authenticate(request, verifyFirebaseToken, webSecret);
    if (!actor) return reply({ error: "Sign in to edit documents.", kind: "forbidden" }, 401);

    try {
      const command = await readCommand(request);
      if (command.kind === "list") return reply({ data: await listDocuments(pool, actor.uid, command.cursor) });
      if (command.kind === "rename" || command.kind === "reorder" || command.kind === "deletePage" ||
          command.kind === "deleteDocument" || command.kind === "typography") {
        const id = validate(DocumentSchema.shape.id, command.documentId, "Invalid document ID.");
        if (command.kind === "reorder") return reply({ data: await reorderPages(pool, actor.uid, id, command.pageIds) });
        if (command.kind === "deletePage") return reply({ data: await deletePage(pool, actor.uid, id, command) });
        if (command.kind === "deleteDocument") return reply({ data: await deleteDocument(pool, actor.uid, id, command.expectedUpdatedAt) });
        if (command.kind === "typography") return reply({ data: await updateTypography(pool, actor.uid, id, command.typographyPreset) });
        return reply({ data: await renameDocument(pool, actor.uid, id, command.title) });
      }
      if (!["profile", "create", "open", "save", "append"].some((kind) => kind === command.kind)) {
        throw new DbError("Unknown editor command.", "invalid");
      }
      const profile = await ensureProfile(pool, actor);
      if (command.kind === "profile") return reply({ data: profile });
      if (command.kind === "create") return reply({ data: await createDocument(pool, actor.uid, command) });
      if (command.kind === "save") return reply({ data: await savePage(pool, actor.uid, command) });

      const id = validate(DocumentSchema.shape.id, command.documentId, "Invalid document ID.");
      if (command.kind === "append") return reply({ data: await appendPage(pool, actor.uid, id) });
      return reply({ data: await loadDocument(pool, id, actor.uid) });
    } catch (error) {
      if (error instanceof DbError) return reply({ error: error.message, kind: error.kind }, STATUS[error.kind]);
      const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
      if (/^(08|ECONN|ETIMEDOUT|57P0[123])/.test(code)) {
        return reply({ error: "The editor database is temporarily unavailable.", kind: "network" }, 503);
      }
      console.error("An editor command failed.");
      return reply({ error: "The editor command failed.", kind: "unknown" }, 500);
    }
  };
}
