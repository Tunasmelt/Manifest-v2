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
Test-only reopen (ISS-99). FEAT-025 removes the Firebase emulator test foundation. Re-record the carried behaviour checks against local Postgres and locally signed Neon sessions. No product requirement changes.
- ISS-1: ADR-008 moves documents, pages, publication and profiles to Postgres (FEAT-004, FEAT-005, FEAT-007), but anthologies and their entries still live in `functions/src/anthologies.ts` on Firestore, and the studio anthologies screen, the anthology page, the web reader page's chapter navigation and the anthology server actions (cover uploads included) call Firebase, so a document written on Neon cannot be bound into an anthology. Broken by the reopen: REQ-053, REQ-054, REQ-055, REQ-056. The Firebase tests in `tests/acceptance/feat-012-anthologies.test.ts` stay as carried checks until FEAT-025.

## Agreed interfaces

- The trusted service in `functions/src/anthologies.ts` exposes `createAnthology(db, uid, { title, tagline? })` and returns an anthology with `id`, `ownerId`, `title`, `contentState` and `entries`. A new record is private with no entries. The owner can update title and tagline and delete the anthology. Reuse the document transition rules for moving between private, draft and public.
- `addAnthologyEntry(db, uid, anthologyId, documentId, position?)` verifies both ownerships and adds each document at most once. `reorderAnthologyEntries(db, uid, anthologyId, orderedDocumentIds)` accepts a permutation of existing documents and preserves their chapter titles and notes. `updateAnthologyEntry(db, uid, anthologyId, documentId, { chapterTitle, chapterNote })` updates those fields. `removeAnthologyEntry(db, uid, anthologyId, documentId)` removes the entry. Mutations preserve order and are atomic.
- `readAnthology(db, anthologyId, uid?)` returns the visible anthology and its ordered entries. Each entry has `documentId`, `position`, optional `chapterTitle` and `chapterNote`, and a visible document summary. Signed-out readers can open a public anthology and see only its currently public, non-deleting documents. Only the owner can preview a private or draft anthology and its own non-deleting documents. Unavailable anthologies return `DbError` kind `not-found`. Invalid inputs or transitions use `invalid`, and non-owner writes use `forbidden`.
- The trusted `deleteDocument` flow removes the document from all its author's anthologies before deleting it. Use the existing deletion marker to prevent new entries during cleanup and let a retry finish partial cleanup.

