import { expect, it } from "vitest";
import { computeStreaks, localDateKey } from "../../packages/core/src/streaks";

it("counts local calendar dates across a daylight-saving clock change", () => {
  const sessions = ["2026-03-07T23:45:00-05:00", "2026-03-08T23:15:00-04:00", "2026-03-09T23:45:00-04:00"]
    .map(instant => ({ date: localDateKey(new Date(instant), "America/New_York"), wordCount: 1 }));
  expect(sessions.map(session => session.date)).toEqual(["2026-03-07", "2026-03-08", "2026-03-09"]);
  expect(computeStreaks(sessions, "2026-03-10")).toEqual({ current: 3, longest: 3 });
});
