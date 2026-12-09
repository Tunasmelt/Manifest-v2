# FEAT-023 — Delete documents in the Neon editor preview

## Intent
An author can permanently delete a private preview document and its pages from the preview document list.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-090 | Allow a signed-in owner to delete a private preview document | COMP-04 |
| REQ-091 | Remove the document and all its pages while preserving other documents and writing history | COMP-04 |
| REQ-092 | Confirm document deletion in the web and mobile preview lists | COMP-06 |

## Acceptance
- REQ-090.a: signed-out requests and other accounts cannot delete the document, and the owner can delete it and receive its ID
- REQ-091.a: after deletion the document disappears from the list, cannot be reopened, and leaves no page rows, while another document and historical writing totals remain intact
- REQ-092.a: web and mobile preview lists keep the document when deletion is canceled and remove only the chosen document after confirmation [review]

## Edge cases
- EC-1: deleting with an outdated document revision returns a conflict and keeps the document and its saved pages

## Agreed interfaces
- Send `{ kind: "deleteDocument", documentId: string, expectedUpdatedAt: string }` to POST /editor. Return `{ data: { id: string } }` on 200.
- Use existing Firebase identity and editor errors. Return 400 for malformed input, 401 for signed-out requests, 403 for another owner's document, 404 for an absent document and 409 for an outdated revision.
- Use the same document row lock as page edits and compare the revision after obtaining it. Delete the document and its pages atomically using the existing cascading foreign key. Keep the owner's profile and writing history. Apply migrations 001 through 003.
- Use an accessible delete action next to the target in each preview list. Require confirmation that names the document and explains permanent deletion. Remove it from the list only on success, and surface an error for stale revisions. Preserve pagination and the selected typography preset.
- Since FEAT-017 ISS-1 the Neon editor is the only editor, authenticated by Neon Auth. Publishing, shared documents and draft storage cleanup stay outside this slice.

## Running acceptance tests
- Use disposable loopback Postgres database `manifest_feat023_test` on port 55417 with the `manifest_test` role and password. Vitest uses the Firebase Auth emulator.

## Issues
Test-only reopen (ISS-99). FEAT-025 removes the Firebase emulator test foundation. Re-record the carried behaviour checks against local Postgres and locally signed Neon sessions. No product requirement changes.

## Neon (ADR-008, Phase 8 step 15)
- ISS-1 (Phase 8 step 15, FEAT-025): `feat-023-neon-delete-document.test.ts` is rewritten in place to sign sessions with a local EdDSA key and JWKS server through `createTokenVerifier` instead of the Firebase Auth emulator, keeping each test's file and name so they stay carried checks; it imports no Firebase package. No REQ's behaviour is broken, so no test is new and none fails at red; the ISS is recorded here rather than under Issues because a listed issue needs a test that fails at red.

## Paths
- functions/neon/editor.ts
- packages/db/src/neon-editor.ts
- apps/web/lib/actions/documents.ts
- apps/web/app/(app)/create/page.tsx
- apps/web/components/editor/DeletePreviewDocumentButton.tsx (planned)
- apps/mobile/app/(tabs)/create/index.tsx
- tests/acceptance/feat-023-neon-delete-document.test.ts (planned)

## Open questions
- none
