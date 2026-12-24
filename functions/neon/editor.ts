import { createHash, randomUUID } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import { countWords, estimateReadMinutes } from "../../packages/core/src";
import { localDateKey } from "../../packages/core/src/streaks";
import { DbError, type DbErrorKind } from "../../packages/db/src/errors";
import {
  CanvasContentSchema, CanvasFormatSchema, ContentStateSchema, DocumentSchema, PageSchema, TypographyPresetSchema,
  type CanvasContent, type ContentState, type Document, type Page,
} from "../../packages/types/src/document";
import { TrayPhotoSchema, type TrayPhoto } from "../../packages/types/src/flow";
import type { Profile } from "../../packages/types/src/profile";
import { documentAccess, ownRecordAccess, storageUploadAllowed, type DocumentAccess } from "./access";
import type { HighlightColor, HighlightInput } from "../../packages/types/src/highlight";
import { anthologyCommand, anthologyCoverAccess, replaceAnthologyCover, SIGNED_OUT_ANTHOLOGY } from "./anthologies";
import { discoveryCommand, SIGNED_IN_DISCOVERY } from "./discovery";
import { interactionCommand, SIGNED_IN_INTERACTIONS } from "./interactions";
import { cancelDocumentPublish, scheduleDocumentPublish, transitionDocument } from "./publish";
import {
  changeHighlightColor, listHighlights, readReaderState, removeHighlight, saveHighlight, saveReadingProgress, setDocumentBookmark,
} from "./reader";
import {
  collaboratorMap, documentFromRow, inviteCollaborator, listCollaborators, listSharedDocuments, pageFromRow, readDocument,
  revokeCollaborator, storedState, tokenMatches, DOCUMENT_FIELDS, type CollaboratorRole, type DocumentRow, type PageRow,
} from "./sharing";
import { IMAGE_EXTENSIONS, readImageBody, sniffImage, splitStoragePath, type ObjectStore } from "./storage";
import { listWritingSessions, readAuthorHome, readDashboard, readStudio } from "./studio";

const IMAGE_BUCKET = "document-images";
/** FEAT-045: a document's photo tray holds at most this many photos. */
const MAX_TRAY_PHOTOS = 5;
const TrayPathSchema = TrayPhotoSchema.shape.storagePath.max(512);

export interface NeonEditorOptions {
  /** Neon Object Storage for image zones; without it the image routes answer 503. */
  store?: ObjectStore;
}

export interface UploadedImage {
  storagePath: string;
  imageWidth: number;
  imageHeight: number;
}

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

type Schema<T> = { safeParse(value: unknown): { success: true; data: T } | { success: false } };
type VerifyToken = (token: string) => Promise<Actor>;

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

async function authenticate(request: Request, verify: VerifyToken): Promise<Actor | null> {
  const authorization = request.headers.get("authorization") ?? "";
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

// Only the owner's reads carry the draft token (FEAT-008).
function toDocument(row: DocumentRow, uid: string): Document {
  const document = documentFromRow(row);
  const draftToken = row.stored?.draft_token;
  return ownRecordAccess(row.owner_id, uid).ok && typeof draftToken === "string" ? { ...document, draftToken } : document;
}

// The owner needs no collaborator lookup.
const collaboratorsFor = (
  db: Pool | PoolClient, ownerId: string, documentId: string, uid: string,
): Promise<Record<string, CollaboratorRole>> =>
  ownRecordAccess(ownerId, uid).ok ? Promise.resolve({}) : collaboratorMap(db, documentId, uid);

const toPage = pageFromRow;

type AccessNeed = keyof DocumentAccess;

// Access uses the stored content state (FEAT-007) and the document's collaborators (FEAT-008).
async function requireAccess(
  db: Pool | PoolClient, row: DocumentRow | undefined, uid: string, need: AccessNeed = "write",
): Promise<DocumentRow> {
  if (!row) throw new DbError("Document not found.", "not-found");
  const collaborators = await collaboratorsFor(db, row.owner_id, row.document_id, uid);
  if (!documentAccess({ ownerId: row.owner_id, contentState: storedState(row), collaborators }, uid)[need]) {
    throw new DbError("You cannot edit this document.", "forbidden");
  }
  return row;
}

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
  const items = rows.slice(0, DOCUMENT_LIST_PAGE_SIZE).map((row) => toDocument(row, uid));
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
  const document = toDocument(await requireAccess(db, rows[0], uid, "read"), uid);
  const pages = rows.map(toPage).sort((left, right) => left.position - right.position);
  return { document, pages };
}

