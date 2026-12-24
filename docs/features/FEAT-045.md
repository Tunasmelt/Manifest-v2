# FEAT-045 — Flowing page content, photo tray and page overflow

## Intent
Replace the positioned block layout with flowing page content: authors type directly on the page, format text, and float images from a photo tray so text wraps beside them. Text that runs past the bottom of a page continues on the next page. This feature delivers the shared model, conversion of existing pages, the pagination rule, the photo tray and saving through the Neon editor. FEAT-046 builds the web editor on it and FEAT-047 the mobile editor. It supersedes the roadmap's FEAT-039 and FEAT-040.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-161 | Define flow content: a page holds one rich text document of paragraphs, headings, quotes, highlight paragraphs and float images, while pages with blocks stay valid | COMP-02 |
| REQ-162 | Convert a page's blocks to flow content in reading order, keeping text, formatting, quotes, highlight colours, images and block IDs | COMP-01 |
| REQ-163 | Split flow content across pages by measured height so nothing is cut off and the order of content never changes | COMP-01 |
| REQ-164 | Keep a photo tray of up to five photos per document; authors add, list and remove photos and place them on pages | COMP-04 |
| REQ-165 | Save flow content through the Neon editor with the same access, revision, word count and image tracking rules as block pages | COMP-04 |

## Acceptance
- REQ-161.a: `FlowDocSchema` accepts a doc of paragraph, heading (levels 1–3), blockquote, highlightParagraph (gold, ember, sage, stone) and floatImage nodes, with bold, italic, underline and link marks and text alignment; it rejects unknown node types, float images without a photo, widths outside 20–100 %, and alignments other than left, right and center; `CanvasContentSchema` accepts `{ blocks: [] , flow }` and still accepts existing block-only pages
- REQ-162.a: `blocksToFlow` orders blocks top to bottom then left to right; text blocks keep their TipTap content, heading level and alignment; quotes become blockquotes ending with their attribution; highlight blocks become highlightParagraphs with their colour; image zones become float images aligned left when the zone's centre is left of 50 %, right when right of 50 % and center when wider than 70 %, with width from the zone and the same storage path and alt; every produced top-level node carries the source `blockId`; converting the result's text gives the same word count as the blocks
- REQ-163.a: `paginateFlow` places whole nodes on a page while they fit; a node taller than the remaining space that has line boxes splits at the last whole line that fits and continues on the next page; a node without line boxes that does not fit moves whole to the next page, and one taller than a full page sits alone on its own page; float images travel with the paragraph that follows them; the concatenated output equals the input
- REQ-164.a: through the real Neon editor an owner uploads photos to a document's tray, lists them in upload order with size and type, places one on a page by saving flow content that references it, and removes an unplaced photo; a sixth photo is rejected with a clear limit error; another user cannot list, add or remove tray photos; removing a photo that is placed on a page is rejected until it is removed from the page
- REQ-165.a: saving flow content persists it with a new revision; a stale revision conflicts; document word count includes flow text and matches the core calculation; a float image that is not in the document's tray or uploads is rejected; removing a float image from a page keeps the photo in the tray

## Edge cases
- EC-1: comments anchored to a block keep resolving after conversion, because the converted node carries the original `blockId`
- EC-2: a page with no blocks converts to a doc with one empty paragraph
- EC-3: an image zone without an uploaded image is dropped from the converted content and reported in the conversion result
- EC-4: overlapping blocks at the same top edge keep left-to-right order

## Agreed interfaces
- `packages/types/src/flow.ts` exports `FlowDocSchema`, `FlowNode`, `FloatImageAttrs` (`{ storagePath: string; width: number; align: "left" | "right" | "center"; alt?: string; blockId?: string }`) and `TrayPhotoSchema` (`{ storagePath, contentType, width, height, createdAt }`). `CanvasContentSchema` gains optional `flow: FlowDoc`; when `flow` is present it is the page content and `blocks` is empty.
- `packages/core/src/flow.ts` exports `blocksToFlow(blocks): { doc: FlowDoc; dropped: string[] }`, `flowText(doc): string`, `countFlowWords(doc): number` and `paginateFlow(nodes: FlowMeasure[], pageHeight: number): FlowPageSplit[]`, where `FlowMeasure` is `{ index: number; height: number; kind: "text" | "image"; lineBottoms?: number[] }` and `FlowPageSplit` is `{ items: { index: number; fromLine?: number; toLine?: number }[] }`. `countWords` counts `flow` when present.
- Editor commands (`functions/neon/editor.ts`): `save` accepts `flow` instead of `blocks`; new `trayList`, `trayRemove` and image upload with `{ target: "tray" }`. `functions/neon/011-photo-tray.sql` makes `images.page_id` nullable and adds `in_tray boolean not null default false`; the API enforces at most five tray photos per document.
- No new dependencies.

## Running acceptance tests
- Pure tests for REQ-161–142. REQ-164–144 use a dedicated loopback Postgres database like FEAT-028 and a local object store.

## Issues
ISS-100 (fixed 2026-12-24). REQ-140–144 duplicated the IDs of FEAT-032 (REQ-140), FEAT-033 (REQ-141–142) and FEAT-034 (REQ-143–144), so `harness analyze` failed on main. Renumbered to REQ-161–165 through `reopen-red FEAT-045 --iss ISS-100`. The harness keys tests by name, so the renamed tests counted as new and had to fail at red: with owner approval the red was recorded against a temporary stub of the FEAT-045 modules and migration (EC-1–4 listed as broken), then the unchanged implementation was restored, frozen as FEAT-045-b2 and verified.

## Paths
- packages/types/src/flow.ts (planned)
- packages/types/src/document.ts
- packages/types/src/index.ts
- packages/core/src/flow.ts (planned)
- packages/core/src/reading.ts
- packages/core/src/index.ts
- functions/neon/editor.ts
- functions/neon/011-photo-tray.sql (planned)
- tests/acceptance/feat-045-flow-content.test.ts (planned)
- tests/acceptance/feat-045-photo-tray.test.ts (planned)

## Open questions
- none
