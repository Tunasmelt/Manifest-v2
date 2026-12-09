# FEAT-018 — Multiple pages in the Neon editor preview

## Intent
An author can add a page to a private preview document, edit it, and reopen the document with its pages in order.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-075 | Add a blank page after the current last page through the authorized editor API | COMP-04 |
| REQ-076 | Reopen all pages in order and maintain document totals when editing any page | COMP-04 |
| REQ-077 | Add and select a page in the web and mobile Neon editor previews | COMP-06 |

## Acceptance
- REQ-075.a: the owner can append a blank page and signed-out callers and other accounts are denied
- REQ-076.a: reopening returns pages in order and a save to the second page keeps the first page and document totals correct
- REQ-077.a: the web and mobile preview can add and select a new page [review]

## Edge cases
- EC-1: concurrent appends produce separate pages with consecutive positions

## Agreed interfaces
- Existing POST /editor command `{ kind: "append", documentId }` returns `{ data: Page }` on 200 and uses the existing auth and error envelope.
- Versioned migration `functions/neon/002-pages.sql` adds page positions, backfills FEAT-017 pages as position 0, and replaces the single-page constraint with uniqueness of document and position. Appending and saving lock the document consistently and keep stored page and word counts current.
- Keep append, open and save compatible with existing preview documents and clients. Page deletion, page reordering, title changes and publishing stay outside this slice. Since FEAT-017 ISS-1 the Neon editor is the only editor, authenticated by Neon Auth.

## Running acceptance tests
- Use PostgreSQL on loopback port 55417 with the disposable `manifest_feat018_test` database and the `manifest_test` role and password. The suite applies `001-editor.sql` and `002-pages.sql` and uses the Firebase Auth emulator started by Vitest.

## Issues
Test-only reopen (ISS-99). FEAT-025 removes the Firebase emulator test foundation. Re-record the carried behaviour checks against local Postgres and locally signed Neon sessions. No product requirement changes.

## Neon (ADR-008, Phase 8 step 15)
- ISS-1 (Phase 8 step 15, FEAT-025): `feat-018-neon-pages.test.ts` is rewritten in place to sign sessions with a local EdDSA key and JWKS server through `createTokenVerifier` instead of the Firebase Auth emulator, keeping each test's file and name so they stay carried checks; it imports no Firebase package. No REQ's behaviour is broken, so no test is new and none fails at red; the ISS is recorded here rather than under Issues because a listed issue needs a test that fails at red.

## Paths
- functions/neon/002-pages.sql
- functions/neon/editor.ts
- packages/db/src/neon-editor.ts
- apps/web/lib/actions/documents.ts
- apps/web/components/editor/EditorShell.tsx
- apps/web/components/editor/canvas/Canvas.tsx
- apps/web/components/editor/sidebar/PageSidebar.tsx
- apps/mobile/app/editor/[id].tsx
- tests/acceptance/feat-018-neon-pages.test.ts

## Open questions
- none
