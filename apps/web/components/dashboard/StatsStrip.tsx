"use client";

// ── StatsStrip ─────────────────────────────────────────────────────────────────
// Computes writing streaks client-side so `new Date()` uses the user's local
// timezone, not the server's UTC clock.  Avoids both the wrong-date bug and
// SSR hydration mismatches.

type SessionDay = { session_date: string; words_added: number };

type Props = {
  sessions:      SessionDay[];
  publishedCount: number;
  totalDocs:     number;
};

// ── Streak helpers ─────────────────────────────────────────────────────────────

/** Returns YYYY-MM-DD in the browser's local timezone. */
function localDateStr(d: Date): string {
  const y  = d.getFullYear();
  const m  = String(d.getMonth() + 1).padStart(2, "0");
  const dy = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dy}`;
}

/**
 * Number of calendar days between two dates, DST-safe.
 * Uses Date.UTC so that a 23-hour or 25-hour day from DST shifts
 * doesn't round to the wrong integer.
 */
function calendarDaysBetween(a: Date, b: Date): number {
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round(Math.abs(utcB - utcA) / 86_400_000);
}

function computeStreaks(
  sessions: SessionDay[]
): { current: number; longest: number; totalWords: number } {
  const totalWords = sessions.reduce((acc, s) => acc + s.words_added, 0);

  if (sessions.length === 0) return { current: 0, longest: 0, totalWords: 0 };

  // Build a set of dates with any writing activity
  const dateSet = new Set(sessions.map((s) => s.session_date));

  // ── Current streak ───────────────────────────────────────────────────────────
  // Start from today; fall back to yesterday (streak not broken if user
  // hasn't written today yet but wrote every prior day).
  const today     = new Date();
  today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  let current = 0;
  const startFrom = dateSet.has(localDateStr(today)) ? today : yesterday;
  {
    const cursor = new Date(startFrom);
    while (dateSet.has(localDateStr(cursor))) {
      current++;
      cursor.setDate(cursor.getDate() - 1);
    }
  }

  // ── Longest streak ───────────────────────────────────────────────────────────
  // Walk sorted session dates; use calendarDaysBetween to avoid DST issues.
  const sortedSessions = [...sessions].sort((a, b) =>
    a.session_date.localeCompare(b.session_date)
  );

  let longest  = 0;
  let run      = 0;
  let prevDate: Date | null = null;

  for (const s of sortedSessions) {
    const d = new Date(s.session_date + "T00:00:00"); // local time parse
    if (prevDate) {
      const diff = calendarDaysBetween(prevDate, d);
      run = diff === 1 ? run + 1 : 1;
    } else {
      run = 1;
    }
    longest  = Math.max(longest, run);
    prevDate = d;
  }

  return { current, longest, totalWords };
}

function formatBigNum(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000)     return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString();
}

// ── Component ─────────────────────────────────────────────────────────────────

export function StatsStrip({ sessions, publishedCount, totalDocs }: Props) {
  const { current, longest, totalWords } = computeStreaks(sessions);

  return (
    <div
      style={{
        display:             "grid",
        gridTemplateColumns: "repeat(4, 1fr)",
        gap:                 1,
        background:          "#332C25",
        borderRadius:        10,
        overflow:            "hidden",
        marginBottom:        40,
      }}
    >
      <StatCard label="Current streak" value={`${current}d`}  accent={current > 0} />
      <StatCard label="Longest streak" value={`${longest}d`} />
      <StatCard label="Words written"  value={formatBigNum(totalWords)} />
      <StatCard label="Published"      value={`${publishedCount} / ${totalDocs}`} />
    </div>
  );
}

function StatCard({
  label,
  value,
  accent = false,
}: {
  label:   string;
  value:   string;
  accent?: boolean;
}) {
  return (
    <div style={{ background: "#14110F", padding: "18px 20px" }}>
      <p
        style={{
          fontFamily:    "var(--font-mono)",
          fontSize:      9,
          letterSpacing: "0.12em",
          textTransform: "uppercase",
          color:         "#5C5648",
          margin:        "0 0 6px",
        }}
      >
        {label}
      </p>
      <p
        style={{
          fontFamily: "var(--font-display)",
          fontStyle:  "italic",
          fontSize:   26,
          fontWeight: 400,
          color:      accent ? "#D4A24C" : "#F2EDE3",
          margin:     0,
          lineHeight: 1,
        }}
      >
        {value}
      </p>
    </div>
  );
}
