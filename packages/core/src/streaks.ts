const DAY_MS = 86_400_000;

export function localDateKey(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    calendar: "gregory", numberingSystem: "latn", timeZone,
    year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const year = parts.find(part => part.type === "year")!.value.padStart(4, "0");
  const month = parts.find(part => part.type === "month")!.value;
  const day = parts.find(part => part.type === "day")!.value;
  return `${year}-${month}-${day}`;
}

function calendarDay(date: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  const instant = Date.parse(date + "T00:00:00Z");
  return Number.isFinite(instant) && new Date(instant).toISOString().slice(0, 10) === date
    ? instant / DAY_MS : NaN;
}

export function computeStreaks(sessions: { date: string; wordCount: number }[], today: string): { current: number; longest: number } {
  const days = new Set(sessions.filter(session => session.wordCount > 0)
    .map(session => calendarDay(session.date)).filter(Number.isFinite));
  const todayDay = calendarDay(today);
  let current = 0;
  let day = days.has(todayDay) ? todayDay : todayDay - 1;
  while (days.has(day--)) current++;

  let longest = 0;
  let run = 0;
  let previous = -Infinity;
  for (const day of [...days].sort((left, right) => left - right)) {
    run = day === previous + 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = day;
  }
  return { current, longest };
}
