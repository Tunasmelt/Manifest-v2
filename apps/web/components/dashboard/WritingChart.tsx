"use client";

// ── WritingChart ───────────────────────────────────────────────────────────────
// 21-day vertical bar chart.  Bar height = words / dailyGoal (capped at 2×
// for readability).  Today's bar is gold; all others are muted.

type SessionDay = { session_date: string; words_added: number };

type Props = {
  sessions:   SessionDay[];
  dailyGoal?: number;
};

const DAYS       = 21;
const GOAL_DEF   = 500;
const BAR_W      = 14;
const BAR_GAP    = 4;
const MAX_H      = 64; // px at 2× goal
const DAY_ABBR   = ["Su","Mo","Tu","We","Th","Fr","Sa"];

function toLocalDateStr(d: Date): string {
  const y  = d.getFullYear();
  const m  = String(d.getMonth() + 1).padStart(2, "0");
  const dy = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dy}`;
}

export function WritingChart({ sessions, dailyGoal = GOAL_DEF }: Props) {
  const safeGoal  = Math.max(1, dailyGoal);
  const sessionMap = new Map<string, number>();
  for (const s of sessions) sessionMap.set(s.session_date, s.words_added);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayStr = toLocalDateStr(today);

  const bars: { dateStr: string; dayLabel: string; words: number; isToday: boolean }[] = [];
  for (let i = DAYS - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const dateStr  = toLocalDateStr(d);
    const dayLabel = DAY_ABBR[d.getDay()] ?? "";
    const words    = sessionMap.get(dateStr) ?? 0;
    bars.push({ dateStr, dayLabel, words, isToday: dateStr === todayStr });
  }

  const hasAnyWords = bars.some((b) => b.words > 0);
  if (!hasAnyWords) {
    return (
      <div style={{ height: MAX_H + 24, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <p style={{ fontFamily: "var(--font-serif)", fontStyle: "italic", fontSize: 13, color: "#3A342C", margin: 0 }}>
          No writing sessions yet — start writing to see your activity.
        </p>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: BAR_GAP }}>
      {bars.map(({ dateStr, dayLabel, words, isToday }) => {
        const ratio  = Math.min(words / safeGoal, 2);
        const barH   = words > 0 ? Math.max(3, Math.round(ratio * (MAX_H / 2))) : 3;
        const atGoal = words >= dailyGoal;

        return (
          <div
            key={dateStr}
            title={`${dateStr}: ${words.toLocaleString()} words`}
            style={{
              display:       "flex",
              flexDirection: "column",
              alignItems:    "center",
              gap:           4,
            }}
          >
            {/* Word count label on hover — shown via title; static label only on today */}
            {isToday && words > 0 && (
              <span
                style={{
                  fontFamily:    "var(--font-mono)",
                  fontSize:      8,
                  color:         "#D4A24C",
                  letterSpacing: "0.04em",
                  marginBottom:  2,
                  whiteSpace:    "nowrap",
                }}
              >
                {words >= 1000 ? `${(words / 1000).toFixed(1)}k` : words}
              </span>
            )}

            {/* The bar */}
            <div
              style={{
                width:        BAR_W,
                height:       barH,
                borderRadius: "3px 3px 2px 2px",
                backgroundColor: isToday
                  ? (atGoal ? "#D4A24C" : "#8A5A2A")
                  : words > 0
                  ? (atGoal ? "#8A5A2A" : "#3A2C1E")
                  : "#1C1815",
                transition:   "height 0.4s ease",
                flexShrink:   0,
                alignSelf:    "flex-end",
              }}
            />

            {/* Goal line indicator — tiny dot above bar when exactly at goal */}
            {/* Day label */}
            <span
              style={{
                fontFamily:    "var(--font-mono)",
                fontSize:      8,
                color:         isToday ? "#D4A24C" : "#3A342C",
                letterSpacing: "0.04em",
                lineHeight:    1,
              }}
            >
              {dayLabel}
            </span>
          </div>
        );
      })}

      {/* Goal line — dashed, positioned at the "1× goal" height */}
      {/* (Implemented as a separate absolutely-positioned element inside the parent) */}
    </div>
  );
}
