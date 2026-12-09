import { expect, it } from "vitest";
import { computeStreaks } from "../../packages/core/src/streaks";

it("[REQ-058.a] a three-day current streak preserves the longest streak across the gap", () => {
  const sessions = [
    { date: "2026-03-09", wordCount: 10 },
    { date: "2026-03-01", wordCount: 10 },
    { date: "2026-03-02", wordCount: 10 },
    { date: "2026-03-03", wordCount: 10 },
    { date: "2026-03-04", wordCount: 10 },
    { date: "2026-03-07", wordCount: 10 },
    { date: "2026-03-08", wordCount: 10 },
    { date: "2026-03-08", wordCount: 5 },
    { date: "2026-03-10", wordCount: 0 },
  ];
  expect(computeStreaks(sessions, "2026-03-10")).toEqual({ current: 3, longest: 4 });
});
