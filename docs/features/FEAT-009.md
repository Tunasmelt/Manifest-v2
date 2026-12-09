# FEAT-009 — Reader, highlights, bookmarks

## Intent
Readers read beautifully, mark passages that stay put, save documents and pick up where they left off.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-035 | Save a highlight with colour, quote and offsets, anchored to a page and block | COMP-03 |
| REQ-036 | Re-anchor a highlight by its quote after the author edits the text, or mark it unanchored | COMP-01 |
| REQ-037 | Bookmark and un-bookmark a document | COMP-03 |
| REQ-038 | Save and restore reading progress | COMP-03 |
| REQ-039 | Offer five paper tones whose text colours meet WCAG AA contrast | COMP-08 |
| REQ-040 | The web and mobile readers load documents and highlights through the data layer | COMP-06 |

## Acceptance
- REQ-035.a: a saved highlight is returned on reload with the same colour, quote and offsets
- REQ-036.a: when text before the quote changes, the highlight re-anchors to the new offsets
- REQ-036.b: when the quote is deleted, the highlight is reported unanchored rather than moved to wrong text
- REQ-037.a: bookmarking twice keeps one bookmark; un-bookmarking removes it and lowers the document's bookmark count
- REQ-038.a: progress saved on page 3 is restored as page 3
- REQ-039.a: each of cream, sepia, paper, night and truedark has a text colour with contrast at least 4.5:1
- REQ-040.a: the web reader shows pages, highlights, page turns and settings for a public document [review]
- REQ-040.b: the mobile reader shows the same document and highlights [review]

## Edge cases
- EC-1: a highlight with an empty quote is rejected
- EC-2: a signed-out reader can read a public document but cannot highlight or bookmark

## Issues
Test-only reopen (ISS-99). FEAT-025 removes the Firebase emulator test foundation. Re-record the carried behaviour checks against local Postgres and locally signed Neon sessions. No product requirement changes.
- ISS-1: ADR-008 moves documents, pages and access to Postgres (FEAT-005, FEAT-007, FEAT-008), but highlights, bookmarks and reading progress still live in `functions/src/reader.ts` on Firestore, the web and mobile readers save them through Firebase, and the editor's image route refuses signed-out readers of public documents and draft links. Broken by the reopen: REQ-035, REQ-036, REQ-037, REQ-038, REQ-040. REQ-039 (paper tones) is unchanged. The Firebase tests in `tests/acceptance/feat-009-reader.test.ts` stay as carried checks until FEAT-025.

## Agreed interfaces

- `functions/src/reader.ts` exposes `saveHighlight(db, uid, { documentId, pageId, blockId, quote, startOffset, endOffset, color })`, `listHighlights(db, uid, documentId)`, `setDocumentBookmark(db, uid, documentId, bookmarked)`, `saveReadingProgress(db, uid, documentId, pageNumber)`, and `readReadingProgress(db, uid, documentId)`. User IDs come from verified sessions or callable auth. In these interfaces, `null` represents a signed-out reader and mutations reject with `DbError` kind `forbidden`.
- Highlights store exact quotes and UTF-16 offsets relative to a single text block. Save validates the selected range in the current block. Each listed highlight includes its original fields and an `anchor` containing the current offsets or null. `anchorQuote(text, quote, { startOffset, endOffset })` retains a matching original range or finds a unique moved quote. Ambiguous or missing quotes stay unanchored. Legacy highlights without a stored block or quote remain readable when possible.
- Bookmark writes are idempotent and update the bookmark record and document `bookmarkCount` in the same transaction. The trusted setter returns `{ bookmarked, bookmarkCount }`. Progress uses one-based page numbers. `readReadingProgress` returns that number or null when no progress exists.
- Web and mobile use the same `readerPaperTones` palette from `packages/config/theme.ts`. Each entry contains `bg` and `fg` six-digit hex colours. The browser and native reader use the existing presentation and Firebase data layer. Tests target local demo emulators. The live project stays on Spark.

