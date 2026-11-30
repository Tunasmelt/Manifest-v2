# FEAT-013 — Writing sessions, streaks, studio and dashboard

## Intent
Authors see their writing rhythm and how readers respond, without counting by fetching every record.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-057 | Record words added per local date as a writing session | COMP-03 |
| REQ-058 | Compute current and longest streak from writing sessions on local dates | COMP-01 |
| REQ-059 | The studio groups an author's documents by content state, with scheduled drafts shown separately | COMP-03 |
| REQ-060 | The dashboard reads highlight, bookmark and comment counts from document counters | COMP-03 |
| REQ-061 | Web studio, dashboard and mobile home show these figures | COMP-06 |

## Acceptance
- REQ-057.a: two saves on the same date add up into one writing session
- REQ-058.a: sessions on three consecutive dates and a gap give a current streak of 3 and keep the longest
- REQ-059.a: the studio returns private, draft, scheduled and public groups with no document in two groups
- REQ-060.a: dashboard totals equal the sum of the author's document counters
- REQ-061.a: studio board, streak calendar and mobile home cards show real figures [review]

## Edge cases
- EC-1: a session near midnight counts on the user's local date, not UTC
- EC-2: an author with no documents gets zero totals, not an error

## Issues

## Paths
- packages/db/src/sessions.ts (planned)
- packages/db/src/studio.ts (planned)
- packages/core/src/streaks.ts (planned)
- apps/web/app/(app)/studio/page.tsx
- apps/web/app/(app)/dashboard/page.tsx
- apps/web/components/studio/StudioBoard.tsx
- apps/web/components/dashboard/StreakCalendar.tsx
- apps/mobile/app/(tabs)/home/index.tsx
- apps/mobile/components/home/StreakStrip.tsx
- tests/acceptance/feat-013-sessions-studio.test.ts (planned)

## Open questions
- none
