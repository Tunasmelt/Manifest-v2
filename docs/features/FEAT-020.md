# FEAT-020 — Rename private documents in the Neon editor preview

## Intent
An author can name a private preview document and recognise it when reopening the document list.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-081 | Change the title of a private preview document through the authorised editor API | COMP-04 |
| REQ-082 | Persist the title in the editor and document list while preserving existing pages | COMP-04 |
| REQ-083 | Edit the title from the web and mobile Neon editor previews | COMP-06 |

## Acceptance
- REQ-081.a: the owner can rename a document, surrounding whitespace is trimmed, a blank title becomes Untitled, a malformed title is denied, and other accounts and signed-out requests are denied
- REQ-082.a: reopening and listing show the new title and latest update while keeping page content, page revisions and document totals intact
- REQ-083.a: the web and mobile Neon previews save a title and show it when the author returns to the preview list and reopens the document [review]

## Edge cases
- EC-1: a rename and a concurrent page save preserve both changes and leave the correct document totals

## Agreed interfaces
- Send `{ kind: "rename", documentId: string, title: string }` to POST /editor. Return `{ data: Document }` on 200. Use the existing Firebase identity and editor error envelope. Reject missing or non-string titles. Trim whitespace and use Untitled for a blank title, as the Firebase editor does.
- Update the title and document update time under the same document row lock as page writes. A repeated normalised title keeps the current update time. The existing schema already stores titles. Page revisions remain independent of document metadata.
- Reuse the existing title controls and save feedback. Sending a preview title must use the Neon editor path. Typography, publishing and the production Firebase path retain their existing behaviour.

## Running acceptance tests
- Use the disposable loopback Postgres database `manifest_feat020_test` on port 55417 with the `manifest_test` role and password. Apply migrations 001 through 003. Vitest starts the Firebase Auth emulator.

## Issues
Test-only reopen (ISS-99). FEAT-025 removes the Firebase emulator test foundation. Re-record the carried behaviour checks against local Postgres and locally signed Neon sessions. No product requirement changes.

## Neon (ADR-008, Phase 8 step 15)
- ISS-1 (Phase 8 step 15, FEAT-025): `feat-020-neon-title.test.ts` is rewritten in place to sign sessions with a local EdDSA key and JWKS server through `createTokenVerifier` instead of the Firebase Auth emulator, keeping each test's file and name so they stay carried checks; it imports no Firebase package. No REQ's behaviour is broken, so no test is new and none fails at red; the ISS is recorded here rather than under Issues because a listed issue needs a test that fails at red.

## Paths
- functions/neon/editor.ts
- packages/db/src/neon-editor.ts
- apps/web/lib/actions/documents.ts
- apps/web/components/editor/EditorShell.tsx
- apps/mobile/app/editor/[id].tsx
- tests/acceptance/feat-020-neon-title.test.ts (planned)

## Open questions
- none
