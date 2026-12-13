"use client";

import { useEffect, useRef, useState } from "react";
import { planIndicator } from "@manifest/config/interaction";

/**
 * Turns "work is pending" into "show a loader": nothing for waits under 150 ms,
 * at least 400 ms on screen once shown, and `slow` after 8 s.
 */
export function useLoadingIndicator(pending: boolean): { visible: boolean; slow: boolean } {
  const pendingSince = useRef<number | null>(null);
  const shownAt = useRef<number | null>(null);
  const [state, setState] = useState({ visible: false, slow: false });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const now = Date.now();
    if (pending && pendingSince.current === null) pendingSince.current = now;
    if (!pending) pendingSince.current = null;
    const plan = planIndicator({ pending, pendingSince: pendingSince.current, shownAt: shownAt.current, now });
    if (plan.visible && shownAt.current === null) shownAt.current = now;
    if (!plan.visible) shownAt.current = null;
    setState((cur) => (cur.visible === plan.visible && cur.slow === plan.slow ? cur : { visible: plan.visible, slow: plan.slow }));
    if (plan.recheckInMs === null) return;
    const timer = setTimeout(() => setTick((n) => n + 1), plan.recheckInMs);
    return () => clearTimeout(timer);
  }, [pending, tick]);

  return state;
}
