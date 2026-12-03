# FEAT-012 — Anthologies

## Intent
An author binds their documents into an ordered volume with chapter titles and publishes it.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-053 | Create, rename and delete an anthology | COMP-03 |
| REQ-054 | Add, remove and reorder documents in an anthology with chapter titles and notes | COMP-03 |
| REQ-055 | Move an anthology through content states like a document | COMP-03 |
| REQ-056 | The studio anthologies screen and public anthology page use the data layer | COMP-06 |

## Acceptance
- REQ-053.a: a new anthology is private and owned by its creator
- REQ-054.a: reordering entries keeps every document once, in the new order
- REQ-054.b: an author can only add their own documents
- REQ-055.a: a public anthology is readable signed out and lists only its public documents
- REQ-056.a: managing and reading anthologies works on web [review]

## Edge cases
- EC-1: deleting a document removes it from every anthology

## Issues

## Agreed interfaces

- The trusted service in `functions/src/anthologies.ts` exposes `createAnthology(db, uid, { title, tagline? })` and returns an anthology with `id`, `ownerId`, `title`, `contentState` and `entries`. A new record is private with no entries. The owner can update title and tagline and delete the anthology. Reuse the document transition rules for moving between private, draft and public.
- `addAnthologyEntry(db, uid, anthologyId, documentId, position?)` verifies both ownerships and adds each document at most once. `reorderAnthologyEntries(db, uid, anthologyId, orderedDocumentIds)` accepts a permutation of existing documents and preserves their chapter titles and notes. `updateAnthologyEntry(db, uid, anthologyId, documentId, { chapterTitle, chapterNote })` updates those fields. `removeAnthologyEntry(db, uid, anthologyId, documentId)` removes the entry. Mutations preserve order and are atomic.
- `readAnthology(db, anthologyId, uid?)` returns the visible anthology and its ordered entries. Each entry has `documentId`, `position`, optional `chapterTitle` and `chapterNote`, and a visible document summary. Signed-out readers can open a public anthology and see only its currently public, non-deleting documents. Only the owner can preview a private or draft anthology and its own non-deleting documents. Unavailable anthologies return `DbError` kind `not-found`. Invalid inputs or transitions use `invalid`, and non-owner writes use `forbidden`.
- The trusted `deleteDocument` flow removes the document from all its author's anthologies before deleting it. Use the existing deletion marker to prevent new entries during cleanup and let a retry finish partial cleanup.

## Paths
- functions/src/anthologies.ts (planned)
- functions/src/documents.ts
- apps/web/lib/actions/anthology.ts
- apps/web/app/(app)/anthologies/[id]/page.tsx
- apps/web/app/(app)/studio/anthologies/page.tsx
- apps/web/app/(reader)/read/[id]/page.tsx
- apps/web/app/sitemap.ts
- apps/web/components/anthology/AnthologyManager.tsx
- tests/acceptance/feat-012-anthologies.test.ts (planned)

## Open questions
- none
