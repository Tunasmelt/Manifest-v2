# FEAT-016 — Recover unsaved mobile page text

## Intent
An author can reopen the mobile editor after an interrupted save, recover their page text, and retry syncing it through Firebase.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-068 | Retain unsaved mobile page text on the device, scoped to account and document | COMP-06 |
| REQ-069 | Restore compatible mobile drafts and sync through the existing Firebase revision check | COMP-06 |
| REQ-070 | Preserve conflicting mobile text for copying without overwriting Firebase | COMP-06 |

## Acceptance
- REQ-068.a: reopening device storage restores valid drafts for the same account and document only
- REQ-069.a: a restored draft with a matching revision saves through Firebase, preserves other blocks, and clears its draft on acknowledgement
- REQ-070.a: a stale draft stays in local storage with conflict status and its original revision cannot overwrite newer Firestore text

## Edge cases
- EC-1: text already committed before the app exited is recognized when the editor reopens

## Agreed interfaces
- `apps/mobile/lib/editor-drafts.ts` exposes asynchronous `readTextDrafts(storage, uid, documentId)` and `writeTextDrafts(storage, uid, documentId, drafts)`. A draft has `id`, `text` and `baseUpdatedAt`. Writes replace that scope; empty writes remove it; invalid records are ignored.
- `textDraftStatus(draft, page)` reports `saved` for matching text, `ready` for a matching revision, and `conflict` for stale or missing pages. `buildPageContent(content, text)` uses the existing mobile conversion and preserves other blocks.
- The editor uses AsyncStorage and loads scoped drafts after the signed-in user can open the document from Firebase. It restores edits to existing pages, retries compatible text on reopen or app resume, and exposes a retry action for failed saves. Conflicts stay available in the editor to copy and are never rebased automatically. Drafts for missing pages remain in storage.
- This slice covers the existing mobile plain-text editor. Offline navigation, title, layout and page structure changes are outside this slice.

## Issues
Test-only reopen (ISS-99). FEAT-025 removes the Firebase emulator test foundation. Re-record the carried behaviour checks against local Postgres and locally signed Neon sessions. No product requirement changes.

## Neon (ADR-008, Phase 8 step 7)
- Since FEAT-017 ISS-1 the mobile editor saves through `mobileNeonEditor`, with drafts scoped to `neon:` + user ID, so restored text syncs through the Neon editor's revision check (FEAT-017 REQ-073.a, REQ-073.b and EC-1 on Postgres). `apps/mobile/lib/editor-drafts.ts` needs no change.
- Run-checked 2026-12-05: the real draft helpers against the Neon editor (loopback Postgres, Neon Auth `main` token) restore a ready draft, save it, read a lost acknowledgement as saved, clear it, and get 409 with conflict status for a stale revision; mobile sync keeps a quote block.
- The frozen tests here still sync through `functions/src/documents.ts` on the Firebase emulators. A Neon rewrite would pass at red, so they stay as carried checks and FEAT-025 ports them to the Neon editor when it removes `functions/src`.
- ISS-1 (Phase 8 step 15, before FEAT-025): `feat-016-mobile-recovery.test.ts` is rewritten in place to sync restored text through the Neon editor (`open`, and `save` with `expectedUpdatedAt`, on loopback Postgres), keeping each test's file and name so they stay carried checks; it imports no Firebase or `functions/src`. A stale revision answers 409 `conflict`, the newer text and the quote block stay. No REQ's behaviour is broken; ISS-1 is recorded here rather than under Issues because a listed issue needs a test that fails at red.

## Paths
- apps/mobile/lib/editor-drafts.ts (planned)
- apps/mobile/app/editor/[id].tsx
- tests/acceptance/feat-016-mobile-recovery.test.ts (planned)

## Open questions
- none