## Neon contract (ADR-008, Phase 8 step 10)
- `functions/neon/007-reader.sql` creates in `manifest_editor`: `highlights` (`id` uuid primary key, `user_id` text referencing `manifest.profiles` on delete cascade, `document_id` uuid referencing `documents` on delete cascade, `page_id` uuid referencing `pages` on delete cascade, `block_id` text, `quote` text not empty, `start_offset` and `end_offset` nonnegative integers with `end_offset - start_offset = char_length(quote)`, `color` one of the `HighlightColorSchema` values, `created_at`; index on document and user), `bookmarks` (`user_id`, `document_id`, `created_at`; primary key user and document; index on `document_id`) and `reading_progress` (`user_id`, `document_id`, `page_number` integer at least 1, `updated_at`; primary key user and document). Users reference `manifest.profiles` and documents cascade. Counts come from `count(*)`, not stored counters.
- `functions/neon/reader.ts` exposes `saveHighlight(pool, uid, input)`, `listHighlights(pool, uid, documentId)`, `changeHighlightColor(pool, uid, documentId, id, color)`, `removeHighlight(pool, uid, documentId, id)`, `setDocumentBookmark(pool, uid, documentId, bookmarked)` returning `{ bookmarked, bookmarkCount }`, `saveReadingProgress(pool, uid, documentId, pageNumber)`, `readReadingProgress(pool, uid, documentId)` and `readReaderState(pool, uid, documentId)` returning `{ highlights, pageNumber, bookmarked }`, with the input checks, results and rules of the Firebase agreed interfaces above (the same `ReaderHighlight` shape with `anchor`, re-anchored through `anchorQuote` against the page's current block text; highlights listed oldest first). A null or empty `uid` fails `forbidden` (EC-2). The reader must be able to read the document by the FEAT-008 rules (owner, collaborator, or public); otherwise `forbidden`, and `not-found` for a missing document. Only the highlight's own reader changes or removes it. Progress above the document's page count is `invalid`; a stored page above the current count reads back as the count.
- The Neon editor gains commands `{ kind: "highlight", documentId, pageId, blockId, quote, startOffset, endOffset, color }`, `{ kind: "highlights", documentId }`, `{ kind: "highlightColor", documentId, highlightId, color }`, `{ kind: "removeHighlight", documentId, highlightId }`, `{ kind: "bookmark", documentId, bookmarked }`, `{ kind: "progress", documentId, pageNumber }` and `{ kind: "readerState", documentId }`, each answering `{ data }` (`{ data: null }` for writes with no result).
- `GET /editor/images/{storagePath}` also serves signed-out readers: with no session it returns the image when its document is public, or when `?draftToken=` matches while the document is a draft; otherwise 401 as before. A session keeps the FEAT-008 rules. The web image proxy `apps/web/app/api/images/[...path]/route.ts` forwards without a session (passing `draftToken` through) instead of answering 401 itself.
- Clients: web highlight and bookmark actions and the web reader page's reader state go through `webNeonEditor`; the mobile reader's highlights, bookmark, progress and reader state go through `mobileNeonEditor`. `packages/db/src/highlights.ts` keeps `readerHighlightRow` and its types but imports no Firebase module (the Firebase `sendReaderActivity` caller is removed or moved). Polls and comments in the reader stay on Firebase until step 12.
- Run-checked 2026-12-05: two Neon Auth `main` users against the bundled editor (loopback Postgres, in-memory image store because the Neon CLI login had expired) and the web app on Next dev. Signed out through the web image proxy: a draft's image is refused without the token and served with it, a public document's image is served, a private one refused. A reader's highlight saves, an empty quote is refused, the highlight re-anchors after the author adds text before it and reads as unanchored once the quote is deleted, a colour change is kept, the author cannot remove it; bookmarking twice keeps one, counts span readers, unbookmarking lowers the count; progress past the page count is refused, reader state restores page 3; the web reader renders the public document signed out; once private, the reader's highlights are forbidden (16/16). Applied to Neon `main` 2026-12-05: `007-reader.sql` (highlights, bookmarks and reading progress, with their columns and references checked).

- ISS-2 (Phase 8 step 15, FEAT-025): `feat-009-reader.test.ts` is rewritten in place to keep only REQ-039.a (paper tone contrast, pure), with no Firebase import; its other tests are dropped because `feat-009-neon-reader.test.ts` covers them. No REQ's behaviour is broken, so no test is new and none fails at red; the ISS is recorded here rather than under Issues because a listed issue needs a test that fails at red.

## Paths
- functions/neon/007-reader.sql
- functions/neon/reader.ts
- functions/neon/editor.ts
- functions/neon/sharing.ts
- apps/web/lib/server/neon-editor.ts
- apps/web/app/api/images/[...path]/route.ts
- apps/mobile/lib/neon-editor.ts
- tests/acceptance/feat-009-neon-reader.test.ts
- tests/acceptance/feat-009-reader.test.ts
- packages/core/src/anchor.ts (planned)
- packages/config/theme.ts
- packages/db/src/highlights.ts
- packages/db/src/bookmarks.ts (planned)
- packages/db/src/progress.ts (planned)
- packages/db/src/stores/reader-store.ts
- apps/web/lib/actions/highlights.ts
- apps/web/lib/actions/bookmarks.ts
- apps/web/components/reader/ReaderShell.tsx
- apps/web/components/reader/ReaderCanvas.tsx
- apps/mobile/app/read/[id].tsx
- functions/src/reader.ts (planned)
- packages/types/src/highlight.ts
- packages/types/src/document.ts
- packages/core/src/index.ts
- packages/db/package.json
- apps/web/app/(reader)/read/[id]/page.tsx
- apps/web/components/reader/ReaderToolbar.tsx
- apps/web/components/reader/HighlightPicker.tsx

## Open questions
- none
