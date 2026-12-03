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

## Agreed interfaces

- `functions/src/reader.ts` exposes `saveHighlight(db, uid, { documentId, pageId, blockId, quote, startOffset, endOffset, color })`, `listHighlights(db, uid, documentId)`, `setDocumentBookmark(db, uid, documentId, bookmarked)`, `saveReadingProgress(db, uid, documentId, pageNumber)`, and `readReadingProgress(db, uid, documentId)`. User IDs come from verified sessions or callable auth. In these interfaces, `null` represents a signed-out reader and mutations reject with `DbError` kind `forbidden`.
- Highlights store exact quotes and UTF-16 offsets relative to a single text block. Save validates the selected range in the current block. Each listed highlight includes its original fields and an `anchor` containing the current offsets or null. `anchorQuote(text, quote, { startOffset, endOffset })` retains a matching original range or finds a unique moved quote. Ambiguous or missing quotes stay unanchored. Legacy highlights without a stored block or quote remain readable when possible.
- Bookmark writes are idempotent and update the bookmark record and document `bookmarkCount` in the same transaction. The trusted setter returns `{ bookmarked, bookmarkCount }`. Progress uses one-based page numbers. `readReadingProgress` returns that number or null when no progress exists.
- Web and mobile use the same `readerPaperTones` palette from `packages/config/theme.ts`. Each entry contains `bg` and `fg` six-digit hex colours. The browser and native reader use the existing presentation and Firebase data layer. Tests target local demo emulators. The live project stays on Spark.

## Paths
- packages/core/src/anchor.ts (planned)
- packages/config/theme.ts
- packages/db/src/highlights.ts (planned)
- packages/db/src/bookmarks.ts (planned)
- packages/db/src/progress.ts (planned)
- packages/db/src/stores/reader-store.ts
- apps/web/lib/actions/highlights.ts
- apps/web/lib/actions/bookmarks.ts
- apps/web/components/reader/ReaderShell.tsx
- apps/web/components/reader/ReaderCanvas.tsx
- apps/mobile/app/read/[id].tsx
- functions/src/reader.ts (planned)
- functions/src/index.ts
- packages/types/src/highlight.ts
- packages/types/src/document.ts
- packages/core/src/index.ts
- packages/db/package.json
- firestore.rules
- apps/web/app/(reader)/read/[id]/page.tsx
- apps/web/components/reader/ReaderToolbar.tsx
- apps/web/components/reader/HighlightPicker.tsx
- tests/acceptance/feat-009-reader.test.ts (planned)

## Open questions
- none
