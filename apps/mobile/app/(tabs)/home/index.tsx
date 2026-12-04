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
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Link, useFocusEffect, useRouter } from "expo-router";
import { palette } from "@manifest/config/tokens";
import { Button, Card, EmptyState, SkeletonCard } from "@manifest/ui";
import { useAuth } from "@/lib/auth-context";
import { DocCard, type DocCardItem } from "@/components/DocCard";
import { ArchiveCard, type ArchiveDoc } from "@/components/home/ArchiveCard";
import { StreakStrip, type BarDay } from "@/components/home/StreakStrip";

const FEATURED_COUNT = 8;
const DAILY_GOAL     = 500; // words — could be a profile setting in future
const STREAK_DAYS    = 21;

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
  const router = useRouter();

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
    <SafeAreaView className="flex-1 bg-canvas" edges={["top"]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 48 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load(true)}
            tintColor={palette.dark.accent}
            colors={[palette.dark.accent]}
            progressBackgroundColor={palette.dark.surfaceRaised}
          />
        }
      >
        {/* ── Masthead ─────────────────────────────────────────────────── */}
        <View className="px-5 pb-6 pt-6">
          <Text className="font-mono text-[11px] uppercase tracking-[1.5px] text-content-muted">
            {new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
          </Text>
          {firstName ? (
            <>
              <Text className="mt-2 font-display text-[32px] leading-[38px] text-content" accessibilityRole="header">
                {greeting},{"\n"}
                <Text className="font-display-italic text-gold">{firstName}</Text>
              </Text>
              {showsActivity && (
                <Text className="mt-2 font-sans text-[14px] text-content-2">
                  {ownCounts.total === 0
                    ? "Start your first document."
                    : `${ownCounts.total} document${ownCounts.total === 1 ? "" : "s"} · ${ownCounts.public} published`}
                </Text>
              )}
            </>
          ) : (
            <>
              <Text className="mt-2 font-display text-[36px] leading-[42px] text-content" accessibilityRole="header">Manifest</Text>
              <Text className="mt-1 font-sans text-[14px] text-content-2">Your writing, beautifully read.</Text>
            </>
          )}
        </View>

        {/* ── Call to action ───────────────────────────────────────────── */}
        <View className="mb-6 flex-row gap-3 px-5">
          {user ? (
            <Button label="New document" icon="+" onPress={() => router.push("/(tabs)/create")} fullWidth style={{ flex: 1 }} />
          ) : (
            <>
              <Button label="Get started" onPress={() => router.push("/(auth)/signup")} style={{ flex: 1 }} />
              <Button label="Sign in" variant="secondary" onPress={() => router.push("/(auth)/login")} style={{ flex: 1 }} />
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
          <View className="mb-1 flex-row items-center justify-between border-b border-line pb-3">
            <Text className="font-mono text-[11px] uppercase tracking-[1.5px] text-content-muted">Recently published</Text>
            <Link href="/(tabs)/explore" asChild>
              <Pressable hitSlop={12} accessibilityRole="link" className="min-h-touch justify-center">
                <Text className="font-sans-medium text-[13px] text-gold-text">See all →</Text>
              </Pressable>
            </Link>
          </View>

          {loading ? (
            <View className="gap-3 pt-3">
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </View>
          ) : featured.length === 0 ? (
            <EmptyState kicker="Explore" title="No public documents yet" body="Be the first to publish." />
          ) : (
            <View>
              {featured.map((item) => (
                <DocCard key={item.id} item={item} />
              ))}
            </View>
          )}
        </View>

        {/* ── Library prompt (not signed in) ────────────────────────────── */}
        {!user && (
          <View className="mx-5 mt-8">
            <Card tone="raised">
              <Text className="font-display text-[20px] text-content">Save your favourites</Text>
              <Text className="mb-4 mt-1 font-sans text-[14px] leading-[21px] text-content-2">
                Sign in to bookmark documents and build your personal reading library.
              </Text>
              <Button label="Sign in" variant="secondary" onPress={() => router.push("/(auth)/login")} />
            </Card>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
