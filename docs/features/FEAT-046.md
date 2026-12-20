# FEAT-046 — Web flowing page editor

## Intent
Authors write directly on the page in a word-processor-like editor: type anywhere, format text from a small floating toolbar, drag photos from the photo tray onto the page, and drag or resize float images while text wraps beside them. Page overflow moves to the next page as the author types. The reader shows flow content with the same wrap and page splits. Block pages convert to flow content on first open, with an Undo for the editing session. Builds on FEAT-045's model, conversion, pagination rule, photo tray and save commands.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-155 | Edit flow content on a page-shaped surface with a selection toolbar: bold, italic, underline, heading, quote, highlight paragraph colour, alignment and link | COMP-06 |
| REQ-156 | Photo tray panel: upload up to five photos, drag one onto the page or tap it to insert at the cursor; placed photos are marked | COMP-06 |
| REQ-157 | Float images wrap text on the left or right, can be dragged to a new position in the text, resized from a corner and set to left, right or center | COMP-06 |
| REQ-158 | Page overflow moves to the next page automatically while typing, keeping the caret in place | COMP-06 |
| REQ-159 | The reader renders flow content with the same wrap and page splits as the editor | COMP-06 |
| REQ-160 | Block pages convert to flow content on first open, with an Undo for the editing session | COMP-06 |

## Acceptance
- REQ-155.a: in the real web editor (React DOM) on a flow page, typing places text at the caret; selecting a text range shows the selection toolbar and collapsing the selection hides it; each toolbar button applies to the selection and shows as active when the selection carries it: bold, italic and underline marks, heading levels 1–3, quote (`blockquote`), highlight paragraph in gold, ember, sage or stone, left/center/right alignment, and link; Ctrl/Cmd+B, I and U toggle the same marks; the saved flow content passes `FlowDocSchema` and reopening the document shows the same text and formatting
- REQ-155.b: the link control accepts only `http:`, `https:` and `mailto:` addresses; a `javascript:` or other address is rejected with a visible error and no link mark is saved; removing a link keeps its text
- REQ-156.a: through the real Neon editor the photo tray panel uploads photos and lists them in upload order; the upload control is disabled at five photos and a sixth upload attempt shows the API's limit error without adding a photo; dropping a tray photo on the page inserts a float image referencing that photo's storage path at the drop position; clicking a tray photo inserts a float image at the caret; a placed photo shows a "Placed" mark, an unplaced one can be removed, and a placed one cannot be removed from the panel until its float image is removed from the page
- REQ-157.a: a float image aligned left or right renders floated on that side with its width as a percentage of the page text width, and the following paragraph's text sits beside it; center renders on its own line with no text beside it; the image toolbar sets left, right and center; dragging a corner handle changes the width, clamped to 20–100 %; dragging the image to another text position moves it there, leaving exactly one copy with the same storage path, alt and `blockId`; all changes save and survive reopening
- REQ-158.a: with page measurements supplied to the editor, typing that makes a page's content exceed the page height moves the overflowing nodes, split per `paginateFlow`, to the start of the next page's flow content; when no next flow page exists a new page is appended after the current one; both pages save; the concatenated flow content of the two pages equals the content before the move; the caret stays at the same text position, moving to the next page with its text when the caret was in moved content
- REQ-159.a: the public reader renders a flow page with the same float images (side, width) and text as the editor, using the shared extensions so editor and reader markup for the same flow content are identical; given the same measurements the reader shows the same page splits as the editor; a signed-out reader of a public document sees placed float images and cannot list the photo tray
- REQ-160.a: opening a block page in the web editor shows it as flow content produced by `blocksToFlow`, with a notice offering Undo; the converted flow content saves on the first save; Undo restores the original blocks, saves them with a new revision and returns the page to the block editor; Undo is offered until the editor is closed and is not offered after reopening; image zones dropped by the conversion are named in the notice

