# FEAT-007 — Publish pipeline

## Intent
An author moves a document private → draft → public, can roll back at any time, and can schedule a publish that happens with no app open.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-027 | Change a document's content state only through allowed transitions | COMP-03 |
| REQ-028 | Publish scheduled drafts automatically within 60 seconds of their time | COMP-04 |
| REQ-029 | Cancel a scheduled publish, leaving a plain draft | COMP-03 |
| REQ-030 | Set a published time on first publish and keep it after rollback | COMP-04 |

## Acceptance
- REQ-027.a: draft→public succeeds; private→public fails with invalid
- REQ-027.b: public→draft and draft→private succeed and the document disappears from public reads
- REQ-028.a: running the scheduled-publish function after a draft's time makes it public; drafts with later times stay drafts
- REQ-029.a: cancelling clears the scheduled time and the document stays a draft
- REQ-030.a: a document published, rolled back and republished keeps its first published time
- REQ-030.b: the state toggle, schedule picker and rollback in the web editor behave as described [review]

## Edge cases
- EC-1: a document rolled back to private before its scheduled time is not published
- EC-2: the scheduled-publish function publishing the same document twice does not change its published time

## Issues
Test-only reopen (ISS-99). FEAT-025 removes the Firebase emulator test foundation. Re-record the carried behaviour checks against local Postgres and locally signed Neon sessions. No product requirement changes.
- ISS-1: ADR-008 moves documents to Postgres and runs scheduled publish on a Neon schedule trigger, but publication still lives in `functions/src/publish.ts` on Firestore, the Neon editor treats every document as private, and the web editor hides publishing. Broken by the reopen: REQ-027, REQ-028, REQ-029, REQ-030. The Firebase tests in `tests/acceptance/feat-007-publish.test.ts` stay as carried checks of `functions/src/publish.ts` until FEAT-025 removes it.

## Agreed interfaces

- `functions/src/publish.ts` exposes `transitionDocument(db, uid, id, nextState, now?)`, `scheduleDocumentPublish(db, uid, id, publishAt, now?)`, and `cancelDocumentPublish(db, uid, id, now?)`. An optional `now` is a Date, `publishAt` is an ISO timestamp, and errors are `DbError`. Only the author can change publication. Each operation returns `{ contentState, draftToken, scheduledPublishAt, publishedAt }` with absent values returned as null.
- Scheduling a private document moves it to draft in the same transaction, matching the current editor flow. Scheduling rejects public documents and times at or before the current time. Cancellation leaves the document a draft. State changes clear the schedule. The first public transition sets `publishedAt`, and later transitions preserve it.
- `publishScheduledDocuments(db, now?)` returns the count of due drafts published. It rechecks state and due time inside the write transaction. Scheduled timestamps are stored in UTC, and the cutoff includes timestamps equal to `now`. The production handler runs every minute once deployed. Local verification invokes the handler explicitly while the live Firebase project stays on Spark.

