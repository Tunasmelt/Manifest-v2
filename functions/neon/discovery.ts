// FEAT-010 explore, search, follows and collections on Postgres (ADR-008, Phase 8 step 11). Imports no Firebase module.
import type { Pool, PoolClient } from "pg";
import { DbError } from "../../packages/db/src/errors";
import { CanvasFormatSchema, DocumentSchema, type Document } from "../../packages/types/src/document";
import { documentFromRow, DOCUMENT_FIELDS, type DocumentRow } from "./sharing";

export type PublicDocument = Omit<Document, "draftToken" | "collaborators"> & {
  publishedAt: string;
  authorSummary: { username: string; displayName: string; avatarUrl?: string };
};
export interface ExploreCursor { publishedAt: string; id: string }
export type ReadTime = "short" | "medium" | "long";
export interface ExploreOptions {
  pageSize?: number;
  cursor?: ExploreCursor | null;
  mood?: string;
  readTime?: ReadTime;
  ownerId?: string;
  format?: Document["format"];
  publishedAfter?: string;
}
export interface ExplorePage { items: PublicDocument[]; nextCursor: ExploreCursor | null }
export interface PublicCollection {
  slug: string;
  title: string;
  tagline?: string;
  entries: { document: PublicDocument; position: number; note?: string }[];
}
export interface FollowResult { following: boolean; followingCount: number; followerCount: number }
export interface ProfileView {
  profile: { id: string; username: string; displayName: string; avatarUrl?: string };
  followerCount: number;
  followingCount: number;
  /** Whether the viewer follows this profile; null signed out. */
  following: boolean | null;
}

type Db = Pool | PoolClient;
type PublicRow = DocumentRow & { author_username: string; author_display_name: string; author_avatar_url: string | null };

const DEFAULT_PAGE_SIZE = 24;
const MAX_PAGE_SIZE = 100;
// Short reads take up to five minutes, medium six through fifteen, long more than fifteen.
const READ_TIME: Record<ReadTime, [number | null, number | null]> = { short: [null, 5], medium: [6, 15], long: [16, null] };
const SLUG = /^[a-z0-9-]+$/;
const CursorSchema = DocumentSchema.pick({ id: true, publishedAt: true }).required();

// Public documents with their author summary from manifest.profiles (the editor profile when none).
const PUBLIC_DOCUMENTS = `select d.id as document_id, ${DOCUMENT_FIELDS},
    coalesce(p.username, ep.username) as author_username,
    coalesce(p.display_name, ep.display_name) as author_display_name,
    to_jsonb(p) ->> 'avatar_url' as author_avatar_url
  from manifest_editor.documents d
  left join manifest.profiles p on p.id = d.owner_id
  left join manifest_editor.profiles ep on ep.id = d.owner_id
  where d.content_state = 'public' and d.published_at is not null`;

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

function publicDocument(row: PublicRow): PublicDocument {
  const document = documentFromRow(row);
  return {
    ...document,
    publishedAt: document.publishedAt!,
    authorSummary: {
      username: row.author_username ?? "",
      displayName: row.author_display_name ?? "",
      ...(typeof row.author_avatar_url === "string" && { avatarUrl: row.author_avatar_url }),
    },
  };
}

function invalid(message: string): never {
  throw new DbError(message, "invalid");
}

function pageSizeOf(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) ? Math.min(MAX_PAGE_SIZE, Math.max(1, value)) : DEFAULT_PAGE_SIZE;
}

function optionalText(value: unknown, max: number, message: string): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.length > max) invalid(message);
  return value;
}

interface Filters {
  pageSize: number;
  cursor: ExploreCursor | null;
  mood: string | null;
  readTime: [number | null, number | null];
  ownerId: string | null;
  format: string | null;
  publishedAfter: string | null;
}

function filtersOf(options: ExploreOptions = {}): Filters {
  let cursor: ExploreCursor | null = null;
  if (options.cursor !== undefined && options.cursor !== null) {
    const parsed = CursorSchema.safeParse(options.cursor);
    if (!parsed.success) invalid("Invalid explore cursor.");
    cursor = { publishedAt: parsed.data.publishedAt, id: parsed.data.id.toLowerCase() };
  }
  let readTime: [number | null, number | null] = [null, null];
  if (options.readTime !== undefined && options.readTime !== null) {
    if (!Object.prototype.hasOwnProperty.call(READ_TIME, options.readTime)) invalid("Choose a short, medium or long read.");
    readTime = READ_TIME[options.readTime];
  }
  const format = optionalText(options.format, 20, "Invalid document format.");
  if (format !== null && !CanvasFormatSchema.safeParse(format).success) invalid("Invalid document format.");
  const publishedAfter = optionalText(options.publishedAfter, 40, "Invalid publish time.");
  if (publishedAfter !== null && !Number.isFinite(Date.parse(publishedAfter))) invalid("Invalid publish time.");
  return {
    pageSize: pageSizeOf(options.pageSize),
    cursor,
    mood: optionalText(options.mood, 64, "Invalid mood."),
    readTime,
    ownerId: optionalText(options.ownerId, 128, "Invalid author."),
    format,
    publishedAfter,
  };
}