async function lockDocument(client: PoolClient, documentId: string, uid: string, need: AccessNeed = "write"): Promise<DocumentRow> {
  const { rows } = await client.query<DocumentRow>(
    `select d.id as document_id, ${DOCUMENT_FIELDS} from manifest_editor.documents d where d.id = $1 for update`,
    [documentId],
  );
  return requireAccess(client, rows[0], uid, need);
}

function editorTitle(value: unknown): string {
  return validate(EditorTitleSchema, value, "Invalid document title.").trim() || "Untitled";
}

async function renameDocument(pool: Pool, uid: string, documentId: string, value: unknown): Promise<Document> {
  const title = editorTitle(value);
  return transaction(pool, async (client) => {
    const document = await lockDocument(client, documentId, uid);
    if (document.title === title) return toDocument(document, uid);

    const updatedAt = new Date(Math.max(Date.now(), document.document_updated_at.getTime() + 1));
    await client.query(
      "update manifest_editor.documents set title = $1, updated_at = $2 where id = $3",
      [title, updatedAt, documentId],
    );
    return toDocument({ ...document, title, document_updated_at: updatedAt }, uid);
  });
}

async function updateTypography(pool: Pool, uid: string, documentId: string, value: unknown): Promise<Document> {
  const preset = validate(TypographyPresetSchema, value, "Invalid typography preset.");
  return transaction(pool, async (client) => {
    const document = await lockDocument(client, documentId, uid);
    if (document.typography_preset === preset) return toDocument(document, uid);

    const updatedAt = new Date(Math.max(Date.now(), document.document_updated_at.getTime() + 1));
    const minutes = estimateReadMinutes(document.word_count, preset);
    await client.query(
      "update manifest_editor.documents set typography_preset = $1, read_time_minutes = $2, updated_at = $3 where id = $4",
      [preset, minutes, updatedAt, documentId],
    );
    return toDocument({ ...document, typography_preset: preset, read_time_minutes: minutes, document_updated_at: updatedAt }, uid);
  });
}

// Image records that a statement removes; their objects are deleted after the transaction commits.
// `removed` is undefined when the editor has no object store (and no images table).
async function imageRecordsOf(client: PoolClient, column: "page_id" | "document_id", id: string, removed?: string[]) {
  if (!removed) return;
  const { rows } = await client.query<{ storage_path: string }>(
    `select storage_path from manifest_editor.images where ${column} = $1 for update`, [id],
  );
  removed.push(...rows.map((row) => row.storage_path));
}

async function deleteObjects(store: ObjectStore | undefined, storagePaths: string[]) {
  if (!store) return;
  await Promise.all(storagePaths.map(async (storagePath) => {
    const location = splitStoragePath(storagePath);
    if (!location) return;
    try {
      await store.delete(location.bucket, location.key);
    } catch {
      console.error("An image object could not be deleted.");
    }
  }));
}

