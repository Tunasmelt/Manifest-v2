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

interface EditorRow {
  id: string;
  owner_id: string;
  title: string;
  format: CanvasFormat;
  typography_preset: TypographyPreset;
  word_count: number;
  page_count: number;
  read_time_minutes: number;
  created_at: Date;
  updated_at: Date;
  page_id: string;
  content: CanvasContent;
  page_created_at: Date;
  page_updated_at: Date;
}

type Schema<T> = { safeParse(value: unknown): { success: true; data: T } | { success: false } };
type VerifyFirebaseToken = (token: string) => Promise<Actor>;

const STATUS: Record<DbErrorKind, number> = {
  "not-found": 404, forbidden: 403, conflict: 409, network: 503, invalid: 400, unknown: 500,
};
const MAX_COMMAND_BYTES = 1024 * 1024;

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

function documentAndPage(row: EditorRow): { document: Document; page: Page } {
  return {
    document: {
      id: row.id, ownerId: row.owner_id, title: row.title, format: row.format, typographyPreset: row.typography_preset,
      contentState: "private", wordCount: row.word_count, pageCount: row.page_count, readTimeMinutes: row.read_time_minutes,
      createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString(),
    },
    page: {
      id: row.page_id, documentId: row.id, position: 0, content: row.content,
      createdAt: row.page_created_at.toISOString(), updatedAt: row.page_updated_at.toISOString(),
    },
  };
}

async function loadDocument(db: Pool | PoolClient, documentId: string, uid: string, lock = false) {
  const { rows } = await db.query<EditorRow>(
    `select d.id, d.owner_id, d.title, d.format, d.typography_preset, d.word_count, d.page_count,
       d.read_time_minutes, d.created_at, d.updated_at, p.id as page_id, p.content,
       p.created_at as page_created_at, p.updated_at as page_updated_at
     from manifest_editor.documents d join manifest_editor.pages p on p.document_id = d.id
     where d.id = $1${lock ? " for update of d, p" : ""}`, [documentId],
  );
  const row = rows[0];
  if (!row) throw new DbError("Document not found.", "not-found");
  if (row.owner_id !== uid) throw new DbError("You cannot edit this document.", "forbidden");
  return documentAndPage(row);
}

async function createDocument(pool: Pool, uid: string, command: Record<string, unknown>) {
  const format = validate(CanvasFormatSchema, command.format, "Invalid document format.");
  const typographyPreset = validate(TypographyPresetSchema, command.typographyPreset, "Invalid typography preset.");
  const title = command.title === undefined
    ? "Untitled"
    : validate(DocumentSchema.shape.title.max(200), command.title, "Invalid document title.").trim() || "Untitled";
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
    return loadDocument(client, id, uid);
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
    const { document, page } = await loadDocument(client, documentId, uid, true);
    if (page.id !== pageId) throw new DbError("Page not found.", "not-found");
    if (expected !== page.updatedAt) throw new DbError("This page changed since it was loaded.", "conflict");

    const oldWords = countWords(page.content.blocks);
    const words = countWords(content.blocks);
    const updatedAt = new Date(Math.max(now.getTime(), Date.parse(page.updatedAt) + 1, Date.parse(document.updatedAt) + 1));
    await client.query(
      "update manifest_editor.pages set content = $1, updated_at = $2 where id = $3",
      [JSON.stringify(content), updatedAt, pageId],
    );
    await client.query(
      `update manifest_editor.documents set word_count = $1, page_count = 1, read_time_minutes = $2, updated_at = $3
       where id = $4`, [words, estimateReadMinutes(words, document.typographyPreset), updatedAt, documentId],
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
      if (!["profile", "create", "open", "save"].some((kind) => kind === command.kind)) {
        throw new DbError("Unknown editor command.", "invalid");
      }
      const profile = await ensureProfile(pool, actor);
      if (command.kind === "profile") return reply({ data: profile });
      if (command.kind === "create") return reply({ data: await createDocument(pool, actor.uid, command) });
      if (command.kind === "save") return reply({ data: await savePage(pool, actor.uid, command) });

      const id = validate(DocumentSchema.shape.id, command.documentId, "Invalid document ID.");
      const { document, page } = await loadDocument(pool, id, actor.uid);
      return reply({ data: { document, pages: [page] } });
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