async function readPage(db: Db, filters: Filters, extra = "", extraParams: unknown[] = []): Promise<ExplorePage> {
  const params = [
    filters.cursor?.publishedAt ?? null, filters.cursor?.id ?? null, filters.mood, filters.readTime[0], filters.readTime[1],
    filters.ownerId, filters.format, filters.publishedAfter, filters.pageSize + 1, ...extraParams,
  ];
  const { rows } = await db.query<PublicRow>(
    `${PUBLIC_DOCUMENTS}
       and ($1::timestamptz is null or (d.published_at, d.id) < ($1::timestamptz, $2::uuid))
       and ($3::text is null or d.mood = $3)
       and ($4::integer is null or d.read_time_minutes >= $4)
       and ($5::integer is null or d.read_time_minutes <= $5)
       and ($6::text is null or d.owner_id = $6)
       and ($7::text is null or d.format = $7)
       and ($8::timestamptz is null or d.published_at >= $8)
       ${extra}
     order by d.published_at desc, d.id desc
     limit $9`,
    params,
  );
  const items = rows.slice(0, filters.pageSize).map(publicDocument);
  const last = items.at(-1);
  const nextCursor = rows.length > filters.pageSize && last ? { publishedAt: last.publishedAt, id: last.id } : null;
  return { items, nextCursor };
}

/** Public documents, newest published first, with a `{ publishedAt, id }` cursor. */
export function listExplore(pool: Pool, options: ExploreOptions = {}): Promise<ExplorePage> {
  return readPage(pool, filtersOf(options));
}

/** Public documents whose title, author username or display name hold every word of the query. */
export async function searchExplore(pool: Pool, query: unknown, options: ExploreOptions = {}): Promise<ExplorePage> {
  const filters = filtersOf(options);
  if (typeof query !== "string" || query.length > 500) invalid("Invalid search.");
  if (!/[\p{L}\p{N}]/u.test(query)) return { items: [], nextCursor: null };
  return readPage(pool, filters, `and numnode(plainto_tsquery('simple', $10)) > 0
       and to_tsvector('simple', d.title || ' ' || coalesce(p.username, ep.username, '') || ' ' ||
         coalesce(p.display_name, ep.display_name, '')) @@ plainto_tsquery('simple', $10)`, [query]);
}

function signedInUid(uid: unknown): string {
  if (typeof uid !== "string" || !uid || uid.length > 128) throw new DbError("Sign in to follow writers.", "forbidden");
  return uid;
}

/** Follows or unfollows; counts are the actor's following and the target's followers. */
export async function setFollow(pool: Pool, actorUid: unknown, targetUid: unknown, following: unknown): Promise<FollowResult> {
  const actor = signedInUid(actorUid);
  if (typeof targetUid !== "string" || !targetUid || targetUid.length > 128) invalid("Invalid writer.");
  if (typeof following !== "boolean") invalid("Choose whether to follow.");
  if (targetUid === actor) invalid("You cannot follow yourself.");
  return transaction(pool, async (client) => {
    const { rows } = await client.query<{ id: string }>(
      "select id from manifest.profiles where id = any($1::text[])", [[actor, targetUid]],
    );
    if (!rows.some((row) => row.id === targetUid)) throw new DbError("Writer not found.", "not-found");
    if (!rows.some((row) => row.id === actor)) invalid("Choose a username before following writers.");
    if (following) {
      await client.query(
        `insert into manifest_editor.follows (follower_id, followee_id) values ($1, $2) on conflict do nothing`,
        [actor, targetUid],
      );
    } else {
      await client.query("delete from manifest_editor.follows where follower_id = $1 and followee_id = $2", [actor, targetUid]);
    }
    const counts = await client.query<{ following_count: number; follower_count: number }>(
      `select (select count(*)::integer from manifest_editor.follows where follower_id = $1) as following_count,
              (select count(*)::integer from manifest_editor.follows where followee_id = $2) as follower_count`,
      [actor, targetUid],
    );
    return { following, followingCount: counts.rows[0]!.following_count, followerCount: counts.rows[0]!.follower_count };
  });
}

