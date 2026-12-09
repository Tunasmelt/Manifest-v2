# FEAT-019 — Private document list in the Neon editor preview

## Intent
An author can find and reopen their private Neon documents from the web and mobile previews.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-078 | List the signed-in author's private preview documents | COMP-04 |
| REQ-079 | Return documents in bounded pages ordered by most recent update | COMP-04 |
| REQ-080 | Open a document from the list in the web and mobile previews | COMP-06 |

## Acceptance
- REQ-078.a: a signed-in author sees their own documents and current page totals, other authors' documents are absent, and signed-out requests are denied
- REQ-079.a: the first response contains at most 20 documents, ordered by most recent update, and the cursor returns the remaining documents
- REQ-080.a: the web and mobile previews show a document list and reopen the selected document with its previously saved pages [review]

## Edge cases
- EC-1: documents with the same update time are listed exactly once across the cursor boundary

## Agreed interfaces
- Send `{ kind: "list", cursor?: { updatedAt: string, id: string } }` to POST /editor. The response is `{ data: { items: Document[], nextCursor: { updatedAt: string, id: string } | null } }`. Use the Firebase identity from the existing request authentication. Reject a malformed cursor through the existing invalid request envelope.
- Sort by `updated_at` descending and then by document ID descending. The cursor is exclusive and the query is limited to 20 rows plus one to detect more results. Add the corresponding owner and ordering index in `003-document-list.sql`.
- The preview create screens show the author's documents with title, last update and page count. Offer a way to load more results. Mobile refreshes the list after returning from the editor. Since FEAT-017 ISS-1 the Neon editor is the only editor, authenticated by Neon Auth.

## Running acceptance tests
- Use the disposable loopback Postgres database `manifest_feat019_test` on port 55417 with the `manifest_test` role and password. Vitest starts the Firebase Auth emulator.

## Issues
Test-only reopen (ISS-99). FEAT-025 removes the Firebase emulator test foundation. Re-record the carried behaviour checks against local Postgres and locally signed Neon sessions. No product requirement changes.

## Neon (ADR-008, Phase 8 step 15)
- ISS-1 (Phase 8 step 15, FEAT-025): `feat-019-neon-document-list.test.ts` is rewritten in place to sign sessions with a local EdDSA key and JWKS server through `createTokenVerifier` instead of the Firebase Auth emulator, keeping each test's file and name so they stay carried checks; it imports no Firebase package. No REQ's behaviour is broken, so no test is new and none fails at red; the ISS is recorded here rather than under Issues because a listed issue needs a test that fails at red.

## Paths
- functions/neon/003-document-list.sql
- functions/neon/editor.ts
- packages/db/src/neon-editor.ts
- apps/web/app/(app)/create/page.tsx
- apps/mobile/app/(tabs)/create/index.tsx
- tests/acceptance/feat-019-neon-document-list.test.ts (planned)

## Open questions
- none