## Neon contract (ADR-008, Phase 8 step 13)
- `functions/neon/010-anthologies.sql` creates in `manifest_editor`: `anthologies` (`id` uuid primary key, `owner_id` text referencing `manifest.profiles` on delete cascade, `title` text of 1 to 120 characters, `tagline` text of at most 300 characters or null, `cover_storage_path` text or null, `content_state` one of `private`, `draft`, `public` defaulting to `private`, `created_at`, `updated_at`; index on `owner_id`) and `anthology_entries` (`anthology_id` referencing `anthologies` on delete cascade, `document_id` uuid referencing `documents` on delete cascade, `position` integer at least 0, `chapter_title` text of at most 120 characters or null, `chapter_note` text of at most 500 characters or null; primary key anthology and document so a document appears once; unique `(anthology_id, position)` deferrable initially deferred; index on `document_id`). Deleting a document deletes its entries by the foreign key, and the remaining positions are renumbered from 0 the next time the anthology is changed or read in order (EC-1).
- `functions/neon/anthologies.ts` exposes `createAnthology(pool, uid, { title, tagline? })`, `updateAnthology(pool, uid, id, { title?, tagline? })` (a null or empty tagline clears it), `deleteAnthology(pool, uid, id)` returning the old cover storage path or null, `setAnthologyState(pool, uid, id, state)` (the document transition rules of `canTransition`; the same state changes nothing), `addAnthologyEntry(pool, uid, id, documentId, position?)`, `reorderAnthologyEntries(pool, uid, id, orderedDocumentIds)`, `updateAnthologyEntry(pool, uid, id, documentId, { chapterTitle, chapterNote })`, `removeAnthologyEntry(pool, uid, id, documentId)`, `listOwnedAnthologies(pool, uid)` (newest `updatedAt` first, entries in order) and `readAnthology(pool, id, uid?)`, with the `Anthology` and `VisibleAnthology` shapes, input checks and rules of the Firebase agreed interfaces above. Each mutation runs in one transaction with the anthology row locked, keeps positions 0 to n-1 and updates `updated_at`. Only the owner changes an anthology (`forbidden`; `not-found` when missing); a null or empty `uid` fails `forbidden`. An entry can only name the owner's own document (`forbidden`); adding it twice is `conflict`; a reorder must be a permutation of the current entries (`invalid`) and keeps chapter titles and notes; updating a missing entry is `not-found`; removing a missing entry changes nothing. `readAnthology` answers a public anthology to anyone and a private or draft one only to its owner (`not-found` otherwise); a public anthology lists only its currently public documents, the owner's preview lists all of them; each entry carries the document summary `{ id, title, format, wordCount, pageCount, readTimeMinutes, contentState }`. A set cover is returned as `coverImageUrl` `/api/images/{coverStoragePath}`.
- The Neon editor serves `POST /editor/anthology` with body commands `{ kind: "anthologies" }`, `{ kind: "anthology", anthologyId }`, `{ kind: "createAnthology", title, tagline? }`, `{ kind: "updateAnthology", anthologyId, title?, tagline? }`, `{ kind: "anthologyState", anthologyId, state }`, `{ kind: "deleteAnthology", anthologyId }`, `{ kind: "addEntry", anthologyId, documentId, position? }`, `{ kind: "reorderEntries", anthologyId, documentIds }`, `{ kind: "updateEntry", anthologyId, documentId, chapterTitle, chapterNote }` and `{ kind: "removeEntry", anthologyId, documentId }`, answering `{ data }` (the anthology for `createAnthology`, the list for `anthologies`, the visible anthology for `anthology`, `null` for the other writes). A session is optional for `anthology` (an invalid one counts as signed out) and required for the others (401 without one). Deleting an anthology deletes its cover object after the commit.
- `POST /editor/images?anthologyId={id}` uploads an anthology cover for its owner: the sniffed image is stored at `document-images/{ownerId}/anthologies/{anthologyId}/{uuid}.{ext}`, `cover_storage_path` is set in the same transaction, the previous cover object is deleted after the commit, and the answer is `{ data: { storagePath, coverImageUrl } }`. `GET /editor/images/{storagePath}` serves a cover to anyone while its anthology is public and to its owner otherwise (signed out 401; another signed-in user 404).
- `packages/db/src/anthologies.ts` holds the `Anthology`, `AnthologyEntry`, `VisibleAnthology` and `AnthologyCommand` and `AnthologyResults` types and an answer reader like `interactionAnswer`, and imports no Firebase module.
- Clients: `apps/web/lib/actions/anthology.ts`, the studio anthologies page (its owned documents come from the editor's `list` command), the anthology page and the web reader page's chapter navigation use `/editor/anthology` and `/editor/images` through the web Neon editor client and import no Firebase for these. Mobile has no anthology screens.
- Run-checked 2026-12-06: two Neon Auth `main` users against the bundled editor (loopback Postgres, in-memory image store) and the web app on Next dev. A new anthology is private and owned with its title trimmed; an empty title and creating signed out are refused; adding a document twice is a conflict, another writer's document is refused, another user cannot rename; a reorder missing an entry is refused, a full reorder keeps positions 0 to 2 and the chapter title and note; signed out a private anthology is not found, private to public directly is refused, once public signed out lists only its public documents; the owner uploads a cover, another user cannot, the web image proxy serves it signed out; the web anthology page and the reader's chapter navigation render signed out; deleting a document removes it and the positions stay contiguous; once draft the cover is refused signed out; the studio list has the anthology; deleting it removes the anthology and its entries (20/20). Applied to Neon `main` 2026-12-06: `010-anthologies.sql` (prerequisites present; `anthologies` and `anthology_entries` created with their keys, foreign keys and indexes, checked after the transaction).

- ISS-2 (Phase 8 step 15, FEAT-025): `feat-012-anthologies.test.ts` (Firebase) is deleted: `feat-012-neon-anthologies.test.ts` covers every REQ and edge case. No REQ's behaviour is broken, so no test is new and none fails at red; the ISS is recorded here rather than under Issues because a listed issue needs a test that fails at red.

## Paths
- functions/neon/010-anthologies.sql
- functions/neon/anthologies.ts
- functions/neon/editor.ts
- packages/db/src/anthologies.ts
- apps/web/lib/server/neon-editor.ts
- tests/acceptance/feat-012-neon-anthologies.test.ts
- apps/web/lib/actions/anthology.ts
- apps/web/app/(app)/anthologies/[id]/page.tsx
- apps/web/app/(app)/studio/anthologies/page.tsx
- apps/web/app/(reader)/read/[id]/page.tsx
- apps/web/app/sitemap.ts
- apps/web/components/anthology/AnthologyManager.tsx

## Open questions
- none
