import {
  discoveryCard, type DiscoveryCursor as ExploreCursor, type DiscoveryOptions as ExploreOptions, type DiscoveryPage,
} from "@manifest/db/explore";
import { MOODS } from "../../../../../packages/core/src";
import { mobileNeonDiscover } from "@/lib/neon-editor";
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
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { palette } from "@manifest/config/tokens";
import { Button, EmptyState, SegmentedControl, Sheet, SkeletonCard } from "@manifest/ui";
import { Chip, ScreenTitle } from "@/components/ui/Chip";
import { useAuth } from "@/lib/auth-context";
import { DocCard, type DocCardItem } from "@/components/DocCard";

// ── Types ─────────────────────────────────────────────────────────────────────

type Format  = "all" | "portrait" | "landscape" | "square";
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

// FEAT-010 (ADR-008): explore, search and the following list come from the Neon editor's /editor/discover.
async function discovery(kind: "explore" | "search" | "following", options: ExploreOptions, query?: string): Promise<{ data: DiscoveryPage }> {
  if (kind === "following") {
    const items = await mobileNeonDiscover({ kind: "followingFeed", ...(options.pageSize !== undefined && { pageSize: options.pageSize }) });
    return { data: { items, nextCursor: null } };
  }
  const data = kind === "search"
    ? await mobileNeonDiscover({ kind: "search", query: query ?? "", ...options })
    : await mobileNeonDiscover({ kind: "explore", ...options });
  return { data };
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
  cursor:     ExploreCursor | null,
): Promise<{ rows: DocCardItem[]; error: boolean; nextCursor: ExploreCursor | null }> {
  const threshold = timeThreshold(time);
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

async function queryFollowing(): Promise<DocCardItem[]> {
  const { data } = await discovery("following", { pageSize: PAGE_SIZE });
  return data.items.map(discoveryCard);
}

// ── Screen ────────────────────────────────────────────────────────────────────

export default function ExploreScreen() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const [filtersOpen, setFiltersOpen] = useState(false);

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
    setCursor(null);
    setHasMore(true);
    setFetchError(false);

    debounceRef.current = setTimeout(() => {
      queryDiscover(query, format, mood, time, readTime, null).then(({ rows, error, nextCursor }) => {
        if (seq !== seqRef.current) return;
        if (error) { setFetchError(true); setLoading(false); return; }
        setItems(rows);
        setCursor(nextCursor);
        setHasMore(nextCursor !== null);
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

    queryFollowing()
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

    const seq = seqRef.current;
    const { rows, error, nextCursor } = await queryDiscover(query, format, mood, time, readTime, cursor);

    if (!error && seq === seqRef.current) {
      setItems((prev) => [...prev, ...rows]);
      setCursor(nextCursor);
      setHasMore(nextCursor !== null);
    }

    setLoadingMore(false);
    isLoadingMoreRef.current = false;
  }, [hasMore, loading, query, format, mood, time, readTime, cursor, feed]);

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

  const filterCount = (time !== "all" ? 1 : 0) + (format !== "all" ? 1 : 0) + (readTime ? 1 : 0);

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={["top"]}>
      {/* Header */}
      <View className="px-5 pb-3 pt-6">
        <ScreenTitle kicker="Public documents" title="Explore" />

        {/* Feed tabs — only for signed-in users */}
        {user && (
          <View className="mt-4">
            <SegmentedControl
              accessibilityLabel="Feed"
              options={[{ value: "discover", label: "Discover" }, { value: "following", label: "Following" }]}
              value={feed}
              onChange={(f) => setFeed(f)}
            />
          </View>
        )}

        {/* Discover filters */}
        {feed === "discover" && (
          <>
            <View className="mt-4 flex-row items-center gap-3">
              <View className="h-12 flex-1 flex-row items-center rounded-md border border-line bg-surface px-4">
                <Text className="mr-2 text-[16px] text-content-muted">⌕</Text>
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Search by title…"
                  placeholderTextColor={palette.dark.textMuted}
                  selectionColor={palette.dark.accent}
                  accessibilityLabel="Search documents"
                  className="flex-1 font-sans text-[15px] text-content"
                  returnKeyType="search"
                  autoCorrect={false}
                  autoCapitalize="none"
                />
                {showClearBtn && (
                  <Pressable onPress={() => setQuery("")} hitSlop={12} accessibilityRole="button" accessibilityLabel="Clear search">
                    <Text className="text-[18px] text-content-muted">×</Text>
                  </Pressable>
                )}
              </View>
              <Pressable
                onPress={() => setFiltersOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={`Filters${filterCount ? `, ${filterCount} on` : ""}`}
                className={`h-12 flex-row items-center gap-2 rounded-md border px-4 ${filterCount ? "border-gold bg-state-scheduled-bg" : "border-line bg-surface"}`}
              >
                <Text className={`text-[15px] ${filterCount ? "text-gold" : "text-content-2"}`}>⚲</Text>
                <Text className={`font-sans-medium text-[14px] ${filterCount ? "text-gold" : "text-content-2"}`}>
                  {filterCount ? `Filters · ${filterCount}` : "Filters"}
                </Text>
              </Pressable>
            </View>

            {/* Mood pills — horizontal scroll */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              className="-mx-5 mt-4"
              contentContainerClassName="gap-2 px-5"
            >
              {MOODS.map((id) => {
                const active = mood === id;
                return <Chip key={id} label={id} capitalize selected={active} onPress={() => setMood(active ? null : id)} />;
              })}
            </ScrollView>
          </>
        )}
      </View>

      {/* Body */}
      {activeLoading ? (
        <View className="gap-3 px-5 pt-3">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </View>
      ) : activeError ? (
        <EmptyState
          mark="⚠"
          title="Couldn't load documents"
          body="Check your connection and try again."
          actionLabel="Retry"
          onAction={() => {
            if (feed === "following") {
              setFollowError(false);
              setFollowLoaded(false);
            } else {
              setRetry((value) => value + 1);
            }
          }}
        />
      ) : activeItems.length === 0 ? (
        <EmptyState mark="◎" title={emptyMessage()} {...(feed === "discover" && filterCount ? { body: "Try fewer filters." } : {})} />
      ) : (
        <FlatList
          data={activeItems}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <DocCard item={item} />}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}
          showsVerticalScrollIndicator={false}
          onEndReached={feed === "discover" ? () => void loadMore() : undefined}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            loadingMore && feed === "discover" ? (
              <View className="items-center py-6">
                <ActivityIndicator color={palette.dark.accent} size="small" />
              </View>
            ) : null
          }
        />
      )}

      <Sheet visible={filtersOpen} onClose={() => setFiltersOpen(false)} title="Filters" bottomInset={insets.bottom}>
        <View className="gap-5">
          <View className="gap-2">
            <Text className="font-mono text-[11px] uppercase tracking-[1.2px] text-content-muted">Published</Text>
            <SegmentedControl options={TIME_TABS.map((t) => ({ value: t.id, label: t.label }))} value={time} onChange={setTime} />
          </View>
          <View className="gap-2">
            <Text className="font-mono text-[11px] uppercase tracking-[1.2px] text-content-muted">Format</Text>
            <SegmentedControl options={FORMAT_TABS.map((t) => ({ value: t.id, label: t.label }))} value={format} onChange={setFormat} />
          </View>
          <View className="gap-2">
            <Text className="font-mono text-[11px] uppercase tracking-[1.2px] text-content-muted">Read time</Text>
            <View className="flex-row flex-wrap gap-2">
              <Chip label="Any" selected={readTime === null} onPress={() => setReadTime(null)} />
              {READ_TIMES.map(({ id, label }) => (
                <Chip key={id} label={label} selected={id === readTime} onPress={() => setReadTime(id === readTime ? null : id)} />
              ))}
            </View>
          </View>
          <View className="flex-row gap-3 pt-2">
            <Button
              label="Reset"
              variant="secondary"
              onPress={() => { setTime("all"); setFormat("all"); setReadTime(null); }}
              style={{ flex: 1 }}
            />
            <Button label="Show documents" onPress={() => setFiltersOpen(false)} style={{ flex: 2 }} />
          </View>
        </View>
      </Sheet>
    </SafeAreaView>
  );
}
