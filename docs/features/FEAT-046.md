# FEAT-046 — Web flowing page editor (draft)

## Intent
Authors write directly on the page in a word-processor-like editor: type anywhere, format text from a small floating toolbar, drag photos from the photo tray onto the page, and drag or resize them while text wraps beside them. Text past the bottom of a page flows onto the next page. Builds on FEAT-045.

## REQs (draft)
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-145 | Edit flow content on a page-shaped surface with a selection toolbar (bold, italic, underline, heading, quote, highlight, alignment, link) | COMP-06 |
| REQ-146 | Photo tray panel: upload up to five photos, drag one onto the page or tap to insert at the cursor; placed photos are marked | COMP-06 |
| REQ-147 | Float images wrap text on the left or right, can be dragged to a new position in the text, resized from a corner and set to left, right or center | COMP-06 |
| REQ-148 | Overflow moves to the next page automatically while typing, keeping the caret in place | COMP-06 |
| REQ-149 | Reader renders flow pages with the same wrap and pagination | COMP-06 |
| REQ-150 | Block pages convert on first open, with an Undo for the session | COMP-06 |

## Open questions
- Shared TipTap extensions live in a new `packages/editor` so FEAT-047's WebView bundle uses the same code; confirm the package boundary in ARCHITECTURE.md before red.

## Paths
- packages/editor/src/index.ts (planned)
- apps/web/components/editor/flow/FlowEditor.tsx (planned)
- apps/web/components/editor/flow/PhotoTray.tsx (planned)
- apps/web/components/reader/FlowPage.tsx (planned)
- tests/acceptance/feat-046-web-flow-editor.test.ts (planned)
