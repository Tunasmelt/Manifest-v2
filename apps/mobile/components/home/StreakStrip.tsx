import { View, Text } from "react-native";
import { Card } from "@manifest/ui";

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

// One line per day of the week, stable within the day.
const QUOTES = [
  "A word after a word after a word is power.",
  "The first draft is just you telling yourself the story.",
  "You can always edit a bad page. You can't edit a blank one.",
  "Start where you are. Use what you have. Do what you can.",
  "Every story starts with a single sentence.",
  "Write something your future self will thank you for.",
  "The secret to getting ahead is getting started.",
] as const;

const BAR_HEIGHT_MAX = 32; // px — tallest possible bar
const BAR_HEIGHT_MIN = 4;  // px — minimum visible nub so empty days show

function barHeight(intensity: number): number {
  if (intensity <= 0) return BAR_HEIGHT_MIN;
  return BAR_HEIGHT_MIN + (BAR_HEIGHT_MAX - BAR_HEIGHT_MIN) * Math.min(1, intensity);
}

/** Streak strip (DESIGN.md FEAT-013): 21 gold bars at varying opacity, today outlined. */
export function StreakStrip({ bars, streak, todayWords, goal }: Props) {
  const quote = QUOTES[new Date().getDay() % QUOTES.length] ?? QUOTES[0]!;
  const progressPct = goal > 0 ? Math.min(1, todayWords / goal) : 0;

  return (
    <View className="mx-5 mb-5">
      <Card>
        <View className="mb-4 flex-row items-end justify-between">
          <View>
            <Text className="font-mono text-[11px] uppercase tracking-[1.2px] text-content-muted">Writing streak</Text>
            <View className="mt-1 flex-row items-baseline gap-1.5">
              <Text className="font-display text-[34px] leading-[38px] text-gold">{streak}</Text>
              <Text className="font-sans text-[13px] text-content-muted">{streak === 1 ? "day" : "days"}</Text>
            </View>
          </View>
          <View className="items-end">
            <Text className="font-mono text-[11px] uppercase tracking-[1.2px] text-content-muted">Today</Text>
            <Text className="mt-1 font-sans-semibold text-[18px] text-content">
              {todayWords.toLocaleString()}
              <Text className="font-sans text-[12px] text-content-muted"> / {goal.toLocaleString()}</Text>
            </Text>
          </View>
        </View>

        <View
          className="mb-4 flex-row items-end gap-[3px]"
          style={{ height: BAR_HEIGHT_MAX + 6 }}
          accessibilityLabel={`Last ${bars.length} days of writing sessions`}
        >
          {bars.map((bar) => (
            <View key={bar.date} className="flex-1 items-center justify-end">
              <View
                className={`w-full rounded-[3px] ${bar.words > 0 ? "bg-gold" : "bg-raised"} ${bar.isToday ? "border-[1.5px] border-content" : ""}`}
                style={{
                  height: bar.isToday ? Math.max(barHeight(bar.intensity), 8) : barHeight(bar.intensity),
                  opacity: bar.words > 0 ? Math.max(0.3, Math.min(1, bar.intensity)) : 1,
                }}
              />
            </View>
          ))}
        </View>

        {goal > 0 && (
          <View className="mb-4">
            <View className="h-1 overflow-hidden rounded-pill bg-raised">
              <View className="h-full rounded-pill bg-gold" style={{ width: `${progressPct * 100}%` }} />
            </View>
            <Text className="mt-1.5 font-sans text-[12px] text-content-muted">{Math.round(progressPct * 100)}% of daily goal</Text>
          </View>
        )}

        <Text className="font-serif-italic text-[14px] leading-[21px] text-content-2" numberOfLines={2}>
          “{quote}”
        </Text>
      </Card>
    </View>
  );
}
