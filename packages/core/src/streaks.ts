export function localDateKey(_now: Date, _timeZone: string): string { return ""; }

export function computeStreaks(_sessions: { date: string; wordCount: number }[], _today: string): { current: number; longest: number } {
  return { current: 0, longest: 0 };
}
