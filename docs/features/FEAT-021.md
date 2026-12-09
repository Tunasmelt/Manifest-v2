# FEAT-021 — Reorder pages in the Neon editor preview

## Intent
An author can change the order of existing pages in a private preview document and see that order after reopening it.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-084 | Allow a signed-in owner to reorder the pages in a private preview document | COMP-04 |
| REQ-085 | Persist page order while keeping page content, revisions and document totals intact | COMP-04 |
| REQ-086 | Move existing pages from the web and mobile editor previews | COMP-06 |

## Acceptance
- REQ-084.a: the owner can submit a new order and receives the reordered pages, while other accounts and signed-out requests are denied
- REQ-085.a: reopening returns the reordered pages with consecutive positions, intact page content and revisions, and unchanged document totals
- REQ-086.a: the web and mobile previews move a page and show the same order after reopening [review]

## Edge cases
- EC-1: a stale order that omits a newly appended page is rejected without moving or dropping any page

## Agreed interfaces
- Send `{ kind: "reorder", documentId: string, pageIds: string[] }` to POST /editor. Return `{ data: { pages: Page[] } }` on 200 in the requested order. Use the existing Firebase identity and editor error envelope.
- The list must be a complete permutation of the document's current page IDs. Reject malformed IDs, duplicates and empty arrays as invalid. Reject a well-formed list that differs from the current page set as a conflict. An identical order keeps its current update time.
- Serialize the reorder with page saves and appends using the existing document row lock. Update positions atomically under the existing uniqueness constraint, advance the document update time when order changes, and leave page revisions tied to content edits.
- Reuse the web sidebar's reorder flow and add accessible page movement controls in the mobile preview. Keep selection attached to the same page ID. Since FEAT-017 ISS-1 the Neon editor is the only editor, authenticated by Neon Auth. Page deletion and the production Firebase path stay outside this slice.

## Running acceptance tests
- Use the disposable loopback Postgres database `manifest_feat021_test` on port 55417 with the `manifest_test` role and password. Apply migrations 001 through 003. Vitest starts the Firebase Auth emulator.

## Issues
Test-only reopen (ISS-99). FEAT-025 removes the Firebase emulator test foundation. Re-record the carried behaviour checks against local Postgres and locally signed Neon sessions. No product requirement changes.

## Neon (ADR-008, Phase 8 step 15)
- ISS-1 (Phase 8 step 15, FEAT-025): `feat-021-neon-reorder.test.ts` is rewritten in place to sign sessions with a local EdDSA key and JWKS server through `createTokenVerifier` instead of the Firebase Auth emulator, keeping each test's file and name so they stay carried checks; it imports no Firebase package. No REQ's behaviour is broken, so no test is new and none fails at red; the ISS is recorded here rather than under Issues because a listed issue needs a test that fails at red.

## Paths
- functions/neon/editor.ts
- packages/db/src/neon-editor.ts
- apps/web/lib/actions/documents.ts
- apps/web/components/editor/EditorShell.tsx
- apps/web/components/editor/sidebar/PageSidebar.tsx
- apps/mobile/app/editor/[id].tsx
- tests/acceptance/feat-021-neon-reorder.test.ts (planned)

## Open questions
- none