async function deleteDocument(
  pool: Pool, uid: string, documentId: string, revision: unknown, removed?: string[],
): Promise<{ id: string }> {
  const expected = validate(DocumentSchema.shape.updatedAt, revision, "Invalid document revision.");
  return transaction(pool, async (client) => {
    const document = await lockDocument(client, documentId, uid, "manage");
    if (document.document_updated_at.toISOString() !== expected) {
      throw new DbError("This document changed. Refresh the list before deleting it.", "conflict");
    }
    await imageRecordsOf(client, "document_id", document.document_id, removed);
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

async function deletePage(
  pool: Pool, uid: string, documentId: string, command: Record<string, unknown>, removedImages?: string[],
): Promise<{ pages: Page[] }> {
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

    await imageRecordsOf(client, "page_id", pageId, removedImages);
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
    const totalWords = pages.reduce((total, page) => total + countWords(page.content), 0);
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

function placedImages(content: CanvasContent): Set<string> {
  return new Set(content.blocks.flatMap((block) => block.type === "image" && block.storagePath ? [block.storagePath] : []));
}

// FEAT-045: the photos a page's flow content places as float images.
function floatImages(content: CanvasContent): Set<string> {
  return new Set((content.flow?.content ?? []).flatMap((node) => node.type === "floatImage" ? [node.attrs.storagePath] : []));
}

// A save sends either blocks or, for flow content (FEAT-045), flow with no blocks.
function savedContent(command: Record<string, unknown>): CanvasContent {
  if (command.flow === undefined) return validate(CanvasContentSchema, { blocks: command.blocks }, "Invalid page content.");
  if (command.blocks !== undefined && !(Array.isArray(command.blocks) && command.blocks.length === 0)) {
    throw new DbError("Save either blocks or flow content, not both.", "invalid");
  }
  return validate(CanvasContentSchema, { blocks: [], flow: command.flow }, "Invalid page content.");
}

async function savePage(pool: Pool, uid: string, command: Record<string, unknown>, removedImages?: string[]) {
  const documentId = validate(DocumentSchema.shape.id, command.documentId, "Invalid document ID.");
  const pageId = validate(PageSchema.shape.id, command.pageId, "Invalid page ID.");
  const expected = validate(PageSchema.shape.updatedAt, command.expectedUpdatedAt, "Invalid page revision.");
  const content = savedContent(command);
  if (!removedImages && (floatImages(content).size || content.blocks.some((block) => block.type === "image" &&
      (block.imageUrl !== undefined || block.storagePath !== undefined ||
       block.imageWidth !== undefined || block.imageHeight !== undefined)))) {
    throw new DbError("Image uploads are unavailable in the text preview.", "invalid");
  }
  // The image record, not the client, supplies an image's size; a client-sent imageUrl is dropped.
  content.blocks = content.blocks.map((block) => {
    if (block.type !== "image") return block;
    const { imageUrl: _url, imageWidth: _width, imageHeight: _height, ...zone } = block;
    return zone;
  });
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
    // FEAT-048: blocks replace flow content only when the save says so explicitly (the web editor's Undo of a
    // conversion), so a client without the flow editor cannot erase it.
    if (page.content.flow && command.flow === undefined && command.replaceFlow !== true) {
      throw new DbError("This page uses flowing text. Edit it in the web editor.", "conflict");
    }

    if (removedImages) {
      const next = placedImages(content);
      if (next.size) {
        const images = await client.query<{ storage_path: string; width: number; height: number }>(
          `select storage_path, width, height from manifest_editor.images
           where page_id = $1 and document_id = $2 and storage_path = any($3::text[])`,
          [pageId, documentId, [...next]],
        );
        const sizes = new Map(images.rows.map((row) => [row.storage_path, row]));
        if (sizes.size !== next.size) throw new DbError("Upload this image to the page before placing it.", "invalid");
        content.blocks = content.blocks.map((block) => {
          if (block.type !== "image" || !block.storagePath) return block;
          const size = sizes.get(block.storagePath)!;
          return { ...block, imageWidth: size.width, imageHeight: size.height };
        });
      }
      // A float image must be one of this document's photos: in its photo tray or uploaded to one of its pages.
      const floats = floatImages(content);
      if (floats.size) {
        const known = await client.query<{ storage_path: string }>(
          `select storage_path from manifest_editor.images where document_id = $1 and storage_path = any($2::text[])`,
          [documentId, [...floats]],
        );
        if (known.rowCount !== floats.size) {
          throw new DbError("Add this photo to the document's photo tray before placing it.", "invalid");
        }
      }
      // Only this page's own uploads are deleted when they leave it; tray photos have no page and stay in the tray.
      const previous = new Set([...placedImages(page.content), ...floatImages(page.content)]);
      const dropped = [...previous].filter((path) => !next.has(path) && !floats.has(path));
      if (dropped.length) {
        const deleted = await client.query<{ storage_path: string }>(
          `delete from manifest_editor.images where page_id = $1 and storage_path = any($2::text[]) returning storage_path`,
          [pageId, dropped],
        );
        removedImages.push(...deleted.rows.map((row) => row.storage_path));
      }
    }

    const oldWords = countWords(page.content);
    const words = countWords(content);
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

async function uploadImage(pool: Pool, store: ObjectStore, uid: string, request: Request, url: URL): Promise<UploadedImage> {
  const documentId = validate(DocumentSchema.shape.id, url.searchParams.get("documentId"), "Invalid document ID.").toLowerCase();
  const pageId = validate(PageSchema.shape.id, url.searchParams.get("pageId"), "Invalid page ID.").toLowerCase();
  const bytes = await readImageBody(request);
  const image = sniffImage(bytes);
  if (!image) throw new DbError("Upload a JPEG, PNG, GIF or WebP image.", "invalid");
  const name = `${randomUUID()}.${IMAGE_EXTENSIONS[image.contentType]}`;
  // The sniffed type, never the request's Content-Type, is checked and stored.
  const decision = storageUploadAllowed(
    { path: `${IMAGE_BUCKET}/${uid}/${name}`, contentType: image.contentType, size: bytes.byteLength }, uid,
  );
  if (!decision.ok) throw new DbError(decision.reason, "invalid");

  let stored: { key: string } | undefined;
  try {
    return await transaction(pool, async (client) => {
      const document = await lockDocument(client, documentId, uid);
      const page = await client.query("select 1 from manifest_editor.pages where id = $1 and document_id = $2", [pageId, documentId]);
      if (!page.rowCount) throw new DbError("Page not found.", "not-found");
      const key = `${document.owner_id}/${documentId}/${pageId}/${name}`;
      const storagePath = `${IMAGE_BUCKET}/${key}`;
      await client.query(
        `insert into manifest_editor.images (storage_path, document_id, page_id, content_type, width, height)
         values ($1, $2, $3, $4, $5, $6)`,
        [storagePath, documentId, pageId, image.contentType, image.width, image.height],
      );
      await store.put(IMAGE_BUCKET, key, bytes, image.contentType);
      stored = { key };
      return { storagePath, imageWidth: image.width, imageHeight: image.height };
    });
  } catch (error) {
    // The record rolled back, so its object must not stay behind.
    if (stored) await deleteObjects(store, [`${IMAGE_BUCKET}/${stored.key}`]);
    throw error;
  }
}

// FEAT-045: the owner adds a photo to the document's photo tray, stored under {ownerId}/{documentId}/tray/.
async function uploadTrayPhoto(pool: Pool, store: ObjectStore, uid: string, request: Request, url: URL): Promise<UploadedImage> {
  const documentId = validate(DocumentSchema.shape.id, url.searchParams.get("documentId"), "Invalid document ID.").toLowerCase();
  const bytes = await readImageBody(request);
  const image = sniffImage(bytes);
  if (!image) throw new DbError("Upload a JPEG, PNG, GIF or WebP image.", "invalid");
  const name = `${randomUUID()}.${IMAGE_EXTENSIONS[image.contentType]}`;
  const decision = storageUploadAllowed(
    { path: `${IMAGE_BUCKET}/${uid}/${name}`, contentType: image.contentType, size: bytes.byteLength }, uid,
  );
  if (!decision.ok) throw new DbError(decision.reason, "invalid");

  let stored: string | undefined;
  try {
    return await transaction(pool, async (client) => {
      const document = await lockDocument(client, documentId, uid, "manage");
      const { rows } = await client.query<{ count: number; latest: Date | null }>(
        `select count(*)::integer as count, max(created_at) as latest
         from manifest_editor.images where document_id = $1 and in_tray`, [documentId],
      );
      if ((rows[0]?.count ?? 0) >= MAX_TRAY_PHOTOS) {
        throw new DbError("The photo tray holds up to five photos. Remove one before adding another.", "invalid");
      }
      // Upload order is kept even when two uploads land in the same millisecond.
      const latest = rows[0]?.latest?.getTime() ?? 0;
      const createdAt = new Date(Math.max(Date.now(), latest + 1));
      const key = `${document.owner_id}/${documentId}/tray/${name}`;
      const storagePath = `${IMAGE_BUCKET}/${key}`;
      await client.query(
        `insert into manifest_editor.images (storage_path, document_id, page_id, in_tray, content_type, width, height, created_at)
         values ($1, $2, null, true, $3, $4, $5, $6)`,
        [storagePath, documentId, image.contentType, image.width, image.height, createdAt],
      );
      await store.put(IMAGE_BUCKET, key, bytes, image.contentType);
      stored = storagePath;
      return { storagePath, imageWidth: image.width, imageHeight: image.height };
    });
  } catch (error) {
    if (stored) await deleteObjects(store, [stored]);
    throw error;
  }
}

async function listTray(pool: Pool, uid: string, documentId: string): Promise<TrayPhoto[]> {
  const { rows: documents } = await pool.query<DocumentRow>(
    `select d.id as document_id, ${DOCUMENT_FIELDS} from manifest_editor.documents d where d.id = $1`, [documentId],
  );
  await requireAccess(pool, documents[0], uid, "manage");
  const { rows } = await pool.query<{ storage_path: string; content_type: TrayPhoto["contentType"]; width: number; height: number; created_at: Date }>(
    `select storage_path, content_type, width, height, created_at from manifest_editor.images
     where document_id = $1 and in_tray order by created_at, storage_path`, [documentId],
  );
  return rows.map((row) => ({
    storagePath: row.storage_path, contentType: row.content_type, width: row.width, height: row.height,
    createdAt: row.created_at.toISOString(),
  }));
}

// A photo placed on a page stays until it is removed from that page's flow content.
async function removeTrayPhoto(
  pool: Pool, uid: string, documentId: string, storagePath: string, removed: string[],
): Promise<{ storagePath: string }> {
  return transaction(pool, async (client) => {
    await lockDocument(client, documentId, uid, "manage");
    const photo = await client.query(
      "select 1 from manifest_editor.images where storage_path = $1 and document_id = $2 and in_tray for update",
      [storagePath, documentId],
    );
    if (!photo.rowCount) throw new DbError("Photo not found in the photo tray.", "not-found");
    const placed = await client.query(
      `select 1 from manifest_editor.pages where document_id = $1 and content -> 'flow' -> 'content' @> $2::jsonb limit 1`,
      [documentId, JSON.stringify([{ type: "floatImage", attrs: { storagePath } }])],
    );
    if (placed.rowCount) throw new DbError("Remove this photo from its page before removing it from the photo tray.", "conflict");
    await client.query("delete from manifest_editor.images where storage_path = $1", [storagePath]);
    removed.push(storagePath);
    return { storagePath };
  });
}

// FEAT-012: an anthology cover for its owner, stored under document-images/{ownerId}/anthologies/{anthologyId}/.
// The previous cover object is deleted after the commit.
async function uploadAnthologyCover(
  pool: Pool, store: ObjectStore, uid: string, request: Request, url: URL,
): Promise<{ storagePath: string; coverImageUrl: string }> {
  const bytes = await readImageBody(request);
  const image = sniffImage(bytes);
  if (!image) throw new DbError("Upload a JPEG, PNG, GIF or WebP image.", "invalid");
  const name = `${randomUUID()}.${IMAGE_EXTENSIONS[image.contentType]}`;
  const decision = storageUploadAllowed(
    { path: `${IMAGE_BUCKET}/${uid}/${name}`, contentType: image.contentType, size: bytes.byteLength }, uid,
  );
  if (!decision.ok) throw new DbError(decision.reason, "invalid");

  let stored: string | undefined;
  try {
    const { storagePath, previous } = await replaceAnthologyCover(pool, uid, url.searchParams.get("anthologyId"),
      async (ownerId, anthologyId) => {
        const key = `${ownerId}/anthologies/${anthologyId}/${name}`;
        await store.put(IMAGE_BUCKET, key, bytes, image.contentType);
        stored = `${IMAGE_BUCKET}/${key}`;
        return stored;
      });
    if (previous && previous !== storagePath) await deleteObjects(store, [previous]);
    return { storagePath, coverImageUrl: `/api/images/${storagePath}` };
  } catch (error) {
    if (stored) await deleteObjects(store, [stored]);
    throw error;
  }
}

// FEAT-012: an anthology cover is served to anyone while its anthology is public and to its owner otherwise.
async function readAnthologyCover(
  pool: Pool, store: ObjectStore, uid: string | null, storagePath: string,
): Promise<Response | null> {
  const cover = await anthologyCoverAccess(pool, storagePath);
  if (!cover) return null;
  if (!cover.isPublic) {
    if (uid === null) throw new DbError("Sign in to use images.", "forbidden");
    if (!ownRecordAccess(cover.ownerId, uid).ok) throw new DbError("Image not found.", "not-found");
  }
  const location = splitStoragePath(storagePath);
  const object = location && await store.get(location.bucket, location.key);
  if (!object) throw new DbError("Image not found.", "not-found");
  return new Response(object.bytes as unknown as BodyInit, {
    headers: { "content-type": object.contentType, "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
  });
}

// A session keeps the FEAT-008 rules. Signed out (uid null), the image is served while its document is public,
// or while it is a draft and `draftToken` matches (FEAT-009 ISS-1); otherwise 401.
async function readImage(
  pool: Pool, store: ObjectStore, uid: string | null, storagePath: string, draftToken: string | null,
): Promise<Response> {
  const { rows } = await pool.query<{
    content_type: string; document_id: string; owner_id: string; content_state: string | null; draft_token: string | null;
  }>(
    `select i.content_type, i.document_id, d.owner_id, to_jsonb(d) ->> 'content_state' as content_state,
       to_jsonb(d) ->> 'draft_token' as draft_token
     from manifest_editor.images i join manifest_editor.documents d on d.id = i.document_id where i.storage_path = $1`,
    [storagePath],
  );
  const row = rows[0];
  const signedOut = () => new DbError("Sign in to use images.", "forbidden");
  if (!row) {
    const cover = await readAnthologyCover(pool, store, uid, storagePath);
    if (cover) return cover;
    if (uid === null) throw signedOut();
    throw new DbError("Image not found.", "not-found");
  }
  const parsed = ContentStateSchema.safeParse(row.content_state);
  const state = parsed.success ? parsed.data : "private";
  if (uid === null) {
    const allowed = state === "public" ||
      (state === "draft" && draftToken !== null && draftToken.length <= 256 && tokenMatches(row.draft_token, draftToken));
    if (!allowed) throw signedOut();
  } else {
    const collaborators = await collaboratorsFor(pool, row.owner_id, row.document_id, uid);
    if (!documentAccess({ ownerId: row.owner_id, contentState: state, collaborators }, uid).read) {
      throw new DbError("You cannot read this image.", "forbidden");
    }
  }
  const location = splitStoragePath(storagePath);
  const object = location && await store.get(location.bucket, location.key);
  if (!object) throw new DbError("Image not found.", "not-found");
  return new Response(object.bytes as unknown as BodyInit, {
    headers: { "content-type": rows[0].content_type, "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
  });
}

const READER_COMMANDS = new Set(["highlight", "highlights", "highlightColor", "removeHighlight", "bookmark", "progress", "readerState"]);

// FEAT-009 reader commands; writes with no result answer null.
async function readerCommand(pool: Pool, uid: string, command: Record<string, unknown>): Promise<unknown> {
  const documentId = command.documentId as string;
  switch (command.kind) {
    case "highlight": {
      const { kind: _kind, ...input } = command;
      return saveHighlight(pool, uid, input as unknown as HighlightInput);
    }
    case "highlights": return listHighlights(pool, uid, documentId);
    case "highlightColor":
      await changeHighlightColor(pool, uid, documentId, command.highlightId as string, command.color as HighlightColor);
      return null;
    case "removeHighlight":
      await removeHighlight(pool, uid, documentId, command.highlightId as string);
      return null;
    case "bookmark": return setDocumentBookmark(pool, uid, documentId, command.bookmarked as boolean);
    case "progress":
      await saveReadingProgress(pool, uid, documentId, command.pageNumber as number);
      return null;
    default: return readReaderState(pool, uid, documentId);
  }
}

function imageStoragePath(pathname: string): string | null {
  try {
    const storagePath = decodeURIComponent(pathname.slice("/editor/images/".length));
    return storagePath.length > 0 && storagePath.length <= 512 ? storagePath : null;
  } catch {
    return null;
  }
}

export function createNeonEditorHandler(pool: Pool, verify: VerifyToken, options: NeonEditorOptions = {}) {
  const { store } = options;
  return async (request: Request): Promise<Response> => {
    const reply = (value: unknown, status = 200) => Response.json(value, {
      status, headers: { "cache-control": "no-store" },
    });
    const failure = (error: unknown) => {
      if (error instanceof DbError) return reply({ error: error.message, kind: error.kind }, STATUS[error.kind]);
      const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
      if (/^(08|ECONN|ETIMEDOUT|57P0[123])/.test(code)) {
        return reply({ error: "The editor database is temporarily unavailable.", kind: "network" }, 503);
      }
      console.error("An editor command failed.");
      return reply({ error: "The editor command failed.", kind: "unknown" }, 500);
    };
    const url = new URL(request.url);
    if (url.pathname === "/editor/images" || url.pathname.startsWith("/editor/images/")) {
      const reading = url.pathname !== "/editor/images";
      if (request.method !== (reading ? "GET" : "POST")) {
        return reply({ error: reading ? "Use GET to read an image." : "Use POST to upload an image.", kind: "invalid" }, 405);
      }
      const actor = await authenticate(request, verify);
      const signedOut = () => reply({ error: "Sign in to use images.", kind: "forbidden" }, 401);
      if (!actor && !reading) return signedOut();
      if (!store) return reply({ error: "Image storage is unavailable.", kind: "network" }, 503);
      try {
        if (!reading && url.searchParams.has("anthologyId")) {
          return reply({ data: await uploadAnthologyCover(pool, store, actor!.uid, request, url) });
        }
        if (!reading && url.searchParams.get("target") === "tray") {
          return reply({ data: await uploadTrayPhoto(pool, store, actor!.uid, request, url) });
        }
        if (!reading) return reply({ data: await uploadImage(pool, store, actor!.uid, request, url) });
        const storagePath = imageStoragePath(url.pathname);
        if (!storagePath) throw new DbError("Image not found.", "not-found");
        return await readImage(pool, store, actor?.uid ?? null, storagePath, url.searchParams.get("draftToken"));
      } catch (error) {
        // Signed out, a refused image answers 401 as before (FEAT-009 ISS-1).
        if (!actor && error instanceof DbError && error.kind === "forbidden") return signedOut();
        return failure(error);
      }
    }
    if (url.pathname === "/editor/read") {
      if (request.method !== "POST") return reply({ error: "Use POST to read a document.", kind: "invalid" }, 405);
      // FEAT-008: signed out is allowed; an invalid session is treated as signed out.
      const reader = await authenticate(request, verify);
      try {
        const command = await readCommand(request);
        return reply({ data: await readDocument(pool, command.documentId as string, {
          uid: reader?.uid ?? null, draftToken: command.draftToken,
        }) });
      } catch (error) {
        return failure(error);
      }
    }
    if (url.pathname === "/editor/discover") {
      if (request.method !== "POST") return reply({ error: "Use POST to discover documents.", kind: "invalid" }, 405);
      // FEAT-010: signed out is allowed except for follow and the following list; an invalid session is signed out.
      const viewer = await authenticate(request, verify);
      try {
        const command = await readCommand(request);
        if (!viewer && SIGNED_IN_DISCOVERY.has(command.kind as string)) {
          return reply({ error: "Sign in to follow writers.", kind: "forbidden" }, 401);
        }
        return reply({ data: await discoveryCommand(pool, viewer?.uid ?? null, command) });
      } catch (error) {
        return failure(error);
      }
    }
    if (url.pathname === "/editor/interact") {
      if (request.method !== "POST") return reply({ error: "Use POST for comments and polls.", kind: "invalid" }, 405);
      // FEAT-011: comments, polls and counts answer signed out; an invalid session is signed out.
      const viewer = await authenticate(request, verify);
      try {
        const command = await readCommand(request);
        if (!viewer && SIGNED_IN_INTERACTIONS.has(command.kind as string)) {
          return reply({ error: "Sign in to comment, vote or add a poll.", kind: "forbidden" }, 401);
        }
        return reply({ data: await interactionCommand(pool, viewer?.uid ?? null, command) });
      } catch (error) {
        return failure(error);
      }
    }
    if (url.pathname === "/editor/anthology") {
      if (request.method !== "POST") return reply({ error: "Use POST for anthologies.", kind: "invalid" }, 405);
      // FEAT-012: reading one anthology answers signed out; an invalid session is signed out.
      const viewer = await authenticate(request, verify);
      try {
        const command = await readCommand(request);
        if (!viewer && !SIGNED_OUT_ANTHOLOGY.has(command.kind as string)) {
          return reply({ error: "Sign in to manage anthologies.", kind: "forbidden" }, 401);
        }
        // A deleted anthology's cover object is deleted after the commit.
        const covers: string[] = [];
        const data = await anthologyCommand(pool, viewer?.uid ?? null, command, covers);
        if (covers.length) await deleteObjects(store, covers);
        return reply({ data });
      } catch (error) {
        return failure(error);
      }
    }
    if (url.pathname !== "/editor") {
      return reply({ error: "Editor endpoint not found.", kind: "not-found" }, 404);
    }
    if (request.method !== "POST") {
      return reply({ error: "Use POST for editor commands.", kind: "invalid" }, 405);
    }
    const actor = await authenticate(request, verify);
    if (!actor) return reply({ error: "Sign in to edit documents.", kind: "forbidden" }, 401);

    // Image records removed by a committed command; their objects are deleted afterwards.
    const removed = store ? [] as string[] : undefined;
    const committed = async <T>(result: T) => {
      if (removed?.length) await deleteObjects(store, removed);
      return reply({ data: result });
    };
    try {
      const command = await readCommand(request);
      if (command.kind === "list") return reply({ data: await listDocuments(pool, actor.uid, command.cursor) });
      if (command.kind === "shared") return reply({ data: await listSharedDocuments(pool, actor.uid) });
      if (READER_COMMANDS.has(command.kind as string)) return reply({ data: await readerCommand(pool, actor.uid, command) });
      // FEAT-013: the signed-in author's studio, dashboard, writing sessions and home.
      if (command.kind === "studio") return reply({ data: await readStudio(pool, actor.uid) });
      if (command.kind === "dashboard") return reply({ data: await readDashboard(pool, actor.uid) });
      if (command.kind === "sessions") return reply({ data: await listWritingSessions(pool, actor.uid) });
      if (command.kind === "home") return reply({ data: await readAuthorHome(pool, actor.uid) });
      if (command.kind === "invite") {
        const id = command.documentId as string;
        return reply({ data: await inviteCollaborator(pool, actor.uid, id, command.username, command.role) });
      }
      if (command.kind === "revoke") {
        return reply({ data: await revokeCollaborator(pool, actor.uid, command.documentId as string, command.collaboratorUid) });
      }
      if (command.kind === "collaborators") {
        return reply({ data: await listCollaborators(pool, actor.uid, command.documentId as string) });
      }
      if (command.kind === "publication" || command.kind === "schedulePublish" || command.kind === "cancelSchedule") {
        const id = validate(DocumentSchema.shape.id, command.documentId, "Invalid document ID.");
        if (command.kind === "schedulePublish") {
          return reply({ data: await scheduleDocumentPublish(pool, actor.uid, id, command.publishAt as string) });
        }
        if (command.kind === "cancelSchedule") return reply({ data: await cancelDocumentPublish(pool, actor.uid, id) });
        const mood = command.mood as string | null | undefined;
        return reply({ data: await transitionDocument(pool, actor.uid, id, command.nextState as ContentState, undefined, mood) });
      }
      if (command.kind === "rename" || command.kind === "reorder" || command.kind === "deletePage" ||
          command.kind === "deleteDocument" || command.kind === "typography") {
        const id = validate(DocumentSchema.shape.id, command.documentId, "Invalid document ID.");
        if (command.kind === "reorder") return reply({ data: await reorderPages(pool, actor.uid, id, command.pageIds) });
        if (command.kind === "deletePage") return committed(await deletePage(pool, actor.uid, id, command, removed));
        if (command.kind === "deleteDocument") {
          return committed(await deleteDocument(pool, actor.uid, id, command.expectedUpdatedAt, removed));
        }
        if (command.kind === "typography") return reply({ data: await updateTypography(pool, actor.uid, id, command.typographyPreset) });
        return reply({ data: await renameDocument(pool, actor.uid, id, command.title) });
      }
      if (command.kind === "trayList" || command.kind === "trayRemove") {
        const id = validate(DocumentSchema.shape.id, command.documentId, "Invalid document ID.").toLowerCase();
        const storagePath = command.kind === "trayRemove" ? validate(TrayPathSchema, command.storagePath, "Invalid photo.") : "";
        if (!store || !removed) throw new DbError("Image storage is unavailable.", "network");
        if (command.kind === "trayList") return reply({ data: await listTray(pool, actor.uid, id) });
        return committed(await removeTrayPhoto(pool, actor.uid, id, storagePath, removed));
      }
      if (!["profile", "create", "open", "save", "append"].some((kind) => kind === command.kind)) {
        throw new DbError("Unknown editor command.", "invalid");
      }
      const profile = await ensureProfile(pool, actor);
      if (command.kind === "profile") return reply({ data: profile });
      if (command.kind === "create") return reply({ data: await createDocument(pool, actor.uid, command) });
      if (command.kind === "save") return committed(await savePage(pool, actor.uid, command, removed));

      const id = validate(DocumentSchema.shape.id, command.documentId, "Invalid document ID.");
      if (command.kind === "append") return reply({ data: await appendPage(pool, actor.uid, id) });
      return reply({ data: await loadDocument(pool, id, actor.uid) });
    } catch (error) {
      return failure(error);
    }
  };
}
