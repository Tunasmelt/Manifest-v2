# Interaction system

Motion, loading and feedback rules for web and mobile. Extends the FEAT-026 tokens in `DESIGN.md`; values live in `packages/config/interaction.ts` (shared), `apps/web/app/globals.css` (`--mf-*`, `.mf-*`) and `packages/ui` (native). [Visual reference](design/interaction-reference.html).

## Principles
1. **Answer the hand.** Every press, toggle and submit changes something within 120 ms.
2. **Quiet by default.** Manifest is a reading and writing tool. Motion explains a change; it never decorates text people are reading or writing.
3. **Fast in, faster out.** Entries ease out; exits are shorter (140 ms) and ease in.
4. **Truthful status.** A loader means work is happening; "Saved" means the server confirmed it. No fake progress.
5. **Respect reduced motion.** Movement and scale go; opacity and essential progress stay.

## What never animates
| Case | Why |
|---|---|
| Keyboard-driven actions (`⌘K` palette open, shortcuts, editor typing, page arrows) | Used hundreds of times a day; animation reads as lag |
| Reader text, editor content and canvas blocks while editing | Motion competes with reading |
| Scrolling and scroll-linked effects | Platform owns it |
| Layout properties (`width`, `height`, `margin`, `top`) | Only `transform` and `opacity` animate |
| Focus rings | Must be instant |

## Tokens
| Token | Value | Use |
|---|---|---|
| `duration.press` | 120 ms | Press-in, colour on hover, checkbox tick |
| `duration.base` | 180 ms | Fades, menus, popovers, toasts, label crossfades, list entries |
| `duration.stateChange` | 200 ms | Content state pill, toggles, segmented thumb |
| `duration.sheet` | 280 ms | Sheets, side panels, dialogs |
| `duration.pageTurn` | 300 ms | Reader page turn, reader chrome, determinate progress fill |
| `duration.exit` | 140 ms | Anything leaving |
| `ease.out` | `cubic-bezier(0.23, 1, 0.32, 1)` | Press release, popovers, toasts, entries |
| `ease.enter` / `ease.exit` / `ease.standard` | FEAT-026 curves | Enter, leave, move between states |
| `ease.drawer` | `cubic-bezier(0.32, 0.72, 0, 1)` | Sheets and drawers |
| `ease.linear` | `linear` | Loops only (spinner, shimmer) |
| `press.scale` / `scaleSmall` | 0.97 / 0.94 | Buttons and cards / chips and icon buttons |
| `stagger.stepMs` | 40 ms, 6 items max | List entrances; whole sequence ≤ 500 ms |
| `stagger.riseY` | 6 px | Entry rise; never from `scale(0)` |

`ease-in` is never used for UI. Hover effects apply only under `(hover: hover) and (pointer: fine)`.

## Loading
Choose by what you know about the wait:

| Situation | Pattern | Component |
|---|---|---|
| Layout known (lists, cards, profile, studio columns) | Skeleton shaped like the content; sheen 1.6 s linear | web `Skeleton`, `SkeletonText`, `SkeletonCard`, `SkeletonList`; native `Skeleton`, `SkeletonCard` |
| Short action in a control (Save, Publish, Follow, Vote) | Button busy: label keeps its width, spinner overlays | web `Button busy`; native `Button loading` |
| Unknown, small area | Spinner, 16–18 px gold arc, 800 ms per turn | `Spinner` |
| Measurable (image upload, export) | Determinate bar, fill animates 300 ms | `ProgressBar value` |
| Route or page change | Indeterminate 2 px gold strip at the top, or the route skeleton | `ProgressBar` (no value), `(app)/loading.tsx` |
| Edits (autosave, highlights, votes, follows, bookmarks) | Optimistic: apply now, reconcile, roll back with an error toast and Retry | Save indicator, `toast` |

Timing (`planIndicator`, `useLoadingIndicator`):

