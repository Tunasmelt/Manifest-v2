import type { Metadata } from "next";
import { currentAccount, firebaseDb } from "@/lib/server/firebase";
import { listWritingSessions } from "../../../../../functions/src/sessions";
import { readDashboard, type DashboardData } from "../../../../../functions/src/studio";
import { createServerClient, getUser } from "@/lib/supabase/server";
import { redirect }       from "next/navigation";
import { EngagementTable, type EngagementDoc } from "@/components/dashboard/EngagementTable";
import { StatsStrip, WritingChart, StreakCalendar } from "@/components/dashboard/DynamicPanels";

export const metadata: Metadata = { title: "Dashboard · Manifest" };

// ─────────────────────────────────────────────────────────────────────────────
export default async function DashboardPage() {
  const account = await currentAccount();
  if (account) {
    const db = firebaseDb();
    const [{ documents, totals }, writingSessions] = await Promise.all([
      readDashboard(db, account.uid), listWritingSessions(db, account.uid),
    ]);
    const sessions = writingSessions.map(session => ({ session_date: session.date, words_added: session.wordCount }));
    const engagementDocs: EngagementDoc[] = documents.map(document => ({
      id: document.id, title: document.title, format: document.format, content_state: document.contentState,
      page_count: document.pageCount, word_count: document.wordCount,
      highlights: document.highlightCount ?? 0, bookmarks: document.bookmarkCount ?? 0,
      comments: document.commentCount ?? 0, votes: document.pollVoteCount ?? 0,
    }));
    const publishedCount = documents.filter(document => document.contentState === "public").length;
    return renderDashboard(sessions, engagementDocs, publishedCount, totals);
  }
  const user = await getUser();
  if (!user) redirect("/login");

  const supabase = await createServerClient();

  // Date boundary — one year back (UTC, used only as a DB filter)
  const yearAgoStr = (() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() - 1);
    const y  = d.getUTCFullYear();
    const m  = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dy = String(d.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${dy}`;
  })();

  // ── Parallel fetches ────────────────────────────────────────────────────────
  const [sessionsRes, documentsRes] = await Promise.all([
    supabase
      .from("writing_sessions")
      .select("session_date, words_added")
      .eq("user_id", user.id)
      .gte("session_date", yearAgoStr)
      .order("session_date", { ascending: true }),
    supabase
      .from("documents")
      .select("id, title, format, content_state, page_count, word_count")
      .eq("owner_id", user.id)
      .order("updated_at", { ascending: false }),
  ]);

  const sessions  = sessionsRes.data  ?? [];
  const documents = documentsRes.data ?? [];
  const docIds    = documents.map((d) => d.id);

  // ── Engagement data ─────────────────────────────────────────────────────────
  const [hlRes, cmtRes, pollsRes, bmRes] = docIds.length > 0
    ? await Promise.all([
        supabase.from("highlights")         .select("document_id").in("document_id", docIds),
        supabase.from("paragraph_comments") .select("document_id").in("document_id", docIds),
        supabase.from("chapter_polls")      .select("id, document_id").in("document_id", docIds),
        supabase.from("bookmarks")          .select("document_id").in("document_id", docIds),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }] as const;

  // Poll votes
  const pollIds  = (pollsRes.data ?? []).map((p) => p.id);
  const votesRes = pollIds.length > 0
    ? await supabase.from("poll_votes").select("poll_id").in("poll_id", pollIds)
    : { data: [] as { poll_id: string }[] };

  // ── Aggregate counts ────────────────────────────────────────────────────────
  function countByDocId(rows: { document_id: string }[]): Map<string, number> {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.document_id, (m.get(r.document_id) ?? 0) + 1);
    return m;
  }

  const hlCounts  = countByDocId([...(hlRes.data  ?? [])]);
  const cmtCounts = countByDocId([...(cmtRes.data ?? [])]);
  const bmCounts  = countByDocId([...(bmRes.data  ?? [])]);

  const pollDocMap = new Map<string, string>();
  for (const p of pollsRes.data ?? []) pollDocMap.set(p.id, p.document_id);

  const voteCounts = new Map<string, number>();
  for (const v of votesRes.data ?? []) {
    const docId = pollDocMap.get(v.poll_id);
    if (docId) voteCounts.set(docId, (voteCounts.get(docId) ?? 0) + 1);
  }

  // ── Engagement table rows ───────────────────────────────────────────────────
  const engagementDocs: EngagementDoc[] = documents.map((doc) => ({
    id:            doc.id,
    title:         doc.title ?? "",
    format:        doc.format,
    content_state: doc.content_state,
    page_count:    doc.page_count,
    word_count:    doc.word_count,
    highlights:    hlCounts.get(doc.id)  ?? 0,
    comments:      cmtCounts.get(doc.id) ?? 0,
    votes:         voteCounts.get(doc.id) ?? 0,
    bookmarks:     bmCounts.get(doc.id)  ?? 0,
  }));

  const publishedCount = documents.filter((d) => d.content_state === "public").length;
  return renderDashboard(sessions, engagementDocs, publishedCount);
}

function renderDashboard(
  sessions: { session_date: string; words_added: number }[],
  engagementDocs: EngagementDoc[],
  publishedCount: number,
  totals?: DashboardData["totals"],
) {
  return (
    <div style={{ maxWidth: 880, margin: "0 auto", padding: "48px 24px 80px" }}>

      {/* ── Page header ──────────────────────────────────────────────────────── */}
      <div style={{ marginBottom: 40 }}>
        <p
          style={{
            fontFamily:    "var(--font-mono)",
            fontSize:      10,
            letterSpacing: "0.15em",
            textTransform: "uppercase",
            color:         "#5C5648",
            marginBottom:  6,
          }}
        >
          Writer Dashboard
        </p>
        <h1
          style={{
            fontFamily: "var(--font-display)",
            fontStyle:  "italic",
            fontSize:   28,
            fontWeight: 400,
            color:      "#F2EDE3",
            margin:     0,
          }}
        >
          Your work, at a glance.
        </h1>
      </div>

      {/* ── Stats strip (client — timezone-aware streak computation) ─────────── */}
      <StatsStrip
        sessions={sessions}
        publishedCount={publishedCount}
        totalDocs={engagementDocs.length}
      />

      {/* ── Writing activity ─────────────────────────────────────────────────── */}
      <Section label="Writing Activity">
        <div
          style={{
            background:   "#14110F",
            border:       "1px solid #262220",
            borderRadius: 10,
            padding:      "20px 24px",
            marginBottom: 16,
          }}
        >
          <p
            style={{
              fontFamily:    "var(--font-mono)",
              fontSize:      9.5,
              letterSpacing: "0.1em",
              color:         "#5C5648",
              textTransform: "uppercase",
              margin:        "0 0 16px",
            }}
          >
            Last 21 days · goal {DAILY_GOAL.toLocaleString()} words/day
          </p>
          <WritingChart sessions={sessions} dailyGoal={DAILY_GOAL} />
        </div>

        <div
          style={{
            background:   "#14110F",
            border:       "1px solid #262220",
            borderRadius: 10,
            padding:      "20px 24px",
            overflowX:    "auto",
          }}
        >
          <p
            style={{
              fontFamily:    "var(--font-mono)",
              fontSize:      9.5,
              letterSpacing: "0.1em",
              color:         "#5C5648",
              textTransform: "uppercase",
              margin:        "0 0 16px",
            }}
          >
            52-week calendar
          </p>
          <StreakCalendar sessions={sessions} dailyGoal={DAILY_GOAL} />
        </div>
      </Section>

      {/* ── Reader engagement ────────────────────────────────────────────────── */}
      <Section label="Reader Engagement" style={{ marginTop: 40 }}>
        <div
          style={{
            background:   "#14110F",
            border:       "1px solid #262220",
            borderRadius: 10,
            padding:      "20px 24px",
          }}
        >
          <p
            style={{
              fontFamily:    "var(--font-mono)",
              fontSize:      9.5,
              letterSpacing: "0.1em",
              color:         "#5C5648",
              textTransform: "uppercase",
              margin:        "0 0 20px",
            }}
          >
            {totals ? `★ ${totals.bookmarks} bookmarks · ✦ ${totals.highlights} highlights · ✉ ${totals.comments} comments · ◉ votes`
              : "All documents · ★ bookmarks · ✦ highlights · ✉ comments · ◉ votes"}
          </p>
          <EngagementTable documents={engagementDocs} />
        </div>
      </Section>
    </div>
  );
}

// ── Constants ─────────────────────────────────────────────────────────────────

const DAILY_GOAL = 500;

// ── Layout helpers ────────────────────────────────────────────────────────────

function Section({
  label,
  children,
  style,
}: {
  label:    string;
  children: React.ReactNode;
  style?:   React.CSSProperties;
}) {
  return (
    <div style={style}>
      <p
        style={{
          fontFamily:    "var(--font-mono)",
          fontSize:      9.5,
          letterSpacing: "0.15em",
          textTransform: "uppercase",
          color:         "#5C5648",
          margin:        "0 0 14px",
        }}
      >
        {label}
      </p>
      {children}
    </div>
  );
}
