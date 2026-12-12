# FEAT-026 — Design system and mobile restyle

## Intent
Turn DESIGN.md into design tokens in `packages/config` and shared native primitives in `packages/ui`, then restyle the mobile app screens with them. Presentation only: screen data access, API calls and `packages/db` stay unchanged (ADR-008 migrates the backend in a separate line of work).

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-120 | Provide design tokens for colour (dark and light UI palettes, five paper tones, content state colours), a type scale per typography preset, spacing, radius, elevation and motion | COMP-08 |
| REQ-121 | Every text colour token meets 4.5:1 contrast on each background it is paired with, including every paper tone | COMP-08 |
| REQ-122 | Provide native primitives built only on the tokens: Button, TextField, Card, ListRow, Sheet, SegmentedControl, Toast, EmptyState, Skeleton, Avatar, Badge | COMP-07 |
| REQ-123 | Restyle the mobile auth, onboarding, Home, Explore, Library, studio, editor preview and document list, reader and profile screens with the tokens and primitives, without changing their data access | COMP-09 |

## Acceptance
- REQ-120.a: the tokens module exports dark and light palettes with the same keys, all five paper tones, the four content state colours, a type scale for novel, journal and magazine with positive sizes and a reader body line height of 1.75, an increasing spacing scale, radius and elevation steps, and motion durations of 300 ms for page turns and reader controls, 200 ms for content state changes and 3500 ms of reader idle time
- REQ-121.a: every entry in the exported text pair list, every paper tone's text and muted text, and every content state's text over its background composited on the dark surface measure at least 4.5:1, computed with the WCAG 2.x relative luminance formula
- REQ-122.a: each listed primitive renders on Android with token colours and 44 px minimum touch targets [review]
- REQ-123.a: each listed screen renders on the Android emulator in the new style with its existing data [review]

## Edge cases
- EC-1: a colour given as `rgba(r,g,b,a)` is composited over the dark palette's `surface` before measuring contrast; a malformed colour string makes `contrastRatio` throw instead of returning a number

## Agreed interfaces
- `@manifest/config/tokens` exports `palette: { dark: Palette; light: Palette }` where `Palette` has string keys `bg, surface, surfaceRaised, border, borderStrong, text, textSecondary, textMuted, accent, accentText, onAccent, danger, dangerFill, onDanger, success, focus, scrim`.
- It exports `paperTones: Record<"cream" | "sepia" | "paper" | "night" | "truedark", { bg: string; text: string; textMuted: string; rule: string; accent: string; label: string }>` and `contentStateColors: Record<"private" | "draft" | "scheduled" | "public", { bg: string; text: string; label: string }>`.
- It exports `typeScale: Record<"novel" | "journal" | "magazine", Record<"display" | "title" | "heading" | "body" | "caption", { fontFamily: string; fontSize: number; lineHeight: number; letterSpacing: number }>>` with `lineHeight` in px; reader body uses `lineHeight / fontSize === 1.75`.
- It exports `space: readonly number[]`, `radius: Record<"sm" | "md" | "lg" | "xl" | "pill", number>`, `elevation: Record<"none" | "low" | "mid" | "high", { shadowOpacity: number; shadowRadius: number; elevation: number }>` and `motion: { duration: { fast: number; base: number; stateChange: number; pageTurn: number; readerChrome: number; readerIdle: number }; easing: Record<"standard" | "enter" | "exit", readonly [number, number, number, number]> }`.
- It exports `textPairs: ReadonlyArray<{ name: string; fg: string; bg: string }>` listing every text-on-background pair the UI uses (backgrounds are `#RRGGBB`), and `contrastRatio(fg: string, bg: string): number` accepting `#RRGGBB` and `rgba(r,g,b,a)`.
- `@manifest/ui` exports the REQ-122 primitives from `.native.tsx` files. Primitives use React Native styles from the tokens so they render without the app's Tailwind content scan.

## Running acceptance tests
- Pure module test: it reads no database data. Following ADR-008, the root Vitest global setup checks dedicated loopback Postgres; it no longer starts Firebase emulators.
- The merged token tests have regression evidence, but no recorded local Solo Harness red baseline. See [FEAT-030 reconciliation](../reviews/feat-030/README.md). Android primitive touch-target coverage and complete screen/iOS review remain FEAT-041 obligations; prior screenshots do not prove every acceptance line.

## Issues

## Paths
- packages/config/tokens.ts
- packages/config/theme.ts
- packages/config/tailwind.ts
- packages/config/package.json
- packages/ui/src/index.ts
- apps/mobile/tailwind.config.ts
- apps/mobile/app/_layout.tsx
- docs/DESIGN.md
- tests/acceptance/feat-026-design-tokens.test.ts

## Open questions
- none
