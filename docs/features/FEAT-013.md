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
- ISS-1: ADR-008 moves documents, pages, publication, reader activity and comments and polls to Postgres (FEAT-004, FEAT-005, FEAT-009, FEAT-011), and the Neon page save already records writing sessions in `manifest_editor.writing_sessions`, but the studio groups, dashboard totals and writing sessions are still read from Firestore through `functions/src/studio.ts`, `functions/src/sessions.ts` and the `authorHome` callable, so the web studio and dashboard and the mobile home and profile show nothing for documents written on Neon. Broken by the reopen: REQ-057, REQ-059, REQ-060, REQ-061. REQ-058 (`computeStreaks`) is unchanged. The Firebase tests in `tests/acceptance/feat-013-sessions-studio.test.ts` stay as carried checks until FEAT-025.

## Agreed interfaces

- The trusted page save records positive net word changes for the signed-in writer in `users/{uid}/sessions/{yyyy-MM-dd}` as `{ wordCount }`, in the same Firestore transaction as the page write. `savePageBlocks` accepts optional final `{ timeZone?: string, now?: Date }` after its existing callback. Web and mobile send the device IANA time zone, older clients default to UTC, and only trusted code can override the clock for tests. `listWritingSessions(db, uid)` returns chronological `{ date, wordCount }[]` from `functions/src/sessions.ts`.
- Shared `computeStreaks(sessions, today)` in `packages/core/src/streaks.ts` returns `{ current, longest }`. Count distinct dates with positive words. Current ends today or yesterday, and longest uses the session history. Use calendar dates across DST. `localDateKey(now, timeZone)` returns the Gregorian local date as YYYY-MM-DD.
- `readStudio(db, uid)` in `functions/src/studio.ts` returns `{ private, draft, scheduled, public }` arrays of the author's non-deleting documents in updated order. A draft with a schedule belongs only to scheduled. `readDashboard(db, uid)` returns `{ documents, totals }`, where totals are `{ highlights, bookmarks, comments }` and come from `highlightCount`, `bookmarkCount` and `commentCount` on the author's documents. Missing counters are zero. Keep highlight counts current through the trusted reader.
- Web Studio, dashboard and mobile Home use the Firebase data layer when enabled and retain legacy paths during the migration. Mobile Home only gets the signed-in author's own writing sessions and summaries.

## Neon contract (ADR-008, Phase 8 step 14)
- No new migration: writing sessions are `manifest_editor.writing_sessions` (001), highlight and bookmark counts come from `highlights` and `bookmarks` (007), comment and poll vote counts from `comments` and `poll_votes` (009), all by `count(*)` in SQL, never by fetching every record into the app (REQ-060).
- The Neon page save keeps recording positive net word changes for the signed-in writer on the local date of the command's `timeZone` (UTC when absent), adding to the day's row in the same transaction as the page write (REQ-057, EC-1).
- `functions/neon/studio.ts` exposes `listWritingSessions(pool, uid)` returning chronological `{ date, wordCount }[]`; `listStudioDocuments(pool, uid)` returning the author's documents newest `updatedAt` first in the editor's `Document` shape with `draftToken` for drafts and `highlightCount`, `bookmarkCount`, `commentCount` and `pollVoteCount`; `readStudio(pool, uid)` returning `{ private, draft, scheduled, public }` where a draft with `scheduledPublishAt` is only in `scheduled` (REQ-059); `readDashboard(pool, uid)` returning `{ documents, totals }` with totals `{ highlights, bookmarks, comments }` summed from those counts, zero for an author with no documents (EC-2); and `readAuthorHome(pool, uid)` returning `{ sessions, counts: { total, public }, archive }` with the `authorHome` rules (archive: documents created more than 7 days ago, newest first, at most 60, as `{ id, title, format, content_state, word_count, created_at }`). A null or empty `uid` fails `forbidden`. Another author's sessions and documents are never returned.
- The Neon editor serves `POST /editor` commands `{ kind: "studio" }`, `{ kind: "dashboard" }`, `{ kind: "sessions" }` and `{ kind: "home" }`, each answering `{ data }` for the signed-in caller (401 without a session).
- Clients: the web studio page (groups and draft links from `studio`), the web dashboard (`dashboard` and `sessions`), the mobile home (`home`, and the resurfaced document's first line through the editor's `open` command) and the mobile profile's own documents and writing figures (`studio` and `sessions`) use the web and mobile Neon editor clients and import no Firebase or `functions/src` for these.
- Run-checked 2026-12-06: three Neon Auth `main` users against the bundled editor (loopback Postgres) and the web app on Next dev. Two saves on the same local date make one 7-word session; the studio returns private, draft, scheduled and public groups with no document twice, the scheduled draft only in scheduled and the draft with its link token; after a highlight, two bookmarks and a comment by readers the dashboard totals and per-document counts match, another user's dashboard excludes the author's documents and an author with no documents gets zero totals; home gives 4 documents, 1 public, an archive of only the 10-day-old document and today's session; studio and home answer 401 signed out; web `/studio` and `/dashboard` redirect signed out to login (12/12). No migration: the tables are already on Neon `main`.

- ISS-2 (Phase 8 step 15, FEAT-025): `feat-013-sessions-studio.test.ts` is rewritten in place to keep only REQ-058.a (`computeStreaks`, pure), with no Firebase import; its other tests are dropped because `feat-013-neon-studio.test.ts` covers them. No REQ's behaviour is broken, so no test is new and none fails at red; the ISS is recorded here rather than under Issues because a listed issue needs a test that fails at red.

## Paths
- functions/neon/studio.ts
- functions/neon/editor.ts
- apps/web/lib/server/neon-editor.ts
- apps/mobile/lib/neon-editor.ts
- apps/mobile/app/(tabs)/profile/index.tsx
- tests/acceptance/feat-013-neon-studio.test.ts
- functions/src/sessions.ts
- functions/src/studio.ts
- functions/src/documents.ts
- functions/src/uploads.ts
- functions/src/reader.ts
- functions/src/counters.ts
- functions/src/index.ts
- packages/db/src/documents.ts
- packages/core/src/streaks.ts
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
- tests/acceptance/feat-013-sessions-studio.test.ts

## Open questions
- none
