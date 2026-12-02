"use client";

import {
  useState, useEffect, useRef, useCallback, useTransition,
} from "react";
import { createBrowserClient } from "@/lib/supabase/client";
import { DocumentCard }    from "./DocumentCard";
import { EditorLetterCard, type FeaturedCollection } from "./EditorLetterCard";
import { CollectionsRow,  type CollectionSummary   } from "./CollectionsRow";
import { MOODS } from "@manifest/core";
import type { Database } from "@manifest/db/types";

// ── Types ─────────────────────────────────────────────────────────────────────

type DocRow = Pick<
  Database["public"]["Tables"]["documents"]["Row"],
  "id" | "title" | "format" | "word_count" | "page_count" | "cover_image_url" |
  "created_at"
> & { mood: string | null; updated_at: string; read_time_minutes?: number | null };

type Author = {
  username:     string;
  display_name: string;
  avatar_url:   string | null;
};

type Item = DocRow & { profiles: Author | null };

type Format  = "all" | "portrait" | "landscape" | "square";
type ReadTime = "all" | "short" | "medium" | "long";
type Time    = "all" | "week" | "today";
type Feed    = "discover" | "following";

// ── Constants ─────────────────────────────────────────────────────────────────

const FORMAT_TABS: { id: Format; label: string }[] = [
  { id: "all",       label: "All"       },
  { id: "portrait",  label: "Portrait"  },
  { id: "landscape", label: "Landscape" },
  { id: "square",    label: "Square"    },
];

const MOOD_TABS: { id: string; emoji: string }[] = [
  { id: "melancholy", emoji: "🌧" },
  { id: "hopeful",    emoji: "🌱" },
  { id: "funny",      emoji: "😄" },
  { id: "sharp",      emoji: "⚡" },
  { id: "quiet",      emoji: "🌿" },
  { id: "strange",    emoji: "🌀" },
  { id: "tender",     emoji: "🕯" },
];

const TIME_TABS: { id: Time; label: string }[] = [
  { id: "all",   label: "All time"   },
  { id: "week",  label: "This week"  },
  { id: "today", label: "Today"      },
];

const DEBOUNCE_MS  = 300;
const PAGE_LIMIT   = 24;
// B4: cap the following query to avoid unbounded IN() lists
const MAX_FOLLOWING = 50;

// ── Fetch helpers ─────────────────────────────────────────────────────────────

async function fetchDiscover(
  q:      string,
  format: Format,
  mood:   string | null,
  time:   Time,
  readTime: ReadTime,
  cursor: string | null, // opaque base64url compound cursor from the API
  signal?: AbortSignal,
): Promise<{ items: Item[]; nextCursor: string | null }> {
  const params = new URLSearchParams();
  if (q)              params.set("q",      q);
  if (format !== "all") params.set("format", format);
  if (mood)           params.set("mood",   mood);
  if (time !== "all") params.set("time",   time);
  if (readTime !== "all") params.set("readTime", readTime);
  if (cursor)         params.set("cursor", cursor); // pass compound cursor opaquely

  const res = await fetch(`/api/explore/search?${params.toString()}`, {
    signal: signal ?? null,
  });
  if (!res.ok) return { items: [], nextCursor: null };
  return res.json() as Promise<{ items: Item[]; nextCursor: string | null }>;
}

// B4: cap at MAX_FOLLOWING most-recently-followed users
async function fetchFollowing(userId: string, firebase: boolean): Promise<Item[]> {
  if (firebase) {
    const response = await fetch("/api/explore/feed", { cache: "no-store" });
    if (!response.ok) throw new Error("Unable to load following feed.");
    return ((await response.json()) as { items: Item[] }).items;
  }
  const supabase = createBrowserClient();

  const { data: followData } = await supabase
    .from("follows")
    .select("following_id")
    .eq("follower_id", userId)
    .order("created_at", { ascending: false })
    .limit(MAX_FOLLOWING);

  const ids = (followData ?? []).map((f) => f.following_id);
  if (ids.length === 0) return [];

  const { data } = await supabase
    .from("documents")
    .select(
      `id, title, format, word_count, page_count, cover_image_url, mood,
       created_at, updated_at,
       profiles!documents_owner_id_fkey(username, display_name, avatar_url)`
    )
    .eq("content_state", "public")
    .in("owner_id", ids)
    .order("updated_at", { ascending: false })
    .limit(PAGE_LIMIT);

  return (data ?? []) as Item[];
}

