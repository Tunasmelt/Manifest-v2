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
Test-only reopen (ISS-99). FEAT-025 removes the Firebase emulator test foundation. Re-record the carried behaviour checks against local Postgres and locally signed Neon sessions. No product requirement changes.
- ISS-1: ADR-008 moves documents and pages to the Neon editor (FEAT-017 to FEAT-024 cover REQ-019 to REQ-022 on Postgres), but the web editor still hides image, quote and highlight blocks behind the former preview switch and keeps dead Firebase branches behind it, and the mobile canvas preview still reads Firestore. Broken by the reopen: REQ-023. `apps/web/components/editor/EditorShell.tsx`, `apps/web/components/editor/canvas/Canvas.tsx` and `apps/web/components/editor/sidebar/PageSidebar.tsx` have no `preview` or `textOnly` prop, and `apps/mobile/app/canvas-preview/[id].tsx` imports `@/lib/neon-editor` and no `firebase`, `@firebase/*`, `apps/mobile/lib/firebase.ts`, `@manifest/db/documents` or `@manifest/db/pages`.

## Agreed interfaces

- The trusted functions in `functions/src/documents.ts` take a Firestore Admin instance and a verified actor UID. `createDocument(db, uid, { format, typographyPreset, title? })` returns `{ document, page }`. The first page is created atomically with the document. `changeDocumentFormat(db, uid, documentId, format)` rejects a format change once the document has pages.
- `savePageBlocks(db, uid, documentId, pageId, blocks, expectedUpdatedAt?)` validates blocks and returns the saved page. The trusted write maintains the document's `wordCount`, `pageCount`, and `readTimeMinutes` using `@manifest/core`. A supplied stale revision fails with conflict.
- `appendPage(db, uid, documentId)` returns the newly appended page. `reorderPages(db, uid, documentId, pageIds)` takes the complete ordered list. `deletePage(db, uid, documentId, pageId)` compacts positions and preserves at least one page. `deleteDocument(db, uid, documentId)` is owner-only and recursively removes child records. Operations throw `DbError` for invalid inputs and access failures.
- `@manifest/db/documents` exports `listAuthorDocuments(db, ownerId, { pageSize, cursor? })` and returns `{ items, nextCursor }`. The cursor contains `updatedAt` and document `id`, both descending. Web actions use the trusted service with a verified Firebase session. Mobile uses Firestore for reads and authenticated callable functions for the trusted writes.

## Neon contract (ADR-008, Phase 8 step 6)
- REQ-019 to REQ-022 run in the Neon editor: create (FEAT-017), save with word count and read time (FEAT-017), append, reorder and delete pages (FEAT-018, FEAT-021, FEAT-022), list (FEAT-019) and delete document (FEAT-023). The Neon editor has no format-change command, so a document's format is fixed at creation (REQ-019.b). The Firebase tests of this feature stay as carried checks of `functions/src/documents.ts` until FEAT-025 removes it.
- The web canvas offers text, image zone (FEAT-006 uploads), quote and highlight blocks. Publishing, collaborators, focus mode and polls stay hidden until their Phase 8 steps, decided inside the editor rather than by a `preview` prop. Page actions in `PageSidebar` call only the Neon editor.
- The mobile canvas preview opens the document with `mobileNeonEditor({ kind: "open", documentId })` and shows images through the editor's image route (FEAT-006). Mobile text saves keep a page's non-text blocks unchanged.
- EC-2: deleting a document removes its pages and images by cascade; highlights, comments and polls join the cascade when their tables move to Postgres (steps 10 and 11).
- ISS-2 (Phase 8 step 15, before FEAT-025): `feat-005-documents.test.ts` is rewritten in place against the Neon editor (`POST /editor` and `/editor/interact` on loopback Postgres), keeping each test's file and name so they stay carried checks; it imports no Firebase or `functions/src`. REQ-019.b: an unknown format command is rejected and the format stays. REQ-022.a: the `list` command returns only the author's documents, newest `updatedAt` first, document ID breaking ties. EC-2: only the owner deletes, and pages, highlights, comments, polls and poll votes go with the document. No REQ's behaviour is broken, so no test is new and none fails at red; ISS-2 is recorded here rather than under Issues because a listed issue needs a test that fails at red.

## Paths
- apps/web/components/editor/EditorShell.tsx
- apps/web/components/editor/canvas/Canvas.tsx
- apps/web/components/editor/sidebar/PageSidebar.tsx
- apps/web/app/(editor)/editor/[id]/page.tsx
- apps/web/lib/actions/documents.ts
- apps/mobile/app/canvas-preview/[id].tsx
- apps/mobile/app/editor/[id].tsx
- apps/mobile/lib/editor-drafts.ts
- apps/mobile/components/editor/canvas/CanvasPreview.tsx
- tests/acceptance/feat-005-neon-editor.test.ts (planned)
- packages/db/src/documents.ts (planned)
- packages/db/src/pages.ts (planned)
- packages/db/src/stores/editor-store.ts
- functions/src/documents.ts (planned)
- apps/web/app/(app)/create/page.tsx
- apps/mobile/app/(tabs)/create/index.tsx
- apps/mobile/app/(tabs)/library/index.tsx
- functions/package.json
- functions/tsconfig.json
- packages/db/package.json
- packages/types/src/document.ts
- pnpm-lock.yaml
- apps/web/app/(editor)/layout.tsx
- apps/web/components/editor/SaveIndicator.tsx
- apps/web/hooks/use-autosave.ts
- apps/mobile/.env.example
- tests/acceptance/feat-005-documents.test.ts (planned)

## Open questions
- none
