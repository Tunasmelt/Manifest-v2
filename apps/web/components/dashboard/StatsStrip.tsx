"use client";

import { computeStreaks, localDateKey } from "@manifest/core";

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

function formatBigNum(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000)     return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString();
}

// ── Component ─────────────────────────────────────────────────────────────────

export function StatsStrip({ sessions, publishedCount, totalDocs }: Props) {
  const today = localDateKey(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone);
  const { current, longest } = computeStreaks(
    sessions.map(session => ({ date: session.session_date, wordCount: session.words_added })), today,
  );
  const totalWords = sessions.reduce((total, session) => total + session.words_added, 0);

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
