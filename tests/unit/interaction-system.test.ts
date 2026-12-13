import { describe, expect, it } from "vitest";
import { motion } from "../../packages/config/tokens";
import {
  cssEase,
  duration,
  ease,
  feedback,
  loading,
  planIndicator,
  press,
  reducedMotion,
  stagger,
  staggerDelay,
} from "../../packages/config/interaction";

describe("motion tokens", () => {
  it("keeps UI motion at or under 300 ms and exits faster than entries", () => {
    for (const ms of Object.values(duration)) expect(ms).toBeLessThanOrEqual(300);
    expect(duration.exit).toBeLessThan(duration.base);
    expect(duration.pageTurn).toBe(motion.duration.pageTurn);
  });

  it("formats easing for CSS", () => {
    expect(cssEase("standard")).toBe("cubic-bezier(0.2, 0, 0, 1)");
    expect(cssEase("linear")).toBe("linear");
    for (const curve of Object.values(ease)) expect(curve).toHaveLength(4);
  });

  it("presses subtly and releases slower than it presses", () => {
    expect(press.scale).toBeGreaterThanOrEqual(0.94);
    expect(press.scale).toBeLessThan(1);
    expect(press.outMs).toBeGreaterThan(press.inMs);
  });
});

describe("stagger", () => {
  it("steps by 40 ms and caps long lists", () => {
    expect(staggerDelay(0)).toBe(0);
    expect(staggerDelay(2)).toBe(80);
    expect(staggerDelay(50)).toBe(staggerDelay(stagger.maxItems - 1));
  });

  it("finishes the whole sequence within the budget", () => {
    expect(staggerDelay(stagger.maxItems - 1) + stagger.enterMs).toBeLessThanOrEqual(stagger.budgetMs);
  });

  it("rejects invalid indexes", () => {
    expect(() => staggerDelay(-1)).toThrow();
    expect(() => staggerDelay(1.5)).toThrow();
  });
});

describe("planIndicator", () => {
  const start = 1_000;

  it("shows nothing for a short wait and asks to recheck at the threshold", () => {
    expect(planIndicator({ pending: true, pendingSince: start, shownAt: null, now: start + 50 })).toEqual({
      visible: false,
      slow: false,
      recheckInMs: loading.showAfterMs - 50,
    });
  });

  it("shows the indicator once the wait passes the threshold", () => {
    const plan = planIndicator({ pending: true, pendingSince: start, shownAt: null, now: start + loading.showAfterMs });
    expect(plan.visible).toBe(true);
    expect(plan.slow).toBe(false);
  });

  it("holds a shown indicator for the minimum time after work ends", () => {
    const shownAt = start + 200;
    expect(planIndicator({ pending: false, pendingSince: null, shownAt, now: shownAt + 100 })).toEqual({
      visible: true,
      slow: false,
      recheckInMs: loading.minVisibleMs - 100,
    });
    expect(planIndicator({ pending: false, pendingSince: null, shownAt, now: shownAt + loading.minVisibleMs }).visible).toBe(false);
  });

  it("never shows an indicator for work that finished before the threshold", () => {
    expect(planIndicator({ pending: false, pendingSince: null, shownAt: null, now: start })).toEqual({
      visible: false,
      slow: false,
      recheckInMs: null,
    });
  });

  it("marks long waits as slow", () => {
    const plan = planIndicator({ pending: true, pendingSince: start, shownAt: start + 150, now: start + loading.slowAfterMs });
    expect(plan).toEqual({ visible: true, slow: true, recheckInMs: null });
  });

  it("treats a clock that runs backwards as no elapsed time", () => {
    expect(planIndicator({ pending: true, pendingSince: start, shownAt: null, now: start - 10 }).visible).toBe(false);
  });
});

describe("reduced motion", () => {
  it("drops movement, keeps fades and essential progress", () => {
    expect(reducedMotion("press").kind).toBe("none");
    expect(reducedMotion("slide")).toEqual({ kind: "fade", durationMs: duration.press });
    expect(reducedMotion("pageTurn").kind).toBe("fade");
    expect(reducedMotion("shimmer").kind).toBe("static");
    expect(reducedMotion("loop").kind).toBe("keep");
  });
});

describe("feedback", () => {
  it("keeps actionable toasts longer and errors until dismissed", () => {
    expect(feedback.toastWithActionMs).toBeGreaterThan(feedback.toastMs);
    expect(feedback.errorAutoDismiss).toBe(false);
  });
});
