import { NextRequest, NextResponse } from "next/server";
import { discoveryCard } from "@manifest/db/explore";
import { CanvasFormatSchema, DocumentSchema } from "@manifest/types";
import { firebaseDb } from "@/lib/server/firebase";
import { listExplore, searchExplore, type ExploreOptions } from "../../../../../../functions/src/discovery";
import { isMood } from "../../../../../../packages/core/src";

export const runtime = "nodejs";

const VALID_FORMATS = new Set(["portrait", "landscape", "square"]);
const VALID_TIMES   = new Set(["today", "week", "all"]);
const MAX_Q_LENGTH  = 200;
const PAGE_LIMIT    = 24;


export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;

  // ── Input validation ────────────────────────────────────────────────────────
  const rawQ  = searchParams.get("q")?.trim() ?? "";
  const q     = rawQ.slice(0, MAX_Q_LENGTH);

  const rawFormat = searchParams.get("format") ?? "all";
  const format    = rawFormat === "all" || VALID_FORMATS.has(rawFormat) ? rawFormat : "all";

  const rawMood = searchParams.get("mood") ?? "";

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