/** The newest public documents by the writers `uid` follows. */
export async function listFollowingFeed(pool: Pool, uid: unknown, pageSize?: unknown): Promise<PublicDocument[]> {
  const follower = signedInUid(uid);
  const size = pageSizeOf(pageSize);
  const { rows } = await pool.query<PublicRow>(
    `${PUBLIC_DOCUMENTS}
       and d.owner_id in (select followee_id from manifest_editor.follows where follower_id = $1)
     order by d.published_at desc, d.id desc
     limit $2`,
    [follower, size],
  );
  return rows.map(publicDocument);
}

/** A collection's public documents in position order, with their notes. */
export async function getCollection(pool: Pool, slug: unknown): Promise<PublicCollection> {
  if (typeof slug !== "string" || slug.length > 200 || !SLUG.test(slug)) throw new DbError("Collection not found.", "not-found");
  const collection = await pool.query<{ slug: string; title: string; tagline: string | null }>(
    "select slug, title, tagline from manifest_editor.collections where slug = $1", [slug],
  );
  const found = collection.rows[0];
  if (!found) throw new DbError("Collection not found.", "not-found");
  const { rows } = await pool.query<PublicRow & { position: number; note: string | null }>(
    `${PUBLIC_DOCUMENTS.replace("from manifest_editor.documents d",
      "from manifest_editor.collection_entries e join manifest_editor.documents d on d.id = e.document_id")
    .replace("select d.id as document_id,", "select e.position, e.note, d.id as document_id,")}
       and e.collection_slug = $1
     order by e.position, d.id`,
    [slug],
  );
  return {
    slug: found.slug,
    title: found.title,
    ...(found.tagline !== null && { tagline: found.tagline }),
    entries: rows.map((row) => ({
      document: publicDocument(row), position: row.position, ...(row.note !== null && { note: row.note }),
    })),
  };
}

/** The newest collections, for the explore page. */
export async function listCollections(pool: Pool): Promise<{ slug: string; title: string; tagline?: string }[]> {
  const { rows } = await pool.query<{ slug: string; title: string; tagline: string | null }>(
    "select slug, title, tagline from manifest_editor.collections order by created_at desc, slug limit 10",
  );
  return rows.map((row) => ({ slug: row.slug, title: row.title, ...(row.tagline !== null && { tagline: row.tagline }) }));
}

/** A profile with follower and following counts; `following` is null without a viewer. */
export async function readProfile(pool: Pool, username: unknown, viewerUid?: string | null): Promise<ProfileView> {
  if (typeof username !== "string" || !username || username.length > 64) throw new DbError("Profile not found.", "not-found");
  const viewer = typeof viewerUid === "string" && viewerUid ? viewerUid : null;
  const { rows } = await pool.query<{
    id: string; username: string; display_name: string; avatar_url: string | null;
    follower_count: number; following_count: number; following: boolean | null;
  }>(
    `select p.id, p.username, p.display_name, to_jsonb(p) ->> 'avatar_url' as avatar_url,
       (select count(*)::integer from manifest_editor.follows where followee_id = p.id) as follower_count,
       (select count(*)::integer from manifest_editor.follows where follower_id = p.id) as following_count,
       case when $2::text is null then null
         else exists (select 1 from manifest_editor.follows where follower_id = $2 and followee_id = p.id) end as following
     from manifest.profiles p where p.username = lower($1)`,
    [username.trim(), viewer],
  );
  const row = rows[0];
  if (!row) throw new DbError("Profile not found.", "not-found");
  return {
    profile: {
      id: row.id, username: row.username, displayName: row.display_name,
      ...(typeof row.avatar_url === "string" && { avatarUrl: row.avatar_url }),
    },
    followerCount: row.follower_count,
    followingCount: row.following_count,
    following: row.following,
  };
}

/** Commands that need a session; the others answer signed out too. */
export const SIGNED_IN_DISCOVERY = new Set(["follow", "followingFeed"]);

/** One POST /editor/discover command; `uid` is null signed out. */
export function discoveryCommand(pool: Pool, uid: string | null, command: Record<string, unknown>): Promise<unknown> {
  const { kind, ...rest } = command;
  switch (kind) {
    case "explore": return listExplore(pool, rest as ExploreOptions);
    case "search": {
      const { query, ...options } = rest;
      return searchExplore(pool, query, options as ExploreOptions);
    }
    case "collection": return getCollection(pool, command.slug);
    case "collections": return listCollections(pool);
    case "profile": return readProfile(pool, command.username, uid);
    case "follow": return setFollow(pool, uid, command.targetUid, command.following);
    case "followingFeed": return listFollowingFeed(pool, uid, command.pageSize);
    default: return Promise.reject(new DbError("Unknown discovery command.", "invalid"));
  }
}
