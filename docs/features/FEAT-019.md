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
- The preview create screens show the author's documents with title, last update and page count. Offer a way to load more results. Mobile refreshes the list after returning from the editor. The Firebase production path stays in place, and the list uses the existing opt-in Neon settings.

## Running acceptance tests
- Use the disposable loopback Postgres database `manifest_feat019_test` on port 55417 with the `manifest_test` role and password. Vitest starts the Firebase Auth emulator.

## Issues

## Paths
- functions/neon/003-document-list.sql
- functions/neon/editor.ts
- packages/db/src/neon-editor.ts
- apps/web/app/(app)/create/page.tsx
- apps/mobile/app/(tabs)/create/index.tsx
- tests/acceptance/feat-019-neon-document-list.test.ts (planned)

## Open questions
- none
