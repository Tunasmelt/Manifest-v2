import { useState, useCallback, useRef } from "react";
import { collection, getDocs, limit, query, where } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { discoveryCard } from "@manifest/db/explore";
import { computeStreaks } from "../../../../../packages/core/src/streaks";
import type { ExplorePage } from "../../../../../functions/src/discovery";
import type { WritingSession } from "../../../../../functions/src/sessions";
import { mobileFirebase } from "@/lib/firebase";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Link, useFocusEffect } from "expo-router";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import { DocCard, type DocCardItem } from "@/components/DocCard";
import { ArchiveCard, type ArchiveDoc } from "@/components/home/ArchiveCard";
import { StreakStrip, type BarDay } from "@/components/home/StreakStrip";

const FEATURED_COUNT = 8;
const DAILY_GOAL     = 500; // words — could be a profile setting in future
const STREAK_DAYS    = 21;
const useFirebaseHome = Boolean(process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID && process.env.EXPO_PUBLIC_FIREBASE_API_KEY);

interface FirebaseHome {
  archive: ArchiveDoc[];
  counts: { total: number; public: number };
  sessions: WritingSession[];
}

// ── Local-date helper ─────────────────────────────────────────────────────────
// Returns YYYY-MM-DD in the user's LOCAL timezone (not UTC).
// Critical: toISOString() returns UTC, which can be the wrong calendar date
// for users in UTC− timezones writing in the evening.
function localDateStr(d: Date): string {
  const y  = d.getFullYear();
  const m  = String(d.getMonth() + 1).padStart(2, "0");
  const dy = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dy}`;
}

// ── TipTap first-line extraction ─────────────────────────────────────────────
// Minimal version: we only need the first non-empty line of text.

function extractFirstLine(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const n = node as { type?: string; text?: string; content?: unknown[] };
  if (n.type === "hardBreak") return "\n";
  if (n.text) return n.text;
  if (Array.isArray(n.content)) {
    const sep = n.type === "paragraph" ? "\n" : "";
    return n.content.map(extractFirstLine).join(sep);
  }
  return "";
}

function getFirstLine(pageContent: unknown): string {
  try {
    const c = pageContent as { blocks?: { type: string; content?: string }[] } | null;
    const tb = c?.blocks?.find((b) => b.type === "text");
    if (!tb?.content) return "";
    const raw = JSON.parse(tb.content) as unknown;
    const full = extractFirstLine(raw).trim();
    // Return first non-empty line, truncated at 120 chars
    const line = full.split("\n").find((l) => l.trim()) ?? "";
    return line.length > 120 ? line.slice(0, 120) + "…" : line;
  } catch {
    return "";
  }
}

// ── Archive doc selection logic ───────────────────────────────────────────────

/**
 * Days between the doc's month/day and today's month/day, ignoring year.
 * Handles Feb-29 (leap day): if the target year is not a leap year,
 * JavaScript overflows the date to March 1 — we clamp to Feb 28 instead
 * so the seasonal window extends correctly around that date.
 */
function calendarDayDiff(created: Date, today: Date): number {
  let month = created.getMonth();
  let day   = created.getDate();
  // Clamp Feb 29 to Feb 28 in non-leap target years
  if (month === 1 && day === 29) {
    const yr = today.getFullYear();
    const isLeap = (yr % 4 === 0 && yr % 100 !== 0) || yr % 400 === 0;
    if (!isLeap) day = 28;
  }
  const sameYear = new Date(today.getFullYear(), month, day);
  return Math.round(Math.abs(today.getTime() - sameYear.getTime()) / 86_400_000);
}

type ResurfaceCandidate = { doc: ArchiveDoc; label: string };

function selectResurfaceDoc(docs: ArchiveDoc[]): ResurfaceCandidate | null {
  if (docs.length === 0) return null;

  const today          = new Date();
  const todayYear      = today.getFullYear();
  const fourteenAgo    = new Date(today.getTime() - 14 * 86_400_000);

  // Priority 1: seasonal — same calendar date ±7 days, in a prior year
  const seasonals = docs.filter((d) => {
    const created = new Date(d.created_at);
    return created.getFullYear() < todayYear && calendarDayDiff(created, today) <= 7;
  });

  if (seasonals.length > 0) {
    // Pick the most recent seasonal match
    const doc      = seasonals.sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    )[0]!;
    const yearsAgo = todayYear - new Date(doc.created_at).getFullYear();
    const label    = yearsAgo === 1 ? "ONE YEAR AGO" : `${yearsAgo} YEARS AGO`;
    return { doc, label };
  }

  // Priority 2: unfinished — word_count < 200, has some content, older than 14 days
  const unfinished = docs.filter(
    (d) =>
      d.word_count > 0 &&
      d.word_count < 200 &&
      new Date(d.created_at) < fourteenAgo
  );

  if (unfinished.length > 0) {
    // Pick pseudorandomly (stable for the day via date seeding)
    const seed = new Date().getDate();
    const doc  = unfinished[seed % unfinished.length]!;
    return { doc, label: "UNFINISHED" };
  }

  // Priority 3: any doc older than 14 days
  const old = docs.filter((d) => new Date(d.created_at) < fourteenAgo);
  if (old.length > 0) {
    const seed = new Date().getDate();
    const doc  = old[seed % old.length]!;
    return { doc, label: "FROM YOUR ARCHIVE" };
  }

  return null;
}

// ── Streak & bar-chart helpers ────────────────────────────────────────────────

type SessionRow = { session_date: string; words_added: number };

/** Build the 21-entry bar array (oldest → newest).
 *  Uses calendar arithmetic (setDate) rather than fixed ms — DST-safe. */
function buildBars(sessions: SessionRow[], goal: number): BarDay[] {
  const map  = new Map(sessions.map((s) => [s.session_date, s.words_added]));
  const bars: BarDay[] = [];
  const now  = new Date();
  // Anchor at today's local calendar date; setDate handles month/year rollover
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  for (let i = STREAK_DAYS - 1; i >= 0; i--) {
    const d       = new Date(base.getFullYear(), base.getMonth(), base.getDate() - i);
    const dateStr = localDateStr(d);
    const words   = map.get(dateStr) ?? 0;
    bars.push({
      date:      dateStr,
      words,
      isToday:   i === 0,
      intensity: goal > 0 ? words / goal : 0,
    });
  }
  return bars;
}

// ─────────────────────────────────────────────────────────────────────────────
// Screen
// ─────────────────────────────────────────────────────────────────────────────

export default function HomeScreen() {
  const { user, profile } = useAuth();

  // ── Featured feed ─────────────────────────────────────────────────────────
  const [featured,   setFeatured]   = useState<DocCardItem[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [ownCounts,  setOwnCounts]  = useState({ total: 0, public: 0 });

  // ── Archive resurface ─────────────────────────────────────────────────────
  const [resurfaceCandidate, setResurfaceCandidate] = useState<ResurfaceCandidate | null>(null);
  const [resurfaceFirstLine, setResurfaceFirstLine] = useState("");

  // ── Streak strip ──────────────────────────────────────────────────────────
  const [streakBars,   setStreakBars]   = useState<BarDay[]>([]);
  const [streakCount,  setStreakCount]  = useState(0);
  const [todayWords,   setTodayWords]   = useState(0);
  const loadSequence = useRef(0);
  const uid = user?.id;
  const [activityOwner, setActivityOwner] = useState<string>();
  const showsActivity = Boolean(uid && activityOwner === uid);

  const load = useCallback(async (silent = false) => {
    const sequence = ++loadSequence.current;
    if (!silent) setLoading(true);
    else setRefreshing(true);

    try {
      const now = new Date();
      const today = localDateStr(now);

      function applySessions(sessions: SessionRow[]) {
        const { current } = computeStreaks(
          sessions.map(session => ({ date: session.session_date, wordCount: session.words_added })), today,
        );
        setStreakCount(current);
        setStreakBars(buildBars(sessions, DAILY_GOAL));
        setTodayWords(sessions.find(session => session.session_date === today)?.words_added ?? 0);
      }

      if (useFirebaseHome) {
        const { db, functions } = mobileFirebase();
        const explore = httpsCallable<{ kind: "explore"; options: { pageSize: number } }, ExplorePage>(functions, "discoverDocuments");
        const home = httpsCallable<Record<string, never>, FirebaseHome>(functions, "authorHome");
        const [feed, activity] = await Promise.all([
          explore({ kind: "explore", options: { pageSize: FEATURED_COUNT } }),
          uid ? home({}) : null,
        ]);
        if (sequence !== loadSequence.current) return;
        setFeatured(feed.data.items.map(discoveryCard));
        setOwnCounts(activity?.data.counts ?? { total: 0, public: 0 });
        applySessions((activity?.data.sessions ?? []).map(session => ({ session_date: session.date, words_added: session.wordCount })));
        const candidate = selectResurfaceDoc(activity?.data.archive ?? []);
        setResurfaceCandidate(candidate);
        setResurfaceFirstLine("");
        setActivityOwner(uid);
        if (candidate) {
          const firstPage = await getDocs(query(
            collection(db, "documents", candidate.doc.id, "pages"), where("position", "==", 0), limit(1),
          ));
          if (sequence === loadSequence.current) setResurfaceFirstLine(getFirstLine(firstPage.docs[0]?.get("content")));
        }
        return;
      }

      // ── Batch 1: five parallel queries ──────────────────────────────────

      // Use absolute UTC timestamp for the timestamptz filter on created_at
      const sevenDaysAgoTs = new Date(
        now.getFullYear(), now.getMonth(), now.getDate() - 7
      ).toISOString();

      // Use LOCAL date string for session_date (a Postgres `date` column)
      // so the date matches what the editor stored in the user's timezone.
      const streakStart    = new Date(now.getFullYear(), now.getMonth(), now.getDate() - STREAK_DAYS);
      const streakStartStr = localDateStr(streakStart);

      const featuredQuery = supabase
        .from("documents")
        .select(
          `id, title, format, word_count, page_count, cover_image_url,
           profiles!documents_owner_id_fkey(username, display_name, avatar_url)`
        )
        .eq("content_state", "public")
        .order("updated_at", { ascending: false })
        .limit(FEATURED_COUNT);

      const totalQuery = uid
        ? supabase.from("documents")
            .select("*", { count: "exact", head: true })
            .eq("owner_id", uid)
        : null;

      const publicQuery = uid
        ? supabase.from("documents")
            .select("*", { count: "exact", head: true })
            .eq("owner_id", uid)
            .eq("content_state", "public")
        : null;

      // Archive candidates: owned docs created more than 7 days ago (seasonal
      // window needs 7 days; daily resurface needs 14 days — fetching 7-day
      // minimum captures both).
      const archiveQuery = uid
        ? supabase.from("documents")
            .select("id, title, word_count, content_state, created_at, format")
            .eq("owner_id", uid)
            .lt("created_at", sevenDaysAgoTs)
            .order("created_at", { ascending: false })
            .limit(60)
        : null;

      // Writing sessions for the last 21 days
      const sessionsQuery = uid
        ? supabase.from("writing_sessions")
            .select("session_date, words_added")
            .eq("user_id", uid)
            .gte("session_date", streakStartStr)
            .order("session_date", { ascending: true })
        : null;

      const [featuredRes, totalRes, publicRes, archiveRes, sessionsRes] =
        await Promise.all([
          featuredQuery,
          totalQuery   ?? Promise.resolve(null),
          publicQuery  ?? Promise.resolve(null),
          archiveQuery ?? Promise.resolve(null),
          sessionsQuery ?? Promise.resolve(null),
        ]);

      if (sequence !== loadSequence.current) return;
      // ── Apply featured ───────────────────────────────────────────────────
      setFeatured((featuredRes.data ?? []) as DocCardItem[]);

      // ── Apply own-doc counts (reset to 0 when signed out) ───────────────
      if (totalRes && publicRes) {
        setOwnCounts({
          total:  (totalRes  as { count: number | null }).count  ?? 0,
          public: (publicRes as { count: number | null }).count  ?? 0,
        });
      } else if (!uid) {
        setOwnCounts({ total: 0, public: 0 });
      }

      // ── Apply streak strip ───────────────────────────────────────────────
      applySessions((sessionsRes?.data ?? []) as SessionRow[]);

      // ── Apply archive resurface ──────────────────────────────────────────
      const archiveDocs = (archiveRes?.data ?? []) as ArchiveDoc[];
      const candidate   = selectResurfaceDoc(archiveDocs);
      setResurfaceCandidate(candidate);
      setResurfaceFirstLine("");
      setActivityOwner(uid);

      // ── Batch 2: fetch first page for the selected resurface doc ─────────
      if (candidate) {
        const { data: pageData } = await supabase
          .from("pages")
          .select("content")
          .eq("document_id", candidate.doc.id)
          .eq("position", 0)
          .maybeSingle();
        if (sequence === loadSequence.current) setResurfaceFirstLine(pageData ? getFirstLine(pageData.content) : "");
      }
    } catch {
      // Network or unexpected error — UI is already showing whatever was last
      // rendered; just release the loading state so it doesn't spin forever.
    } finally {
      if (sequence === loadSequence.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [uid]);

  useFocusEffect(useCallback(() => {
    void load();
    return () => { loadSequence.current++; };
  }, [load]));

  // ── Greeting + name ───────────────────────────────────────────────────────
  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 12) return "Good morning";
    if (h < 18) return "Good afternoon";
    return "Good evening";
  })();

  const firstName = profile
    ? (profile.display_name.trim().split(" ")[0] || profile.username)
    : null;

  return (
    <SafeAreaView className="flex-1 bg-paper" edges={["top"]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 48 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load(true)}
            tintColor="#D4A24C"
          />
        }
      >
        {/* ── Hero greeting ─────────────────────────────────────────────── */}
        <View className="px-5 pt-6 pb-5">
          {firstName ? (
            <>
              <Text className="text-xl font-medium text-ink">
                {greeting}, {firstName} ✦
              </Text>
              {showsActivity && (
                <Text className="text-sm text-muted mt-1">
                  {ownCounts.total === 0
                    ? "Start your first document."
                    : `${ownCounts.total} document${ownCounts.total === 1 ? "" : "s"} · ${ownCounts.public} published`}
                </Text>
              )}
            </>
          ) : (
            <>
              <Text className="text-2xl font-medium text-ink">Manifest</Text>
              <Text className="text-sm text-muted mt-1">Your writing, beautifully read.</Text>
            </>
          )}
        </View>

        {/* ── CTA row ───────────────────────────────────────────────────── */}
        <View className="flex-row gap-2 px-5 mb-6">
          {user ? (
            <Link href="/(tabs)/create" asChild>
              <Pressable className="flex-1 bg-accent rounded-xl py-3 items-center active:opacity-80">
                <Text className="text-paper font-semibold text-sm">+ New document</Text>
              </Pressable>
            </Link>
          ) : (
            <>
              <Link href="/(auth)/signup" asChild>
                <Pressable className="flex-1 bg-accent rounded-xl py-3 items-center active:opacity-80">
                  <Text className="text-paper font-semibold text-sm">Get started</Text>
                </Pressable>
              </Link>
              <Link href="/(auth)/login" asChild>
                <Pressable className="flex-1 border border-border rounded-xl py-3 items-center active:bg-paper-warm">
                  <Text className="text-ink font-medium text-sm">Sign in</Text>
                </Pressable>
              </Link>
            </>
          )}
        </View>

        {/* ── Archive resurface card (signed-in, has archive docs) ──────── */}
        {!loading && showsActivity && resurfaceCandidate && (
          <ArchiveCard
            doc={resurfaceCandidate.doc}
            label={resurfaceCandidate.label}
            firstLine={resurfaceFirstLine}
          />
        )}

        {/* ── Streak strip (signed-in, has any session data or active streak) */}
        {!loading && showsActivity && (streakCount > 0 || todayWords > 0) && (
          <StreakStrip
            bars={streakBars}
            streak={streakCount}
            todayWords={todayWords}
            goal={DAILY_GOAL}
          />
        )}

        {/* ── Recently published ────────────────────────────────────────── */}
        <View className="px-5">
          <View className="flex-row items-center justify-between mb-3">
            <Text
              className="text-xs font-medium uppercase text-muted"
              style={{ letterSpacing: 1 }}
            >
              Recently published
            </Text>
            <Link href="/(tabs)/explore" asChild>
              <Pressable hitSlop={8}>
                <Text className="text-xs text-accent font-medium">See all →</Text>
              </Pressable>
            </Link>
          </View>

          {loading ? (
            <View className="py-12 items-center">
              <ActivityIndicator color="#2D9C8A" />
            </View>
          ) : featured.length === 0 ? (
            <View className="py-12 items-center">
              <Text className="text-muted text-sm text-center">
                No public documents yet.{"\n"}Be the first to publish!
              </Text>
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              {featured.map((item) => (
                <DocCard key={item.id} item={item} />
              ))}
            </View>
          )}
        </View>

        {/* ── Library prompt (not signed in) ────────────────────────────── */}
        {!user && (
          <View className="mx-5 mt-8 bg-paper-warm border border-border rounded-2xl p-5">
            <Text className="text-sm font-medium text-ink mb-1">Save your favourites</Text>
            <Text className="text-xs text-muted mb-4">
              Sign in to bookmark documents and build your personal reading library.
            </Text>
            <Link href="/(auth)/login" asChild>
              <Pressable className="border border-border rounded-xl py-2.5 items-center">
                <Text className="text-sm font-medium text-ink">Sign in</Text>
              </Pressable>
            </Link>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