## Neon contract (ADR-008, Phase 8 step 8)
- `functions/neon/005-publish.sql` adds to `manifest_editor.documents`: `content_state` (text, not null, default `private`, one of private, draft, public), `draft_token` (uuid), `scheduled_publish_at` and `published_at` (timestamptz(3)), and `mood` (text). A check allows `scheduled_publish_at` only on drafts. A partial index on `scheduled_publish_at` covers scheduled drafts. Existing documents become private.
- `functions/neon/publish.ts` exposes `transitionDocument(pool, uid, id, nextState, now?, mood?)`, `scheduleDocumentPublish(pool, uid, id, publishAt, now?)`, `cancelDocumentPublish(pool, uid, id, now?)` and `publishScheduledDocuments(pool, now?)`, with the same rules and the same `Publication` result (`{ contentState, draftToken, scheduledPublishAt, publishedAt }`, absent values null) as the Firebase agreed interfaces above. `pool` is a `pg` Pool from `createEditorPool`; errors are `DbError`. Only the owner (`documentAccess(..).manage`) changes publication. Each change locks the document row, and bumps `updated_at` to the later of `now` and the previous value plus 1 ms. `mood` is accepted only with `nextState` public and must pass `isMood`; null clears it.
- `publishScheduledDocuments` publishes every draft whose `scheduled_publish_at` is at or before `now`, rechecking state and time on the locked row, and returns the count. Running it again publishes nothing and keeps `published_at` (EC-2).
- The Neon editor (`POST /editor`) adds commands `{ kind: "publication", documentId, nextState, mood? }`, `{ kind: "schedulePublish", documentId, publishAt }` and `{ kind: "cancelSchedule", documentId }`, each answering `{ data: Publication }`. Its documents carry their stored `contentState`, `scheduledPublishAt`, `publishedAt` and `mood`; `draftToken` only for the owner. Access uses the stored content state, so a signed-in non-owner can `open` a public document and gets 403 once it is rolled back (REQ-027.b); signed-out reads arrive with the reader in FEAT-009.
- `createScheduledPublishHandler(pool)` in `functions/neon/publish.ts` answers any request with `{ data: { published } }`; `functions/neon/publish-entry.ts` serves it as the Neon Function `publish`. `neon.ts` declares that function and a schedule trigger running it every minute (`* * * * *`), which keeps REQ-028 within 60 seconds. Publishing due drafts is idempotent, so the endpoint needs no caller check.
- The web publish actions (`apps/web/lib/actions/publish.ts`, the state route) send these commands through `webNeonEditor` and import no Firebase module. `EditorShell` shows the publish controls (state toggle, schedule picker, rollback) with the publication from `open`.
- Run-checked 2026-12-05: two Neon Auth `main` users against the bundled editor (loopback Postgres) and the bundled `publish` entry. Private to public refused; draft to public with mood; a reader opens the public document without its draft token, cannot save or roll back, and gets 403 after rollback; a scheduled draft stays a draft before its time, the publish function makes it public after it, keeps the first published time, and a rerun publishes nothing; cancel leaves a plain draft (13/13). `neon.ts` passes the `@neon/config` schema. REQ-030.b still needs a browser review of the web controls.
- Deployed 2026-12-05: editor migrations 001 to 005 applied to Neon `main` (it had no `manifest_editor` schema), then `neon deploy` added the `publish` function and the `publisheveryminute` trigger. The function URL answers `{ data: { published: 0 } }`. Live check: a draft scheduled on `main` through the editor became public with no local publish call, 56.5 s after its time, schedule cleared. The trigger fires at the top of each minute, so the margin under 60 s depends on scheduled times; a cold start could exceed it.

- ISS-2 (Phase 8 step 15, FEAT-025): `feat-007-publish.test.ts` (Firebase) is deleted: `feat-007-neon-publish.test.ts` covers every REQ and edge case. `feat-007-neon-publish.test.ts` is rewritten in place to sign sessions with a local EdDSA key and JWKS server through `createTokenVerifier` instead of the Firebase Auth emulator, keeping each test's file and name so they stay carried checks; it imports no Firebase package. No REQ's behaviour is broken, so no test is new and none fails at red; the ISS is recorded here rather than under Issues because a listed issue needs a test that fails at red.

## Paths
- functions/neon/005-publish.sql
- functions/neon/publish.ts
- functions/neon/publish-entry.ts
- functions/neon/editor.ts
- neon.ts
- apps/web/lib/server/neon-editor.ts
- apps/web/components/editor/MoodPicker.tsx
- tests/acceptance/feat-007-neon-publish.test.ts
- packages/db/src/publish.ts (planned)
- functions/src/publish.ts (planned)
- apps/web/lib/actions/publish.ts
- apps/web/app/api/documents/[id]/state/route.ts
- apps/web/components/editor/ContentStateToggle.tsx
- apps/web/components/editor/SchedulePublishButton.tsx
- apps/web/components/editor/PublishModal.tsx
- packages/db/package.json
- packages/types/src/document.ts
- apps/web/components/editor/EditorShell.tsx
- apps/mobile/app/editor/[id].tsx
- apps/web/app/(editor)/editor/[id]/page.tsx

## Open questions
- none
