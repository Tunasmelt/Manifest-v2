# FEAT-034 — Mobile publication controls

## Intent
Expose the existing author-only publication pipeline in the native editor, preserving pending writing and server authority.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-143 | Mobile authors manage private, draft and public states without losing edits | COMP-09 |
| REQ-144 | Mobile authors schedule and cancel publication using explicit local time | COMP-09 |

## Acceptance
- REQ-143.a: the mobile publication action flushes pending edits before sending the existing publication command; private to draft to public persists in real local Postgres, reopening shows the acknowledged state, and rollback/republication retains the original first-published timestamp
- REQ-143.b: device review exposes author publication controls from the native editor, shows current state, draft-link availability and first publication time, and retains writing across save/reopen and rollback; other users cannot manage publication [review]
- REQ-144.a: mobile date/time input converts the device's local wall time to an unambiguous future UTC instant, including date-boundary offsets; scheduling uses the existing API and persists a draft/schedule, cancellation retains a draft without a schedule, and local due delivery preserves publication history
- REQ-144.b: device review covers scheduling, cancellation, invalid dates/times, pending/failed saves and failed publication requests with truthful state and retained retry inputs; no duplicate action is submitted while busy [review]

## Edge cases
- EC-1: failed/conflicting/pending saves prevent publication RPCs and preserve the current publication and recoverable text; failed mutation requests propagate failure without reporting an acknowledged new state
- EC-2: invalid transitions and non-owner publication writes are rejected by the actual API without changing stored state; invalid calendar days, clock times, nonexistent local DST times and times at or before now are rejected before scheduling

## Agreed interfaces
- Reuse existing POST /editor publication, schedulePublish and cancelSchedule handlers. No SQL migration, new endpoint or server publication behavior change. Extend NeonEditorCommand/Results in packages/db/src/neon-editor.ts with those existing commands and export NeonPublication {contentState,draftToken,scheduledPublishAt,publishedAt}, using null for absent publication values. mobileNeonEditor's existing generic transport then supports these commands.
- apps/mobile/lib/publication.ts exports changeMobilePublication(command, {flush,send}), where command is the shared publication/schedule/cancel union, flush():Promise<boolean> is the existing editor savePending flow and send(command):Promise<NeonPublication> is the actual mobile transport. Await a successful flush before send; false or rejection must not send. Return only acknowledged results; do not optimistically mutate publication. This helper is native-runtime independent so tests can exercise the same orchestration through actual HTTP and Postgres.
- That module also exports publicationTime(date:string,time:string,now:number=Date.now()):string. Accept YYYY-MM-DD and HH:mm in the device's local timezone; verify calendar/clock components survive Date construction so invalid dates and skipped DST times cannot normalize silently. Require a future instant and return toISOString(). UI displays the device timezone and acknowledged schedule in local time. No date-picker dependency or UTC/local substring confusion. On a repeated DST hour the platform's earlier occurrence is used; preview the resulting instant/timezone before submitting.
- PublicationSheet is a native Modal using existing fonts, palette and touch-target conventions. Show current state, whether a draft link is available (only while draft with a token), first-published time and schedule. Draft-link copying/collaborator management remains FEAT-035. Offer valid state transitions from existing canTransition; private cannot jump directly to public. Private/draft may schedule, public must first roll back. Keep entered schedule values and prior acknowledged state on failure; present an accessible error and busy state; block duplicate submits while busy.
- Integrate the sheet into apps/mobile/app/editor/[id].tsx only for its existing owner boundary. Reuse savePending including text/title/preset/recovery/conflict handling; never replace it with a separate save controller or discard unsaved content to publish. Opening controls refreshes publication metadata through open without replacing local page/text buffers. Apply only returned publication fields on success, mapping nullable optional Document fields correctly. Modal input prevents further underlying typing while a publication action flushes. Keep the save indicator truthful.
- New acceptance uses dedicated loopback manifest_feat034_test, real existing migrations/handler, local signed sessions/JWKS and the shared requestNeonEditor HTTP transport. No mocked successful publication or source-string UI assertions. Each new mapped case must fail on assertions before implementation. Date conversion tests use real timezone handling and restore any temporary TZ setting.
- Review with a synthetic document/account in a separately named native review artifact; do not publish the owner's existing private writing. Reuse non-production review-feat-033 API/Auth endpoints if hosted checks are useful. Keep production and Firebase Spark unchanged. Record device, artifact hash, local versus hosted coverage and failure evidence explicitly.

## Paths
- packages/db/src/neon-editor.ts
- apps/mobile/lib/publication.ts
- apps/mobile/components/editor/PublicationSheet.tsx
- apps/mobile/app/editor/[id].tsx
- tests/acceptance/feat-034-mobile-publication.test.ts
- tests/unit/feat-034-publication.test.ts
- docs/reviews/feat-034/README.md

## Open questions
- none
