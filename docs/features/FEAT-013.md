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

## Agreed interfaces

- The trusted page save records positive net word changes for the signed-in writer in `users/{uid}/sessions/{yyyy-MM-dd}` as `{ wordCount }`, in the same Firestore transaction as the page write. `savePageBlocks` accepts optional final `{ timeZone?: string, now?: Date }` after its existing callback. Web and mobile send the device IANA time zone, older clients default to UTC, and only trusted code can override the clock for tests. `listWritingSessions(db, uid)` returns chronological `{ date, wordCount }[]` from `functions/src/sessions.ts`.
- Shared `computeStreaks(sessions, today)` in `packages/core/src/streaks.ts` returns `{ current, longest }`. Count distinct dates with positive words. Current ends today or yesterday, and longest uses the session history. Use calendar dates across DST. `localDateKey(now, timeZone)` returns the Gregorian local date as YYYY-MM-DD.
- `readStudio(db, uid)` in `functions/src/studio.ts` returns `{ private, draft, scheduled, public }` arrays of the author's non-deleting documents in updated order. A draft with a schedule belongs only to scheduled. `readDashboard(db, uid)` returns `{ documents, totals }`, where totals are `{ highlights, bookmarks, comments }` and come from `highlightCount`, `bookmarkCount` and `commentCount` on the author's documents. Missing counters are zero. Keep highlight counts current through the trusted reader.
- Web Studio, dashboard and mobile Home use the Firebase data layer when enabled and retain legacy paths during the migration. Mobile Home only gets the signed-in author's own writing sessions and summaries.

## Paths
- functions/src/sessions.ts (planned)
- functions/src/studio.ts (planned)
- functions/src/documents.ts
- functions/src/uploads.ts
- functions/src/reader.ts
- functions/src/counters.ts
- functions/src/index.ts
- packages/db/src/documents.ts
- packages/core/src/streaks.ts (planned)
- packages/core/src/index.ts
- packages/types/src/document.ts
- apps/web/lib/actions/documents.ts
- apps/web/hooks/use-autosave.ts
- apps/web/app/(app)/studio/page.tsx
- apps/web/app/(app)/dashboard/page.tsx
- apps/web/components/studio/StudioBoard.tsx
- apps/web/components/dashboard/StatsStrip.tsx
- apps/web/components/dashboard/StreakCalendar.tsx
- apps/mobile/app/editor/[id].tsx
- apps/mobile/app/(tabs)/home/index.tsx
- apps/mobile/components/home/StreakStrip.tsx
- tests/acceptance/feat-013-sessions-studio.test.ts (planned)

## Open questions
- none
