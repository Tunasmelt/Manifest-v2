"use client";

// ── StreakCalendar ─────────────────────────────────────────────────────────────
// GitHub-style 52-week contribution heatmap.
// Each column = one ISO week, each row = one day (Sun→Sat).
// Colour ramp: empty → partial → goal → over-goal.

type SessionDay = { session_date: string; words_added: number };

type Props = {
  sessions:   SessionDay[];
  dailyGoal?: number;
};

const DAILY_GOAL_DEFAULT = 500;

// Colour scale (dark-ink palette)
function dayColor(words: number, goal: number): string {
  if (words === 0)            return "#1C1815";
  if (words < goal * 0.25)   return "#3A2C1E";
  if (words < goal * 0.5)    return "#5C3D22";
  if (words < goal)          return "#8A5A2A";
  if (words < goal * 2)      return "#C4872A";
  return "#D4A24C";
}

const DAY_LABELS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const MONTH_ABBR = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

export function StreakCalendar({ sessions, dailyGoal = DAILY_GOAL_DEFAULT }: Props) {
  // Build a map: date-string → words
  const sessionMap = new Map<string, number>();
  for (const s of sessions) {
    sessionMap.set(s.session_date, s.words_added);
  }

  // Build a 52×7 grid.
  // We start from the Sunday that began the week 52 weeks ago.
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Find the last Sunday on or before today
  const todaySunday = new Date(today);
  todaySunday.setDate(today.getDate() - today.getDay());

  // Start = 52 weeks before todaySunday (inclusive)
  const start = new Date(todaySunday);
  start.setDate(start.getDate() - 51 * 7);

  // 52 columns (weeks), 7 rows (days)
  const COLS = 52;
  const grid: { date: Date; dateStr: string; words: number }[][] = [];
  const monthLabels: { col: number; label: string }[] = [];
  let lastMonth = -1;

  for (let col = 0; col < COLS; col++) {
    const week: { date: Date; dateStr: string; words: number }[] = [];
    for (let row = 0; row < 7; row++) {
      const d = new Date(start);
      d.setDate(start.getDate() + col * 7 + row);
      const y  = d.getFullYear();
      const m  = String(d.getMonth() + 1).padStart(2, "0");
      const dy = String(d.getDate()).padStart(2, "0");
      const dateStr = `${y}-${m}-${dy}`;
      const words   = sessionMap.get(dateStr) ?? 0;
      week.push({ date: d, dateStr, words });
    }
    grid.push(week);

    // Track month label for the first day of each column (Sunday)
    const firstDay = grid[col]?.[0]?.date;
    if (firstDay && firstDay.getMonth() !== lastMonth) {
      monthLabels.push({ col, label: MONTH_ABBR[firstDay.getMonth()] ?? "" });
      lastMonth = firstDay.getMonth();
    }
  }

  const todayStr = toLocalDateStr(today);
  const cellSize  = 11;
  const cellGap   = 2;
  const stride    = cellSize + cellGap;

  return (
    <div>
      {/* Month labels */}
      <div
        style={{
          position:   "relative",
          height:     18,
          marginLeft: 26,
          marginBottom: 2,
        }}
      >
        {monthLabels.map(({ col, label }) => (
          <span
            key={col}
            style={{
              position:  "absolute",
              left:      col * stride,
              fontFamily: "var(--font-mono)",
              fontSize:  9,
              color:     "#5C5648",
              letterSpacing: "0.06em",
              whiteSpace: "nowrap",
            }}
          >
            {label}
          </span>
        ))}
      </div>

      <div style={{ display: "flex", gap: 0, alignItems: "flex-start" }}>
        {/* Day-of-week labels */}
        <div
          style={{
            display:       "flex",
            flexDirection: "column",
            gap:           cellGap,
            marginRight:   4,
            marginTop:     0,
          }}
        >
          {DAY_LABELS.map((d, i) => (
            <div
              key={d}
              style={{
                width:      20,
                height:     cellSize,
                display:    "flex",
                alignItems: "center",
                justifyContent: "flex-end",
                fontFamily: "var(--font-mono)",
                fontSize:   8,
                color:      i % 2 === 1 ? "#5C5648" : "transparent", // alternate rows
                letterSpacing: "0.04em",
              }}
            >
              {d}
            </div>
          ))}
        </div>

        {/* Calendar grid */}
        <div style={{ display: "flex", gap: cellGap }}>
          {grid.map((week, col) => (
            <div key={col} style={{ display: "flex", flexDirection: "column", gap: cellGap }}>
              {week.map(({ date, dateStr, words }) => {
                const isToday   = dateStr === todayStr;
                const isFuture  = date > today;
                const color     = isFuture ? "transparent" : dayColor(words, dailyGoal);
                const tooltip   = isFuture
                  ? ""
                  : `${dateStr}: ${words.toLocaleString()} words`;

                return (
                  <div
                    key={dateStr}
                    title={tooltip}
                    style={{
                      width:        cellSize,
                      height:       cellSize,
                      borderRadius: 2,
                      backgroundColor: color,
                      border: isToday
                        ? "1.5px solid #D4A24C"
                        : isFuture
                        ? "1px solid #1C1815"
                        : "1px solid transparent",
                      cursor: words > 0 ? "default" : "default",
                      flexShrink: 0,
                    }}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Legend */}
      <div
        style={{
          display:    "flex",
          alignItems: "center",
          gap:        6,
          marginTop:  8,
          marginLeft: 26,
        }}
      >
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 9, color: "#5C5648" }}>Less</span>
        {[0, 0.15, 0.4, 0.75, 1.2].map((mult) => (
          <div
            key={mult}
            style={{
              width: cellSize, height: cellSize,
              borderRadius: 2,
              backgroundColor: dayColor(Math.round(mult * dailyGoal), dailyGoal),
              border: "1px solid transparent",
            }}
          />
        ))}
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 9, color: "#5C5648" }}>More</span>
      </div>
    </div>
  );
}

function toLocalDateStr(d: Date): string {
  const y  = d.getFullYear();
  const m  = String(d.getMonth() + 1).padStart(2, "0");
  const dy = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dy}`;
}