| Wait | Behaviour |
|---|---|
| < 150 ms | Show nothing |
| ≥ 150 ms | Show the indicator; once shown keep it ≥ 400 ms (no flicker) |
| ≥ 8 s | `slow`: add "Still working…" and a way out (Cancel or Back) |
| Done | Content fades in over 180 ms (`.mf-reveal`, `FadeIn`); no layout shift; scroll position kept |

One indicator per region. Never a spinner inside a skeleton. Skeletons are `aria-hidden`; their container is a single `role="status"` labelled "Loading …".

## Feedback
| Event | Feedback | Where |
|---|---|---|
| Press | Scale 0.97 in 120 ms, release 180 ms `ease.out`; pressed colour | Every button, card, chip, row (`.mf-press`, `PressableScale`, `Button`) |
| Keyboard focus | 2 px gold outline, 2 px offset, `:focus-visible` only | Web (`.mf-focus`, `.mf-press`) |
| Autosave | Quiet mono status with a dot: Saving… (dot breathes) → Saved (paper-dim for 1.6 s, then muted) | Editor toolbar (`SaveIndicator`) |
| Save failed / offline / conflict | Gold text, persists until resolved; conflict keeps local edits | Editor toolbar |
| Reversible action (delete page, remove from collection, unfollow) | Do it, then toast with **Undo** for 6 s | `toast(msg, { action })`, `show(msg, tone, action)` |
| Irreversible action (delete document, delete account) | Confirmation sheet naming the object; danger fill; no toast undo | `Sheet` + danger `Button` |
| Success worth noting (published, scheduled, invite sent) | Toast 3.2 s; optional self-drawing check (`.mf-check`) | Toast |
| Error from an action | Toast `danger`, stays until dismissed; Retry when retryable | Toast |
| Invalid form submit | Inline error under the field; one 280 ms shake of the form; focus first invalid field | Forms (`.mf-shake`) |
| Content state change | Pill crossfades colour in 200 ms | `Badge` |

Toasts: one at a time, a new one replaces the current one; bottom centre on web, above the tab bar on mobile; enter 180 ms rising 12 px, leave 140 ms; timer pauses when the tab or app is hidden and while hovered; errors use `role="alert"`, others `role="status"`.

Haptics (mobile, when a haptics module is added): light on primary press, selection on toggles, success/error on results, warning before destructive confirm. Never on scroll or typing. `expo-haptics` is not installed; adding it needs approval.

## Reduced motion
| Motion | Becomes |
|---|---|
| Press scale, stagger, rise, shake | None |
| Slides, sheets, page turns, popover scale | Fade, 120 ms |
| Skeleton sheen / pulse | Static block |
| Spinner | Keeps turning at half speed (essential status) |
| Indeterminate progress | Breathes in place |
| Drawn check | Shown complete |

Web applies this in one `@media (prefers-reduced-motion: reduce)` block; native components read `useReduceMotion()`; shared code calls `reducedMotion(kind)`.

## Components
| Web (`apps/web/components/ui`) | Native (`@manifest/ui`) | Notes |
|---|---|---|
| `Button` (`busy`, `busyLabel`) | `Button` (`loading`) | Width-stable busy state, delayed spinner |
| `Spinner` | `Spinner` | Decorative unless `label` |
| `Skeleton`, `SkeletonText`, `SkeletonCard`, `SkeletonList` | `Skeleton`, `SkeletonCard` | |
| `ProgressBar` | `ProgressBar` | Value 0–1 or indeterminate |
| `Toaster` + `toast()`, `dismissToast()` | `ToastProvider` + `useToast()` | Actions, persistence, pause |
| `useLoadingIndicator` (`apps/web/hooks`) | `useLoadingIndicator` | Same `planIndicator` rules |
| `.mf-enter` with `--i` | `FadeIn index` | Staggered entry |
| `.mf-press` | `PressableScale` | |
| `SaveIndicator` | — | Mobile editor still to adopt |

## Adoption
New and touched screens use these components. Existing screens that still use ad hoc `transition` strings, `ActivityIndicator` or "Loading…" text move over when next edited; FEAT-041 (accessibility and device review) checks the result on devices.
