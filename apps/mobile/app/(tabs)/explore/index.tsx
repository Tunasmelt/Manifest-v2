import { httpsCallable } from "firebase/functions";
import { discoveryCard } from "@manifest/db/explore";
import { MOODS } from "../../../../../packages/core/src";
import type { ExploreCursor, ExploreOptions, ExplorePage } from "../../../../../functions/src/discovery";
import { mobileFirebase } from "@/lib/firebase";
import { useState, useEffect, useCallback, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  FlatList,
  Pressable,
  ActivityIndicator,
  ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import { DocCard, type DocCardItem } from "@/components/DocCard";

// ── Types ─────────────────────────────────────────────────────────────────────

type Format  = "all" | "portrait" | "landscape" | "square";
type LegacyMood = "melancholy" | "hopeful" | "funny" | "sharp" | "quiet" | "strange" | "tender";
type ReadTime = NonNullable<ExploreOptions["readTime"]>;
type Time    = "all" | "week" | "today";
type Feed    = "discover" | "following";

// ── Constants ─────────────────────────────────────────────────────────────────

const FORMAT_TABS: { id: Format; label: string }[] = [
  { id: "all",       label: "All"       },
  { id: "portrait",  label: "Portrait"  },
  { id: "landscape", label: "Landscape" },
  { id: "square",    label: "Square"    },
];

const MOOD_TABS: { id: LegacyMood; emoji: string }[] = [
  { id: "melancholy", emoji: "🌧" },
  { id: "hopeful",    emoji: "🌱" },
  { id: "funny",      emoji: "😄" },
  { id: "sharp",      emoji: "⚡" },
  { id: "quiet",      emoji: "🌿" },
  { id: "strange",    emoji: "🌀" },
  { id: "tender",     emoji: "🕯" },
];

const TIME_TABS: { id: Time; label: string }[] = [
  { id: "all",   label: "All time"  },
  { id: "week",  label: "This week" },
  { id: "today", label: "Today"     },
];

const READ_TIMES: { label: string; id: ReadTime }[] = [
  { id: "short", label: "≤5 min" },
  { id: "medium", label: "6–15 min" },
  { id: "long", label: "Over 15 min" },
];
const useFirebase = Boolean(process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID && process.env.EXPO_PUBLIC_FIREBASE_API_KEY);

function discovery(kind: "explore" | "search" | "following", options: ExploreOptions, query?: string) {
  const invoke = httpsCallable<{ kind: typeof kind; options: ExploreOptions; query?: string }, ExplorePage>(
    mobileFirebase().functions, "discoverDocuments",
  );
  return invoke({ kind, options, ...(query && { query }) });
}

const PAGE_SIZE = 20;
const DEBOUNCE  = 350;

// ── Helpers ───────────────────────────────────────────────────────────────────

function timeThreshold(time: Time): string | null {
  if (time === "today") {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.toISOString();
  }
  if (time === "week") {
    return new Date(Date.now() - 7 * 86_400_000).toISOString();
  }
  return null;
}

async function queryDiscover(
  q:          string,
  format:     Format,
  mood:       string | null,
  time:       Time,
  readTime:   ReadTime | null,
  rangeStart: number,
  cursor:     ExploreCursor | null,
): Promise<{ rows: DocCardItem[]; error: boolean; nextCursor: ExploreCursor | null }> {
  const threshold = timeThreshold(time);
  if (useFirebase) {
    const term = q.trim().slice(0, 200);
    try {
      const { data } = await discovery(term ? "search" : "explore", {
        pageSize: PAGE_SIZE,
        cursor,
        ...(format !== "all" && { format }),
        ...(mood && { mood }),
        ...(readTime && { readTime }),
        ...(threshold && { publishedAfter: threshold }),
      }, term);
      return { rows: data.items.map(discoveryCard), error: false, nextCursor: data.nextCursor };
    } catch {
      return { rows: [], error: true, nextCursor: null };
    }
  }
  let query = supabase
    .from("documents")
    .select(
      `id, title, format, word_count, page_count, cover_image_url,
       profiles!documents_owner_id_fkey(username, display_name, avatar_url)`
    )
    .eq("content_state", "public")
    .order("updated_at", { ascending: false })
    .range(rangeStart, rangeStart + PAGE_SIZE - 1);

  if (q.trim()) query = query.ilike("title", `%${q.trim().slice(0, 200)}%`);
  if (format !== "all") query = query.eq("format", format);
  if (mood)             query = query.eq("mood", mood as LegacyMood);

  if (threshold) query = query.gte("updated_at", threshold);

  const { data, error } = await query;
  return { rows: (data ?? []) as DocCardItem[], error: !!error, nextCursor: null };
}

async function queryFollowing(userId: string): Promise<DocCardItem[]> {
  if (useFirebase) {
    const { data } = await discovery("following", { pageSize: PAGE_SIZE });
    return data.items.map(discoveryCard);
  }
  const { data: followData } = await supabase
    .from("follows")
    .select("following_id")
    .eq("follower_id", userId);

  const ids = (followData ?? []).map((f) => f.following_id);
  if (ids.length === 0) return [];

  const { data } = await supabase
    .from("documents")
    .select(
      `id, title, format, word_count, page_count, cover_image_url,
       profiles!documents_owner_id_fkey(username, display_name, avatar_url)`
    )
    .eq("content_state", "public")
    .in("owner_id", ids)
    .order("updated_at", { ascending: false })
    .limit(PAGE_SIZE);

  return (data ?? []) as DocCardItem[];
}

// ── Screen ────────────────────────────────────────────────────────────────────

export default function ExploreScreen() {
  const { user } = useAuth();

  // Filter state
  const [feed,   setFeed]   = useState<Feed>("discover");
  const [query,  setQuery]  = useState("");
  const [format, setFormat] = useState<Format>("all");
  const [mood,   setMood]   = useState<string | null>(null);
  const [time,   setTime]   = useState<Time>("all");
  const [readTime, setReadTime] = useState<ReadTime | null>(null);

  // Discover state
  const [items,       setItems]       = useState<DocCardItem[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore,     setHasMore]     = useState(true);
  const [page,        setPage]        = useState(0);
  const [cursor, setCursor] = useState<ExploreCursor | null>(null);
  const [fetchError,  setFetchError]  = useState(false);
  const [retry, setRetry] = useState(0);

  // Following state
  const [followItems,   setFollowItems]   = useState<DocCardItem[]>([]);
  const [followLoading, setFollowLoading] = useState(false);
  const [followLoaded,  setFollowLoaded]  = useState(false);
  const [followError,   setFollowError]   = useState(false);
  const [hasFollows,    setHasFollows]    = useState(true); // optimistic

  // Refs
  const debounceRef      = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seqRef           = useRef(0);
  const isLoadingMoreRef = useRef(false);
  const prevFormatRef    = useRef<Format>(format);

  // ── Discover: re-fetch when any filter changes ────────────────────────────
  useEffect(() => {
    if (feed !== "discover") return;
    const formatChanged = format !== prevFormatRef.current;
    prevFormatRef.current = format;

    if (debounceRef.current) clearTimeout(debounceRef.current);
    const delay = formatChanged || items.length === 0 ? 0 : DEBOUNCE;

    const seq = ++seqRef.current;
    setLoading(true);
    setPage(0);
    setCursor(null);
    setHasMore(true);
    setFetchError(false);

    debounceRef.current = setTimeout(() => {
      queryDiscover(query, format, mood, time, readTime, 0, null).then(({ rows, error, nextCursor }) => {
        if (seq !== seqRef.current) return;
        if (error) { setFetchError(true); setLoading(false); return; }
        setItems(rows);
        setCursor(nextCursor);
        setHasMore(useFirebase ? nextCursor !== null : rows.length === PAGE_SIZE);
        setLoading(false);
      });
    }, delay);

    return () => {
      seqRef.current++;
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, format, mood, time, readTime, feed, retry]);

  // ── Following: load once when tab selected ────────────────────────────────
  useEffect(() => {
    if (feed !== "following" || followLoaded || !user) return;
    setFollowLoading(true);

    queryFollowing(user.id)
      .then((rows) => {
        setFollowItems(rows);
        setHasFollows(rows.length > 0);
      })
      .catch(() => {
        setFollowError(true);
      })
      .finally(() => {
        setFollowLoading(false);
        setFollowLoaded(true);
      });
  }, [feed, followLoaded, user]);

  // ── Load more ─────────────────────────────────────────────────────────────
  const loadMore = useCallback(async () => {
    if (isLoadingMoreRef.current || !hasMore || loading || feed !== "discover") return;
    isLoadingMoreRef.current = true;
    setLoadingMore(true);

    const nextPage = page + 1;
    const seq = seqRef.current;
    const { rows, error, nextCursor } = await queryDiscover(query, format, mood, time, readTime, nextPage * PAGE_SIZE, cursor);

    if (!error && seq === seqRef.current) {
      setItems((prev) => [...prev, ...rows]);
      setCursor(nextCursor);
      setHasMore(useFirebase ? nextCursor !== null : rows.length === PAGE_SIZE);
      setPage(nextPage);
    }

    setLoadingMore(false);
    isLoadingMoreRef.current = false;
  }, [hasMore, loading, page, query, format, mood, time, readTime, cursor, feed]);

  // ── Derived ───────────────────────────────────────────────────────────────
  const showClearBtn   = query.length > 0;
  const activeItems    = feed === "following" ? followItems : items;
  const activeLoading  = feed === "following" ? followLoading : loading;
  const activeError    = feed === "discover" ? fetchError : followError;

  // ── Empty state messaging ─────────────────────────────────────────────────
  function emptyMessage() {
    if (feed === "following") {
      return hasFollows
        ? "No recent pieces from people you follow."
        : "Follow writers to see their work here.";
    }
    return query ? `No results for "${query}"` : "No public documents yet.";
  }

  return (
    <SafeAreaView className="flex-1 bg-paper" edges={["top"]}>
      {/* Header */}
      <View className="px-5 pt-4 pb-2">
        <Text className="text-2xl font-medium text-ink mb-3">Explore</Text>

        {/* Feed tabs — only for signed-in users */}
        {user && (
          <View
            style={{
              flexDirection:  "row",
              gap:             4,
              padding:         4,
              borderRadius:    10,
              backgroundColor: "#F0EDE8",
              alignSelf:       "flex-start",
              marginBottom:    12,
            }}
          >
            {(["discover", "following"] as Feed[]).map((f) => (
              <Pressable
                key={f}
                onPress={() => setFeed(f)}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical:   6,
                  borderRadius:      7,
                  backgroundColor:   feed === f ? "#1A1A1A" : "transparent",
                }}
              >
                <Text
                  style={{
                    fontSize:  12,
                    fontWeight: feed === f ? "600" : "400",
                    color:      feed === f ? "#FAFAF8" : "#6B6B6B",
                    textTransform: "capitalize",
                  }}
                >
                  {f === "discover" ? "Discover" : "Following"}
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        {/* Discover filters */}
        {feed === "discover" && (
          <>
            {/* Search bar */}
            <View className="flex-row items-center bg-paper-warm border border-border rounded-xl px-3 py-2.5 mb-3">
              <Text className="text-muted mr-2" style={{ fontSize: 14 }}>⌕</Text>
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search by title…"
                placeholderTextColor="#6B6B6B80"
                className="flex-1 text-sm text-ink"
                returnKeyType="search"
                autoCorrect={false}
                autoCapitalize="none"
              />
              {showClearBtn && (
                <Pressable onPress={() => setQuery("")} hitSlop={8} style={{ marginLeft: 6 }}>
                  <Text style={{ color: "#9B9590", fontSize: 16, lineHeight: 18 }}>×</Text>
                </Pressable>
              )}
            </View>

            {/* Mood pills — horizontal scroll */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginBottom: 8 }}
              contentContainerStyle={{ gap: 6, paddingRight: 4 }}
            >
              {(useFirebase ? MOODS.map((id) => ({ id, emoji: "" })) : MOOD_TABS).map((m) => {
                const active = mood === m.id;
                return (
                  <Pressable
                    key={m.id}
                    onPress={() => setMood(active ? null : m.id)}
                    style={{
                      flexDirection:   "row",
                      alignItems:      "center",
                      gap:             4,
                      paddingHorizontal: 11,
                      paddingVertical:  5,
                      borderRadius:    99,
                      borderWidth:     1,
                      borderColor:     active ? "rgba(212,162,76,0.6)" : "#E5E5E0",
                      backgroundColor: active ? "rgba(212,162,76,0.10)" : "#F5F5F3",
                    }}
                  >
                    <Text style={{ fontSize: 12 }}>{m.emoji}</Text>
                    <Text
                      style={{
                        fontSize:      11,
                        color:         active ? "#D4A24C" : "#6B6B6B",
                        textTransform: "capitalize",
                        fontWeight:    active ? "600" : "400",
                      }}
                    >
                      {m.id}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {useFirebase && (
              <View className="mb-2 flex-row items-center gap-2" accessibilityLabel="Read time">
                <Text className="text-xs text-muted">Read time</Text>
                {READ_TIMES.map(({ id, label }) => (
                  <Pressable
                    key={id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: id === readTime }}
                    onPress={() => setReadTime(id === readTime ? null : id)}
                    className={id === readTime ? "rounded-full bg-ink px-2 py-1" : "rounded-full border border-border px-2 py-1"}
                  >
                    <Text className={id === readTime ? "text-xs text-paper" : "text-xs text-muted"}>{label}</Text>
                  </Pressable>
                ))}
              </View>
            )}

            {/* Time chips + Format pills on one row */}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 6 }}>
              {TIME_TABS.map((t) => (
                <Pressable
                  key={t.id}
                  onPress={() => setTime(t.id)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical:   4,
                    borderRadius:      99,
                    borderWidth:       1,
                    borderColor:       time === t.id ? "#1A1A1A" : "#E5E5E0",
                    backgroundColor:   time === t.id ? "#1A1A1A" : "transparent",
                  }}
                >
                  <Text
                    style={{
                      fontSize:  10,
                      color:     time === t.id ? "#FAFAF8" : "#6B6B6B",
                      fontWeight: time === t.id ? "600" : "400",
                    }}
                  >
                    {t.label}
                  </Text>
                </Pressable>
              ))}

              <View style={{ width: 1, backgroundColor: "#E5E5E0", marginHorizontal: 2 }} />

              {FORMAT_TABS.map((tab) => (
                <Pressable
                  key={tab.id}
                  onPress={() => setFormat(tab.id)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical:   4,
                    borderRadius:      99,
                    borderWidth:       1,
                    borderColor:       format === tab.id ? "#1A1A1A" : "#E5E5E0",
                    backgroundColor:   format === tab.id ? "#1A1A1A" : "transparent",
                  }}
                >
                  <Text
                    style={{
                      fontSize:  10,
                      color:     format === tab.id ? "#FAFAF8" : "#6B6B6B",
                      fontWeight: format === tab.id ? "600" : "400",
                    }}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </View>

      {/* Body */}
      {activeLoading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color="#D4A24C" />
        </View>
      ) : activeError ? (
        <View className="flex-1 items-center justify-center px-8">
          <Text className="text-3xl mb-3" style={{ opacity: 0.15 }}>⚠</Text>
          <Text className="text-base text-muted text-center mb-5">
            Couldn&apos;t load documents.{"\n"}Check your connection and try again.
          </Text>
          <Pressable
            onPress={() => {
              if (feed === "following") {
                setFollowError(false);
                setFollowLoaded(false);
              } else {
                setRetry((value) => value + 1);
              }
            }}
            className="border border-border rounded-xl px-6 py-2.5"
          >
            <Text className="text-sm font-medium text-ink">Retry</Text>
          </Pressable>
        </View>
      ) : activeItems.length === 0 ? (
        <View className="flex-1 items-center justify-center px-8">
          <Text className="text-3xl mb-3" style={{ opacity: 0.15 }}>◎</Text>
          <Text className="text-base text-muted text-center">
            {emptyMessage()}
          </Text>
        </View>
      ) : (
        <FlatList
          data={activeItems}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <DocCard item={item} />}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 40, gap: 8 }}
          showsVerticalScrollIndicator={false}
          onEndReached={feed === "discover" ? () => void loadMore() : undefined}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            loadingMore && feed === "discover" ? (
              <View style={{ paddingVertical: 24, alignItems: "center" }}>
                <ActivityIndicator color="#D4A24C" size="small" />
              </View>
            ) : null
          }
        />
      )}
    </SafeAreaView>
  );
}
