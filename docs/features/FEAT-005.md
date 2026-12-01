# FEAT-005 — Documents and pages

## Intent
An author creates a document in a format, writes on pages, reorders them, and never loses work.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-019 | Create a document with a format and typography preset, starting private with one empty page | COMP-03 |
| REQ-020 | Save a page's blocks and keep the document's word count, page count and read time current | COMP-04 |
| REQ-021 | Add, delete and reorder pages without position collisions | COMP-03 |
| REQ-022 | List an author's documents newest-edited first with a cursor | COMP-03 |
| REQ-023 | The web editor and mobile editor read and write through the data layer with an honest save indicator | COMP-06 |

## Acceptance
- REQ-019.a: a new document is private, has the chosen format and preset, and has exactly one page at position 0
- REQ-019.b: the format of a document with pages cannot be changed
- REQ-020.a: after saving blocks, the document's word count and read time match the core calculation
- REQ-021.a: reordering pages of a 40-page document leaves positions 0..39 with no duplicates
- REQ-021.b: deleting a page closes the gap in positions
- REQ-022.a: an author's list contains only their documents, newest-edited first
- REQ-023.a: editing on web autosaves and shows saving, saved, offline or error truthfully [review]
- REQ-023.b: the mobile editor and canvas preview load and save a document [review]

## Edge cases
- EC-1: saving blocks that fail the block schema is rejected and nothing is written
- EC-2: deleting a document removes its pages, highlights, comments and polls

## Issues

## Agreed interfaces

- The trusted functions in `functions/src/documents.ts` take a Firestore Admin instance and a verified actor UID. `createDocument(db, uid, { format, typographyPreset, title? })` returns `{ document, page }`. The first page is created atomically with the document. `changeDocumentFormat(db, uid, documentId, format)` rejects a format change once the document has pages.
- `savePageBlocks(db, uid, documentId, pageId, blocks, expectedUpdatedAt?)` validates blocks and returns the saved page. The trusted write maintains the document's `wordCount`, `pageCount`, and `readTimeMinutes` using `@manifest/core`. A supplied stale revision fails with conflict.
- `appendPage(db, uid, documentId)` returns the newly appended page. `reorderPages(db, uid, documentId, pageIds)` takes the complete ordered list. `deletePage(db, uid, documentId, pageId)` compacts positions and preserves at least one page. `deleteDocument(db, uid, documentId)` is owner-only and recursively removes child records. Operations throw `DbError` for invalid inputs and access failures.
- `@manifest/db/documents` exports `listAuthorDocuments(db, ownerId, { pageSize, cursor? })` and returns `{ items, nextCursor }`. The cursor contains `updatedAt` and document `id`, both descending. Web actions use the trusted service with a verified Firebase session. Mobile uses Firestore for reads and authenticated callable functions for the trusted writes.

## Paths
- packages/db/src/documents.ts (planned)
- packages/db/src/pages.ts (planned)
- packages/db/src/stores/editor-store.ts
- functions/src/documents.ts (planned)
- apps/web/lib/actions/documents.ts
- apps/web/app/(app)/create/page.tsx
- apps/web/app/(editor)/editor/[id]/page.tsx
- apps/web/components/editor/EditorShell.tsx
- apps/web/components/editor/sidebar/PageSidebar.tsx
- apps/mobile/app/(tabs)/create/index.tsx
- apps/mobile/app/(tabs)/library/index.tsx
- apps/mobile/app/editor/[id].tsx
- apps/mobile/app/canvas-preview/[id].tsx
- functions/src/index.ts
- functions/package.json
- functions/tsconfig.json
- packages/db/package.json
- packages/db/src/paginate.ts
- packages/types/src/document.ts
- firestore.rules
- firestore.indexes.json
- pnpm-lock.yaml
- apps/web/app/(editor)/layout.tsx
- apps/web/components/editor/canvas/Canvas.tsx
- apps/web/components/editor/SaveIndicator.tsx
- apps/web/hooks/use-autosave.ts
- apps/mobile/lib/firebase.ts
- apps/mobile/.env.example
- tests/acceptance/feat-005-documents.test.ts (planned)

## Open questions
- none