// ── Component ─────────────────────────────────────────────────────────────────

export function ExploreClient({
  initialItems,
  initialNextCursor,
  featuredCollection,
  collections,
  firebase = false,
  initialUserId = null,
}: {
  initialItems:       Item[];
  initialNextCursor:  string | null;
  featuredCollection: FeaturedCollection | null;
  collections:        CollectionSummary[];
  firebase?: boolean;
  initialUserId?: string | null;
}) {
  // ── Filter state ──────────────────────────────────────────────────────────
  const [feed,   setFeed]   = useState<Feed>("discover");
  const [query,  setQuery]  = useState("");
  const [format, setFormat] = useState<Format>("all");
  const [mood,   setMood]   = useState<string | null>(null);
  const [time,   setTime]   = useState<Time>("all");
  const [readTime, setReadTime] = useState<ReadTime>("all");

  // ── Discover state ────────────────────────────────────────────────────────
  const [items,         setItems]       = useState<Item[]>(initialItems);
  const [nextCursor,    setNextCursor]  = useState<string | null>(initialNextCursor);
  const [isEmpty,       setIsEmpty]     = useState(initialItems.length === 0);
  const [isSearching,   startSearch]    = useTransition();
  const [isLoadingMore, setLoadingMore] = useState(false);

  // ── Auth — for "Following" tab visibility ─────────────────────────────────
  const [userId,         setUserId]         = useState<string | null>(initialUserId);

  // B1+B2: separate loading/loaded/error states; loaded only set after fetch resolves
  const [followingItems,   setFollowingItems]   = useState<Item[]>([]);
  const [followingLoading, setFollowingLoading] = useState(false);
  const [followingLoaded,  setFollowingLoaded]  = useState(false);
  const [followingError,   setFollowingError]   = useState(false);
  const [hasFollows,       setHasFollows]       = useState(true); // optimistic

  useEffect(() => {
    if (firebase) { setUserId(initialUserId); return; }
    const supabase = createBrowserClient();
    void supabase.auth.getUser().then(({ data }) => {
      setUserId(data.user?.id ?? null);
    });
  }, [firebase, initialUserId]);

  // ── Refs ──────────────────────────────────────────────────────────────────
  const debounceRef   = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef      = useRef<AbortController | null>(null);
  const sentinelRef   = useRef<HTMLDivElement | null>(null);
  // B3: skip the initial effect fire — SSR already provided initialItems
  const isFirstMount  = useRef(true);

  // ── Discover: re-fetch on filter change ───────────────────────────────────
  useEffect(() => {
    if (feed !== "discover") return;

    // B3: skip re-fetch on first mount (SSR data is already in state)
    if (isFirstMount.current) {
      isFirstMount.current = false;
      return;
    }

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setNextCursor(null);

    debounceRef.current = setTimeout(() => {

      startSearch(async () => {
        try {
          const result = await fetchDiscover(query, format, mood, time, readTime, null, ctrl.signal);
          if (!ctrl.signal.aborted) {
            setItems(result.items);
            setNextCursor(result.nextCursor);
            setIsEmpty(result.items.length === 0);
          }
        } catch (err) {
          if (err instanceof Error && err.name !== "AbortError") {
            console.error("[ExploreClient]", err);
          }
        }
      });
    }, query ? DEBOUNCE_MS : 0);

    return () => {
      ctrl.abort();
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, format, mood, time, readTime, feed]);

  // ── Following: load once when tab selected ────────────────────────────────
  // B1: setFollowingLoaded(true) only after fetch resolves/rejects
  // B2: catch errors and expose followingError state
  useEffect(() => {
    if (feed !== "following" || followingLoaded || followingLoading || !userId) return;
    setFollowingLoading(true);

    fetchFollowing(userId, firebase)
      .then((rows) => {
        setFollowingItems(rows);
        setHasFollows(rows.length > 0);
      })
      .catch(() => {
        setFollowingError(true);
      })
      .finally(() => {
        setFollowingLoading(false);
        setFollowingLoaded(true);
      });
  }, [feed, followingLoaded, followingLoading, userId, firebase]);

  // ── Load more (discover only) ─────────────────────────────────────────────
  const loadMore = useCallback(async () => {
    if (!nextCursor || isLoadingMore || feed !== "discover") return;
    const filter = abortRef.current;
    setLoadingMore(true);
    try {
      const result = await fetchDiscover(query, format, mood, time, readTime, nextCursor, filter?.signal);
      if (filter?.signal.aborted || filter !== abortRef.current) return;
      setItems((prev) => [...prev, ...result.items]);
      setNextCursor(result.nextCursor);
    } catch (err) {
      // R5: network error — don't leave spinner stuck
      if (!(err instanceof Error && err.name === "AbortError")) {
        console.error("[ExploreClient] loadMore:", err);
      }
    } finally {
      setLoadingMore(false);
    }
  }, [nextCursor, isLoadingMore, query, format, mood, time, readTime, feed]);

  // Infinite scroll sentinel
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !nextCursor || feed !== "discover") return;
    const obs = new IntersectionObserver(
      (entries) => { if (entries[0]?.isIntersecting) void loadMore(); },
      { rootMargin: "200px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [nextCursor, loadMore, feed]);

  // ── Derived display values ────────────────────────────────────────────────
  const activeItems = feed === "following" ? followingItems : items;

  // B5: removed tautology — clean derivation
  const showSpinner =
    feed === "following"
      ? followingLoading
      : isSearching;

  const showEmpty =
    feed === "following"
      ? followingLoaded && activeItems.length === 0 && !followingError
      : isEmpty && !isSearching;

  // B6: context-aware empty message
  function emptyMessage() {
    if (feed === "following") {
      return hasFollows
        ? "No recent pieces from writers you follow."
        : "Follow writers to see their work here.";
    }
    if (mood) return `No public documents tagged "${mood}"`;
    if (query) return `No public documents matching "${query}"`;
    return "No public documents yet.";
  }

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div>
      {/* ── Feed tabs ─────────────────────────────────────────────────── */}
      {userId && (
        <div
          style={{
            display:      "flex",
            gap:          2,
            padding:      4,
            borderRadius: 12,
            background:   "#1C1815",
            border:       "1px solid #332C25",
            width:        "fit-content",
            marginTop:    20,
            marginBottom: 16,
          }}
        >
          {(["discover", "following"] as Feed[]).map((f) => (
            <button
              key={f}
              onClick={() => setFeed(f)}
              style={{
                padding:      "6px 16px",
                borderRadius: 8,
                fontFamily:   "var(--font-mono)",
                fontSize:     11,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                border:       "none",
                cursor:       "pointer",
                background:   feed === f ? "#D4A24C" : "transparent",
                color:        feed === f ? "#14110F"  : "#5C5648",
                fontWeight:   feed === f ? 700         : 400,
                transition:   "background 0.15s, color 0.15s",
              }}
            >
              {f === "discover" ? "Discover" : "Following"}
            </button>
          ))}
        </div>
      )}

      {/* ── Discover filters (hidden on Following tab) ────────────────── */}
      {feed === "discover" && (
        <>
          {/* Search + format row */}
          <div className="flex flex-col sm:flex-row gap-3 mt-6 mb-4">
            <div className="relative flex-1">
              <SearchIcon />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by title…"
                style={{
                  width:        "100%",
                  background:   "#1C1815",
                  border:       "1px solid #332C25",
                  borderRadius: 10,
                  padding:      "9px 12px 9px 34px",
                  fontFamily:   "var(--font-sans)",
                  fontSize:     13,
                  color:        "#F2EDE3",
                  outline:      "none",
                }}
                onFocus={(e) => { (e.currentTarget as HTMLElement).style.borderColor = "rgba(212,162,76,0.5)"; }}
                onBlur={(e)  => { (e.currentTarget as HTMLElement).style.borderColor = "#332C25"; }}
              />
            </div>

            {firebase && (
              <label className="flex items-center gap-2 text-paper-muted text-sm">
                Read time
                <select
                  className="rounded border border-[#332C25] bg-[#1C1815] p-2 text-[#F2EDE3]"
                  value={readTime}
                  onChange={(e) => setReadTime(e.target.value as ReadTime)}
                >
                  <option value="all">Any length</option>
                  <option value="short">5 minutes or less</option>
                  <option value="medium">6–15 minutes</option>
                  <option value="long">Over 15 minutes</option>
                </select>
              </label>
            )}

            {/* Format tabs */}
            <div
              style={{
                display:    "flex",
                alignItems: "center",
                gap:        2,
                padding:    4,
                borderRadius: 10,
                background: "#1C1815",
                border:     "1px solid #332C25",
                flexShrink: 0,
              }}
            >
              {FORMAT_TABS.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setFormat(tab.id)}
                  style={{
                    padding:      "5px 12px",
                    borderRadius: 7,
                    fontFamily:   "var(--font-mono)",
                    fontSize:     10.5,
                    letterSpacing: "0.06em",
                    border:       "none",
                    cursor:       "pointer",
                    background:   format === tab.id ? "#D4A24C" : "transparent",
                    color:        format === tab.id ? "#14110F"  : "#5C5648",
                    fontWeight:   format === tab.id ? 700         : 400,
                    transition:   "background 0.15s, color 0.15s",
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Mood pills */}
          <div style={{ display: "flex", gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
            {(firebase ? MOODS.map((id) => ({ id, emoji: "" })) : MOOD_TABS).map((m) => {
              const active = mood === m.id;
              return (
                <button
                  key={m.id}
                  onClick={() => setMood(active ? null : m.id)}
                  style={{
                    display:       "flex",
                    alignItems:    "center",
                    gap:           5,
                    padding:       "5px 12px",
                    borderRadius:  99,
                    border:        `1px solid ${active ? "rgba(212,162,76,0.6)" : "#332C25"}`,
                    background:    active ? "rgba(212,162,76,0.12)" : "#1C1815",
                    color:         active ? "#D4A24C" : "#5C5648",
                    fontFamily:    "var(--font-mono)",
                    fontSize:      10.5,
                    letterSpacing: "0.05em",
                    textTransform: "capitalize",
                    cursor:        "pointer",
                    transition:    "all 0.15s",
                  }}
                >
                  <span>{m.emoji}</span>
                  {m.id}
                </button>
              );
            })}
          </div>

          {/* Time chips */}
          <div style={{ display: "flex", gap: 6, marginBottom: 20 }}>
            {TIME_TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTime(t.id)}
                style={{
                  padding:       "4px 11px",
                  borderRadius:  99,
                  border:        `1px solid ${time === t.id ? "rgba(212,162,76,0.5)" : "#332C25"}`,
                  background:    time === t.id ? "rgba(212,162,76,0.10)" : "transparent",
                  color:         time === t.id ? "#C4BBA9" : "#5C5648",
                  fontFamily:    "var(--font-mono)",
                  fontSize:      10,
                  letterSpacing: "0.06em",
                  cursor:        "pointer",
                  transition:    "all 0.15s",
                }}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Editor's Letter card — hide when any filter is active */}
          {featuredCollection && !query && !mood && format === "all" && time === "all" && (
            <EditorLetterCard collection={featuredCollection} />
          )}

          {/* Collections row — hide when any filter is active */}
          {collections.length > 0 && !query && !mood && format === "all" && time === "all" && (
            <CollectionsRow collections={collections} />
          )}
        </>
      )}

      {/* ── Content area ─────────────────────────────────────────────── */}
      {showSpinner ? (
        <div style={{ display: "flex", justifyContent: "center", padding: "80px 0" }}>
          <Spinner />
        </div>
      ) : followingError ? (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "80px 0", gap: 12 }}>
          <span style={{ fontFamily: "var(--font-serif)", fontStyle: "italic", fontSize: 22, color: "#5C5648" }}>
            Couldn&apos;t load feed
          </span>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#3A342C", letterSpacing: "0.06em" }}>
            Check your connection and try again
          </span>
          <button
            onClick={() => {
              setFollowingError(false);
              setFollowingLoaded(false);
            }}
            style={{
              marginTop:     8,
              padding:       "6px 18px",
              borderRadius:  8,
              border:        "1px solid #332C25",
              background:    "transparent",
              color:         "#C4BBA9",
              fontFamily:    "var(--font-mono)",
              fontSize:      11,
              letterSpacing: "0.06em",
              cursor:        "pointer",
            }}
          >
            Retry
          </button>
        </div>
      ) : showEmpty ? (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "80px 0", gap: 10 }}>
          {feed === "following" && !hasFollows ? (
            <>
              <span style={{ fontFamily: "var(--font-serif)", fontStyle: "italic", fontSize: 22, color: "#5C5648" }}>
                Nobody followed yet
              </span>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#3A342C", letterSpacing: "0.06em" }}>
                Follow writers to see their latest work here
              </span>
              <a
                href="/explore?feed=discover"
                style={{
                  marginTop:      4,
                  fontFamily:     "var(--font-mono)",
                  fontSize:       10.5,
                  letterSpacing:  "0.08em",
                  color:          "#D4A24C",
                  textDecoration: "none",
                  padding:        "6px 16px",
                  borderRadius:   8,
                  border:         "1px solid rgba(212,162,76,0.3)",
                  background:     "rgba(212,162,76,0.07)",
                }}
              >
                Browse writers →
              </a>
            </>
          ) : (
            <>
              <span style={{ fontFamily: "var(--font-serif)", fontStyle: "italic", fontSize: 22, color: "#5C5648" }}>
                Nothing found
              </span>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#3A342C", letterSpacing: "0.06em" }}>
                {emptyMessage()}
              </span>
            </>
          )}
        </div>
      ) : (
        <>
          <div
            className="grid gap-5"
            style={{ gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))" }}
          >
            {activeItems.map((item) => (
              <DocumentCard
                key={item.id}
                document={item}
                author={item.profiles}
              />
            ))}
          </div>

          {/* Sentinel / load more (discover only) */}
          {feed === "discover" && nextCursor && (
            <div ref={sentinelRef} style={{ display: "flex", justifyContent: "center", paddingTop: 40, paddingBottom: 16 }}>
              {isLoadingMore ? (
                <Spinner />
              ) : (
                <button
                  onClick={() => void loadMore()}
                  style={{
                    fontFamily:    "var(--font-mono)",
                    fontSize:      11,
                    letterSpacing: "0.08em",
                    color:         "#5C5648",
                    background:    "transparent",
                    border:        "0.5px solid #332C25",
                    borderRadius:  8,
                    padding:       "7px 20px",
                    cursor:        "pointer",
                    transition:    "color 0.1s, border-color 0.1s",
                  }}
                  onMouseEnter={(e) => {
                    (e.currentTarget as HTMLElement).style.color = "#C4BBA9";
                    (e.currentTarget as HTMLElement).style.borderColor = "rgba(212,162,76,0.35)";
                  }}
                  onMouseLeave={(e) => {
                    (e.currentTarget as HTMLElement).style.color = "#5C5648";
                    (e.currentTarget as HTMLElement).style.borderColor = "#332C25";
                  }}
                >
                  Load more
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ── Icons ─────────────────────────────────────────────────────────────────────

function SearchIcon() {
  return (
    <svg
      width="14" height="14" viewBox="0 0 14 14" fill="none"
      style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", color: "#5C5648", pointerEvents: "none" }}
    >
      <circle cx="6" cy="6" r="4.5" stroke="currentColor" strokeWidth="1.3" />
      <path d="M9.5 9.5L12.5 12.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

function Spinner() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" className="animate-spin">
      <circle cx="10" cy="10" r="7" stroke="#332C25" strokeWidth="2" />
      <path d="M10 3a7 7 0 0 1 7 7" stroke="#D4A24C" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
