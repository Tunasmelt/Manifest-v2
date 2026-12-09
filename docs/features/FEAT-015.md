# FEAT-015 — Recover unsaved web page edits

## Intent
An author can recover unsaved page edits after reopening the editor in the same browser tab and sync them when Firebase is available.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-065 | Retain unsaved web page edits in the current tab, scoped to the signed-in account and document | COMP-06 |
| REQ-066 | Restore and sync compatible edits through the existing Firebase revision check | COMP-06 |
| REQ-067 | Show recovered edits and their sync status in the web editor | COMP-06 |

## Acceptance
- REQ-065.a: reopening with the same tab storage restores only that account and document's valid saved draft
- REQ-066.a: a recovered edit with a matching revision saves through Firebase and clears its local entry
- REQ-066.b: a recovered edit with a stale revision stays available and cannot overwrite newer Firebase text
- REQ-067.a: web editor recovery and reconnect save work against Firebase emulators [review]

## Edge cases
- EC-1: a Firebase write committed before reload is recognized by matching the saved content and is not repeated

## Agreed interfaces

- `apps/web/lib/editor-drafts.ts` exposes `readPageDrafts(storage, uid, documentId)` and `writePageDrafts(storage, uid, documentId, drafts)`. A page draft has `id`, `content` and `baseUpdatedAt`. Writes replace the current scoped list, empty writes remove it, and invalid stored entries are ignored. Tab session storage is the editor's local persistence.
- `pageDraftStatus(draft, serverPage)` returns `saved` for matching content, `ready` for a matching revision with differing content, and `conflict` for newer or missing server data. The editor sends only ready drafts and keeps stale edits available to copy.
- This slice covers existing page content in the web editor after an authenticated load. Offline navigation, title and layout metadata, and native editing are later work.

## Issues
Test-only reopen (ISS-99). FEAT-025 removes the Firebase emulator test foundation. Re-record the carried behaviour checks against local Postgres and locally signed Neon sessions. No product requirement changes.

## Neon (ADR-008, Phase 8 step 7)
- Since FEAT-017 ISS-1 the web editor saves through the Neon editor, so recovered drafts replay through its revision check (`save` with `expectedUpdatedAt`: a match saves, a stale revision gets 409 and the draft stays; FEAT-017 REQ-073.a, REQ-073.b and EC-1 cover the server side on Postgres). `apps/web/hooks/use-autosave.ts` and `apps/web/lib/editor-drafts.ts` need no change.
- Run-checked 2026-12-05: the real draft helpers against the Neon editor (loopback Postgres, Neon Auth `main` token) restore a ready draft, save it, read a lost acknowledgement as saved, clear it, and get 409 with conflict status for a stale revision; mobile sync keeps a quote block.
- The frozen tests here still replay through `functions/src/documents.ts` on the Firebase emulators. A Neon rewrite would pass at red, so they stay as carried checks and FEAT-025 ports them to the Neon editor when it removes `functions/src`.
- ISS-1 (Phase 8 step 15, before FEAT-025): `feat-015-page-recovery.test.ts` is rewritten in place to replay drafts through the Neon editor (`open`, and `save` with `expectedUpdatedAt`, on loopback Postgres), keeping each test's file and name so they stay carried checks; it imports no Firebase or `functions/src`. A stale revision answers 409 `conflict` and the newer text stays. No REQ's behaviour is broken; ISS-1 is recorded here rather than under Issues because a listed issue needs a test that fails at red.

## Paths
- apps/web/lib/editor-drafts.ts (planned)
- apps/web/hooks/use-autosave.ts
- apps/web/app/(editor)/editor/[id]/page.tsx
- apps/web/components/editor/EditorShell.tsx
- apps/web/components/editor/SaveIndicator.tsx
- packages/db/src/stores/editor-store.ts
- tests/acceptance/feat-015-page-recovery.test.ts (planned)

## Open questions
- none
