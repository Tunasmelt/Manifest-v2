# FEAT-022 — Delete pages in the Neon editor preview

## Intent
An author can delete an existing page from a private preview document and reopen the document with the remaining pages in order.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-087 | Allow a signed-in owner to delete a page from a private preview document | COMP-04 |
| REQ-088 | Keep remaining page contents, revisions, and document totals consistent after deletion | COMP-04 |
| REQ-089 | Confirm page deletion in the web and mobile editor previews | COMP-06 |

## Acceptance
- REQ-087.a: the owner can delete a page and receives the remaining pages, while other accounts and signed-out requests are denied
- REQ-088.a: reopening after deleting a middle page returns consecutive positions, original surviving page content and revisions, and totals computed from the surviving pages
- REQ-089.a: web and mobile let the author cancel deletion and confirm it, keep an appropriate page selected, and show the remaining pages after reopening [review]

## Edge cases
- EC-1: deleting the only remaining page is rejected and leaves the document intact
- EC-2: a delete based on an outdated page revision is rejected and preserves the saved edit

## Agreed interfaces
- Send `{ kind: "deletePage", documentId: string, pageId: string, expectedUpdatedAt: string }` to POST /editor. Return `{ data: { pages: Page[] } }` on 200, in position order. Use the existing Firebase identity and editor error envelope.
- Return 400 for malformed IDs or revision, 404 for a page absent from the owned document, 409 for the last page or a stale revision. Use the existing document lock to serialize deletion with edits, append and reorder. Make the delete, position compaction and document totals update atomic.
- Recompute page count, word count and estimated read time. Advance the document revision, preserve surviving page revisions and keep writing sessions as historical activity.
- Require confirmation before deleting. If the active page survives, keep it selected. Otherwise select the next page at the deleted position or the preceding page at the end. Keep surviving local edits and clear a local draft for the deleted page only after success.
- Since FEAT-017 ISS-1 the Neon editor is the only editor, authenticated by Neon Auth. Use migrations 001 through 003.

## Running acceptance tests
- Use disposable loopback Postgres database `manifest_feat022_test` on port 55417 with the `manifest_test` role and password. Vitest uses the Firebase Auth emulator.

## Issues

## Paths
- functions/neon/editor.ts
- packages/db/src/neon-editor.ts
- apps/web/lib/actions/documents.ts
- apps/web/components/editor/sidebar/PageSidebar.tsx
- apps/mobile/app/editor/[id].tsx
- tests/acceptance/feat-022-neon-delete-page.test.ts (planned)

## Open questions
- none
