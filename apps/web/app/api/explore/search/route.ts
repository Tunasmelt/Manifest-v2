import { NextRequest, NextResponse } from "next/server";
import { discoveryCard, hasFirebaseDiscovery } from "@manifest/db/explore";
import { CanvasFormatSchema, DocumentSchema } from "@manifest/types";
import { firebaseDb } from "@/lib/server/firebase";
import { listExplore, searchExplore, type ExploreOptions } from "../../../../../../functions/src/discovery";
import { isMood } from "../../../../../../packages/core/src";
import { createServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const VALID_FORMATS = new Set(["portrait", "landscape", "square"]);
const VALID_MOODS   = new Set(["melancholy", "hopeful", "funny", "sharp", "quiet", "strange", "tender"]);
const VALID_TIMES   = new Set(["today", "week", "all"]);
const MAX_Q_LENGTH  = 200;
const PAGE_LIMIT    = 24;

type MoodTag = "melancholy" | "hopeful" | "funny" | "sharp" | "quiet" | "strange" | "tender";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;

  // ── Input validation ────────────────────────────────────────────────────────
  const rawQ  = searchParams.get("q")?.trim() ?? "";
  const q     = rawQ.slice(0, MAX_Q_LENGTH);

  const rawFormat = searchParams.get("format") ?? "all";
  const format    = rawFormat === "all" || VALID_FORMATS.has(rawFormat) ? rawFormat : "all";

  const rawMood = searchParams.get("mood") ?? "";
  const mood    = VALID_MOODS.has(rawMood) ? (rawMood as MoodTag) : null;

  const rawTime = searchParams.get("time") ?? "all";
  const time    = VALID_TIMES.has(rawTime) ? rawTime : "all";

  // R6: compound cursor encodes { ts, id } to break ties when two docs share the same updated_at
  const rawCursor = searchParams.get("cursor");
  let cursorTs: string | null = null;
  let cursorId: string | null = null;
  if (rawCursor) {
    try {
      const decoded = JSON.parse(Buffer.from(rawCursor, "base64url").toString("utf8")) as unknown;
      if (decoded && typeof decoded === "object" && "ts" in decoded && "id" in decoded) {
        const { ts, id } = decoded as { ts: string; id: string };
        const parsed = Date.parse(ts);
        if (!isNaN(parsed)) {
          cursorTs = new Date(parsed).toISOString();
          cursorId = typeof id === "string" ? id : null;
        }
      }
    } catch {
      // Malformed cursor — ignore and return first page
    }
  }

  // ── Time filter thresholds ──────────────────────────────────────────────────
  let timeThreshold: string | null = null;
  if (time === "today") {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    timeThreshold = d.toISOString();
  } else if (time === "week") {
    timeThreshold = new Date(Date.now() - 7 * 86_400_000).toISOString();
  }

  if (hasFirebaseDiscovery()) {
    const readTime = searchParams.get("readTime");
    const maxResults = Number(searchParams.get("limit") ?? PAGE_LIMIT);
    const validFormat = CanvasFormatSchema.safeParse(format);
    const validCursor = cursorTs && cursorId && DocumentSchema.shape.id.safeParse(cursorId).success;
    const options: ExploreOptions = {
      pageSize: Number.isInteger(maxResults) ? Math.max(1, Math.min(maxResults, PAGE_LIMIT)) : PAGE_LIMIT,
      ...(validCursor && { cursor: { publishedAt: cursorTs!, id: cursorId! } }),
      ...(isMood(rawMood) && { mood: rawMood }),
      ...(validFormat.success && { format: validFormat.data }),
      ...(timeThreshold && { publishedAfter: timeThreshold }),
      ...((readTime === "short" || readTime === "medium" || readTime === "long") && { readTime }),
    };
    const db = firebaseDb();
    const { items, nextCursor } = q ? await searchExplore(db, q, options) : await listExplore(db, options);
    return NextResponse.json({
      items: items.map(discoveryCard),
      nextCursor: nextCursor && Buffer.from(JSON.stringify({ ts: nextCursor.publishedAt, id: nextCursor.id })).toString("base64url"),
    });
  }

  // ── Query ───────────────────────────────────────────────────────────────────
  const supabase = await createServerClient();

  let query = supabase
    .from("documents")
    .select(
      `id, title, format, word_count, page_count, cover_image_url, mood,
       created_at, updated_at,
       profiles!documents_owner_id_fkey(username, display_name, avatar_url)`
    )
    .eq("content_state", "public")
    .order("updated_at", { ascending: false })
    .limit(PAGE_LIMIT + 1);

  // Title search — use FTS for multi-word, ilike for short single terms.
  // ilike path: escape LIKE special characters (% _ \) so they're treated literally.
  // FTS path: wrap in try/catch at query time; websearch_to_tsquery is lenient but
  //   can error on some operator combinations, so fall through to ilike on failure.
  if (q) {
    if (q.includes(" ") || q.length > 3) {
      // Full-text search: robust multi-word matching
      const safeQ = q.replace(/[\\%_]/g, "\\$&"); // escape for ilike fallback
      try {
        query = query.textSearch("title", q, { type: "websearch", config: "english" });
      } catch {
        query = query.ilike("title", `%${safeQ}%`);
      }
    } else {
      // Prefix-style for very short inputs feels snappier than FTS.
      // Escape LIKE wildcards so "50%" doesn't match everything.
      const escaped = q.replace(/[\\%_]/g, "\\$&");
      query = query.ilike("title", `%${escaped}%`);
    }
  }

  if (format !== "all") {
    query = query.eq("format", format as "portrait" | "landscape" | "square");
  }

  if (mood) {
    query = query.eq("mood", mood);
  }

  if (timeThreshold) {
    query = query.gte("updated_at", timeThreshold);
  }

  // R6: compound keyset pagination — avoids skipping docs with identical updated_at
  if (cursorTs && cursorId) {
    query = query.or(`updated_at.lt.${cursorTs},and(updated_at.eq.${cursorTs},id.lt.${cursorId})`);
  } else if (cursorTs) {
    query = query.lt("updated_at", cursorTs);
  }

  const { data, error } = await query;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows    = data ?? [];
  const hasMore = rows.length > PAGE_LIMIT;
  const items   = hasMore ? rows.slice(0, PAGE_LIMIT) : rows;

  // Build compound cursor from last item
  const lastItem   = items[items.length - 1];
  const nextCursor = hasMore && lastItem
    ? Buffer.from(JSON.stringify({ ts: lastItem.updated_at, id: lastItem.id })).toString("base64url")
    : null;

  // R7: cache public (no-auth) search results briefly to reduce Supabase load
  const isPersonalised = false; // this endpoint is always public docs only
  const cacheHeaders = isPersonalised
    ? {}
    : { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" };

  return NextResponse.json({ items, nextCursor }, { headers: cacheHeaders });
}
