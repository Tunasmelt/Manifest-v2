// ─────────────────────────────────────────────────────────────────────────────
// Manifest interaction system: motion, loading and feedback rules shared by web
// and mobile. Extends the FEAT-026 motion tokens in ./tokens; docs/INTERACTION.md
// explains each value. Pure TypeScript: no React, no DOM, no React Native.
// ─────────────────────────────────────────────────────────────────────────────

import { motion } from './tokens';

export type Bezier = readonly [number, number, number, number];

/** Durations in ms. Reuses FEAT-026 values; UI motion stays at or under 300 ms. */
export const duration = {
  /** Keyboard-driven and 100+/day actions: no animation. */
  none: 0,
  /** Press-in feedback, colour on hover, checkbox tick. */
  press: motion.duration.fast,
  /** Tooltips, menus, fades, crossfades of labels. */
  base: motion.duration.base,
  /** Content state pill, toggles, segmented control thumb. */
  stateChange: motion.duration.stateChange,
  /** Bottom sheets, side panels, dialogs. */
  sheet: motion.duration.sheet,
  /** Reader page turn and reader chrome fade. */
  pageTurn: motion.duration.pageTurn,
  /** Exit is always faster than entry. */
  exit: 140,
} as const;

/** Easing curves (cubic-bezier control points). */
export const ease = {
  /** Moving between two on-screen states. */
  standard: motion.easing.standard,
  /** Entering: starts fast so the user sees an immediate response. */
  enter: motion.easing.enter,
  /** Leaving the screen. */
  exit: motion.easing.exit,
  /** Strong ease-out for presses, popovers and toasts. */
  out: [0.23, 1, 0.32, 1],
  /** Sheets and drawers (iOS-like). */
  drawer: [0.32, 0.72, 0, 1],
  /** Loops only: spinners, shimmer, indeterminate progress. */
  linear: [0, 0, 1, 1],
} as const satisfies Record<string, Bezier>;

export type EaseName = keyof typeof ease;

/** CSS form of an easing token, e.g. `cubic-bezier(0.2, 0, 0, 1)`. */
export function cssEase(name: EaseName): string {
  const [a, b, c, d] = ease[name];
  return name === 'linear' ? 'linear' : `cubic-bezier(${a}, ${b}, ${c}, ${d})`;
}

/** Pressable feedback: scale on press-in, released faster than pressed. */
export const press = {
  scale: 0.97,
  /** Small chips and icon buttons move less. */
  scaleSmall: 0.94,
  inMs: duration.press,
  outMs: duration.base,
} as const;

/** List entrance choreography. */
export const stagger = {
  stepMs: 40,
  /** Items beyond this index enter together with the last staggered one. */
  maxItems: 6,
  /** Whole sequence, including the item's own entry, stays under this. */
  budgetMs: 500,
  /** Entry offset in px; content rises into place, never from scale(0). */
  riseY: 6,
  enterMs: duration.base,
} as const;

/** Delay before item `index` starts entering. Capped so long lists never feel slow. */
export function staggerDelay(index: number): number {
  if (!Number.isInteger(index) || index < 0) throw new Error(`staggerDelay: invalid index ${index}`);
  return Math.min(index, stagger.maxItems - 1) * stagger.stepMs;
}

/** Loading indicator timing (docs/INTERACTION.md, Loading). */
export const loading = {
  /** Under this, show nothing: a flash of a loader is worse than none. */
  showAfterMs: 150,
  /** Once shown, keep the indicator at least this long to avoid flicker. */
  minVisibleMs: 400,
  /** After this, add "Still working…" copy and a way out. */
  slowAfterMs: 8000,
  skeletonCycleMs: 1600,
  spinnerCycleMs: 800,
  progressCycleMs: 1400,
  /** Content replacing a placeholder fades in over this. */
  revealMs: duration.base,
} as const;

export type IndicatorInput = {
  /** Whether work is in flight right now. */
  pending: boolean;
  /** When the current wait began (ms); null when not pending. */
  pendingSince: number | null;
  /** When the indicator became visible (ms); null while hidden. */
  shownAt: number | null;
  now: number;
};

export type IndicatorPlan = {
  visible: boolean;
  /** Pending longer than `loading.slowAfterMs`. */
  slow: boolean;
  /** Re-evaluate after this many ms; null when nothing will change by itself. */
  recheckInMs: number | null;
};

/**
 * Decides whether a loading indicator is visible. Short waits show nothing;
 * once shown, the indicator stays for `minVisibleMs` so it never flickers.
 */
export function planIndicator({ pending, pendingSince, shownAt, now }: IndicatorInput): IndicatorPlan {
  if (pending) {
    const since = pendingSince ?? now;
    const elapsed = Math.max(0, now - since);
    const slow = elapsed >= loading.slowAfterMs;
    if (shownAt !== null) {
      return { visible: true, slow, recheckInMs: slow ? null : loading.slowAfterMs - elapsed };
    }
    if (elapsed >= loading.showAfterMs) {
      return { visible: true, slow, recheckInMs: slow ? null : loading.slowAfterMs - elapsed };
    }
    return { visible: false, slow: false, recheckInMs: loading.showAfterMs - elapsed };
  }
  if (shownAt === null) return { visible: false, slow: false, recheckInMs: null };
  const held = Math.max(0, now - shownAt);
  if (held >= loading.minVisibleMs) return { visible: false, slow: false, recheckInMs: null };
  return { visible: true, slow: false, recheckInMs: loading.minVisibleMs - held };
}

/** Feedback timing and placement (docs/INTERACTION.md, Feedback). */
export const feedback = {
  /** Neutral or success toast without an action. */
  toastMs: motion.duration.toast,
  /** Toast that offers Undo or Retry stays longer. */
  toastWithActionMs: 6000,
  /** Errors stay until resolved or dismissed. */
  errorAutoDismiss: false,
  /** "Saved" stays readable this long before settling to its quiet state. */
  savedHoldMs: 1600,
  /** Toasts pause while the window or app is hidden. */
  pauseWhenHidden: true,
  /** Only one toast is on screen; a new one replaces the current one. */
  maxToasts: 1,
} as const;

/** Haptic intent per event, for platforms that support it. Never on scroll or keystrokes. */
export const haptics = {
  pressPrimary: 'light',
  toggle: 'selection',
  success: 'success',
  error: 'error',
  destructiveConfirm: 'warning',
} as const;

export type MotionKind = 'press' | 'fade' | 'slide' | 'scale' | 'stagger' | 'pageTurn' | 'loop' | 'shimmer';

/**
 * What an animation becomes when the user asks for reduced motion:
 * movement and scaling are dropped, opacity stays, essential progress stays.
 */
export function reducedMotion(kind: MotionKind): { kind: 'none' | 'fade' | 'static' | 'keep'; durationMs: number } {
  switch (kind) {
    case 'press':
    case 'scale':
    case 'stagger':
      return { kind: 'none', durationMs: 0 };
    case 'slide':
    case 'pageTurn':
    case 'fade':
      return { kind: 'fade', durationMs: duration.press };
    case 'shimmer':
      return { kind: 'static', durationMs: 0 };
    case 'loop':
      return { kind: 'keep', durationMs: loading.spinnerCycleMs * 2 };
  }
}
