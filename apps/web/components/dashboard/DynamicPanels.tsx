"use client";

import dynamic from "next/dynamic";

// ── Dynamic imports (ssr: false) ───────────────────────────────────────────────
// These components call `new Date()` to determine "today" for calendar/chart
// rendering.  Disabling SSR ensures they run only in the browser where
// `new Date()` returns the user's local timezone — avoiding both incorrect
// streak counts and React hydration mismatches.
// `ssr: false` is only allowed inside a Client Component, hence this wrapper.

export const StatsStrip = dynamic(
  () => import("./StatsStrip").then((m) => m.StatsStrip),
  { ssr: false, loading: () => <StatsStripSkeleton /> }
);

export const WritingChart = dynamic(
  () => import("./WritingChart").then((m) => m.WritingChart),
  { ssr: false, loading: () => <ChartSkeleton /> }
);

export const StreakCalendar = dynamic(
  () => import("./StreakCalendar").then((m) => m.StreakCalendar),
  { ssr: false, loading: () => <CalendarSkeleton /> }
);

// ── Loading skeletons (shown while dynamic components hydrate) ─────────────────

function StatsStripSkeleton() {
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
      {[0, 1, 2, 3].map((i) => (
        <div key={i} style={{ background: "#14110F", padding: "18px 20px" }}>
          <div style={{ height: 8, width: 60, borderRadius: 3, background: "#262220", marginBottom: 10 }} />
          <div style={{ height: 26, width: 48, borderRadius: 4, background: "#262220" }} />
        </div>
      ))}
    </div>
  );
}

function ChartSkeleton() {
  return (
    <div style={{ height: 100, background: "#1C1815", borderRadius: 6 }} />
  );
}

function CalendarSkeleton() {
  return (
    <div style={{ height: 110, background: "#1C1815", borderRadius: 6 }} />
  );
}