## Edge cases
- EC-1: comments anchored to a converted block still resolve in the reader, because converted nodes keep the source `blockId`
- EC-2: when the next page is a block page, page overflow inserts a new flow page between them instead of converting the block page
- EC-3: a save conflict during page overflow keeps both pages' unsent flow content and shows the existing conflict recovery; nothing is lost or duplicated
- EC-4: a float image taller than a whole page stays alone on its own page and does not move again on every keystroke
- EC-5: pasting HTML keeps only marks and nodes that `FlowDocSchema` accepts; scripts, styles, unknown nodes and unsafe link addresses are dropped
- EC-6: a collaborator with the viewer or commenter role sees flow content read-only, with no selection toolbar or photo tray controls
- EC-7: Undo after the converted content was edited asks for confirmation that those edits will be discarded

## Agreed interfaces
- New package `packages/editor` (`@manifest/editor`, COMP-11) exports `flowExtensions` (the TipTap extensions for every `FlowDocSchema` node and mark, including `FloatImage`, `HighlightParagraph` and a schema-checked `Link` mark), `renderFlowHTML(doc: FlowDoc): string`, `isSafeLinkHref(href: string): boolean` and `moveOverflow(pages: FlowDoc[], pageIndex: number, splits: FlowPageSplit[]): { pages: FlowDoc[]; created: boolean }`, built on `paginateFlow` from `@manifest/core`.
- `apps/web/components/editor/flow/FlowEditor.tsx` takes `{ document, page, measure?: (root: HTMLElement) => FlowMeasure[] }`; `measure` defaults to DOM measurement and lets tests supply page measurements. `PhotoTray.tsx` uses the FEAT-045 `trayList`, `trayRemove` and tray upload commands. `apps/web/components/reader/FlowPage.tsx` renders with `renderFlowHTML` and the same `measure` option.
- Saving uses FEAT-045's `save` with `flow`; Undo of conversion uses the existing block `save`. No API or migration changes.
- No new third-party dependencies: `packages/editor` uses `@tiptap/core`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/extension-text-align` and `@tiptap/extension-underline` at the versions `apps/web` already uses.

## Running acceptance tests
- REQ-155–158 and REQ-160 render the real web components in happy-dom against the real Neon editor handlers, a dedicated loopback Postgres database and a local object store, like FEAT-031. Measurements are supplied through `measure`. REQ-159 renders the reader the same way, signed out.

## Out of scope
- Pulling content back from the next page when text is deleted; the mobile editor (FEAT-047).

## Issues
- ISS-101: text typed after the caret moves (arrow keys, Home/End, a click, or Ctrl+A then ArrowRight) is inserted at the browser's current caret, not at an earlier selection; nothing outside the caret's range is replaced or deleted. Found in the Chromium review: typing went to the old position and Ctrl+A, ArrowRight, typing left only `<p>l</p>`
- ISS-102: dragging a float image's corner handle changes its width (snapped to the allowed widths) and the new width is saved. Found in the Chromium review: the drag left width at 40%
- ISS-103: when typing pushes content past the page bottom, paragraphs keep their order across the current and next page, and no paragraph is split into another's text. Found in the Chromium review: page 1 showed paragraphs 9, 17–23, 24, 10–12 with one spliced into another

## Paths
- packages/editor/package.json (planned)
- packages/editor/src/index.ts (planned)
- packages/editor/src/** (planned)
- packages/editor/tsconfig.json (planned)
- pnpm-lock.yaml
- apps/web/app/(editor)/editor/[id]/page.tsx
- apps/web/app/(reader)/read/[id]/page.tsx
- .dependency-cruiser.cjs
- apps/web/package.json
- apps/web/components/editor/EditorShell.tsx
- apps/web/components/editor/flow/FlowEditor.tsx (planned)
- apps/web/components/editor/flow/SelectionToolbar.tsx (planned)
- apps/web/components/editor/flow/PhotoTray.tsx (planned)
- apps/web/components/reader/ReaderCanvas.tsx
- apps/web/components/reader/ReaderShell.tsx
- apps/web/hooks/use-autosave.ts
- apps/web/components/reader/FlowPage.tsx (planned)
- tests/acceptance/feat-046-web-flow-editor.test.ts (planned)

## Open questions
- none
