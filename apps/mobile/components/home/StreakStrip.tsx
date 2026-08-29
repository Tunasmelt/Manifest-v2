import { View, Text } from "react-native";

export type BarDay = {
  date:      string;  // YYYY-MM-DD
  words:     number;  // words_added that day
  isToday:   boolean;
  intensity: number;  // 0–1, words / DAILY_GOAL
};

type Props = {
  bars:        BarDay[];   // exactly 21 entries, oldest first
  streak:      number;     // current consecutive-day streak
  todayWords:  number;     // words written today
  goal:        number;     // daily goal (words)
};

// Motivational quotes — one per day-of-week, consistent within the day
const QUOTES = [
  "A word after a word after a word is power.",
  "The first draft is just you telling yourself the story.",
  "You can always edit a bad page. You can't edit a blank one.",
  "Start where you are. Use what you have. Do what you can.",
  "Every story starts with a single sentence.",
  "Write something your future self will thank you for.",
  "The secret to getting ahead is getting started.",
] as const;

const BAR_HEIGHT_MAX = 28; // px — tallest possible bar
const BAR_HEIGHT_MIN = 3;  // px — minimum visible nub so empty days show

function barHeight(intensity: number): number {
  if (intensity <= 0) return BAR_HEIGHT_MIN;
  return BAR_HEIGHT_MIN + (BAR_HEIGHT_MAX - BAR_HEIGHT_MIN) * Math.min(1, intensity);
}

export function StreakStrip({ bars, streak, todayWords, goal }: Props) {
  const quote = QUOTES[new Date().getDay() % QUOTES.length] ?? QUOTES[0]!;

  const progressPct = goal > 0 ? Math.min(1, todayWords / goal) : 0;

  return (
    <View
      style={{
        marginHorizontal: 20,
        marginBottom:     20,
        backgroundColor:  "#1C1815",
        borderRadius:     16,
        borderWidth:      0.5,
        borderColor:      "#332C25",
        padding:          16,
      }}
    >
      {/* ── Header row ────────────────────────────────────────────────────── */}
      <View
        style={{
          flexDirection:  "row",
          alignItems:     "center",
          justifyContent: "space-between",
          marginBottom:   14,
        }}
      >
        <View>
          <Text
            style={{
              fontSize:      10,
              fontWeight:    "600",
              color:         "#5C5648",
              letterSpacing: 1.2,
              textTransform: "uppercase",
              fontFamily:    "monospace",
            }}
          >
            Writing streak
          </Text>
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4, marginTop: 3 }}>
            <Text style={{ fontSize: 26, fontWeight: "700", color: "#D4A24C", lineHeight: 30 }}>
              {streak}
            </Text>
            <Text style={{ fontSize: 12, color: "#8A8275" }}>
              {streak === 1 ? "day" : "days"}
            </Text>
          </View>
        </View>

        {/* Today's word count + goal */}
        <View style={{ alignItems: "flex-end" }}>
          <Text
            style={{
              fontSize:      10,
              color:         "#5C5648",
              letterSpacing: 0.8,
              textTransform: "uppercase",
              fontFamily:    "monospace",
            }}
          >
            Today
          </Text>
          <Text style={{ fontSize: 18, fontWeight: "600", color: "#C4BBA9", marginTop: 3 }}>
            {todayWords.toLocaleString()}
            <Text style={{ fontSize: 11, fontWeight: "400", color: "#5C5648" }}>
              {" "}/ {goal.toLocaleString()}
            </Text>
          </Text>
        </View>
      </View>

      {/* ── 21-day bar chart ──────────────────────────────────────────────── */}
      <View
        style={{
          flexDirection:  "row",
          alignItems:     "flex-end",
          gap:             3,
          height:          BAR_HEIGHT_MAX + 8, // room for today ring
          marginBottom:    10,
        }}
      >
        {bars.map((bar) => (
          <View
            key={bar.date}
            style={{
              flex:           1,
              alignItems:     "center",
              justifyContent: "flex-end",
            }}
          >
            <View
              style={{
                width:        "100%",
                height:       barHeight(bar.intensity),
                borderRadius: 3,
                backgroundColor: bar.words > 0 ? "#D4A24C" : "#2A231D",
                opacity:      bar.words > 0
                  ? Math.max(0.25, bar.intensity) // minimum visibility for wrote-something days
                  : 1,
                // Today: paper-colour outline ring
                ...(bar.isToday && {
                  borderWidth: 1.5,
                  borderColor: "#F2EDE3",
                  // Expand slightly so ring doesn't shrink bar visually
                  height: Math.max(barHeight(bar.intensity), 6),
                }),
              }}
            />
          </View>
        ))}
      </View>

      {/* ── Today's progress bar ─────────────────────────────────────────── */}
      {goal > 0 && (
        <View style={{ marginBottom: 12 }}>
          <View
            style={{
              height:          3,
              backgroundColor: "#2A231D",
              borderRadius:    99,
              overflow:        "hidden",
            }}
          >
            <View
              style={{
                width:           `${progressPct * 100}%`,
                height:          "100%",
                backgroundColor: "#D4A24C",
                borderRadius:    99,
              }}
            />
          </View>
          <Text style={{ fontSize: 10, color: "#5C5648", marginTop: 4 }}>
            {Math.round(progressPct * 100)}% of daily goal
          </Text>
        </View>
      )}

      {/* ── Motivational quote ───────────────────────────────────────────── */}
      <Text
        style={{
          fontSize:    12,
          color:       "#5C5648",
          fontStyle:   "italic",
          lineHeight:  17,
        }}
        numberOfLines={2}
      >
        &quot;{quote}&quot;
      </Text>
    </View>
  );
}
