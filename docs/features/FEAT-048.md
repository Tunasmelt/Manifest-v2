# FEAT-048 — Mobile flow content guard

## Intent
Until the mobile flowing page editor (FEAT-047) exists, mobile must never erase flow content written on the web, and must not show such pages as blank. The server refuses to replace a page's flow content with blocks, and mobile shows flow pages as read-only text with a note to edit them on the web.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-166 | The Neon editor refuses a blocks-only save to a page that holds flow content, unless the save explicitly replaces it, and leaves the page unchanged | COMP-04 |
| REQ-167 | Core gives the paragraphs of flow content, and mobile shows flow pages as read-only paragraphs in the Reader, text editor and canvas | COMP-01 |

## Acceptance
- REQ-166.a: through the real Neon editor, after an owner saves flow content to a page, a blocks-only save to that page with the current revision is rejected with 409 and a message that names the web editor; the page keeps its flow content and revision. A flow save to that page still succeeds, and a blocks save to a page that never held flow content still succeeds
- REQ-167.a: `flowParagraphs` from packages/core returns the text of each top-level paragraph, heading, blockquote and highlight paragraph of flow content in order, joining marked text without spaces, skipping float images and nodes with no text; `readOnlyFlowPage` from apps/mobile/lib/flow-page.ts returns `{ paragraphs }` for page content with flow and null for block-only, null or malformed content
- REQ-167.b: device review opens a page saved as flow content on the web in the mobile Reader, text editor and canvas: its paragraphs show in order, the editor and canvas offer no text input or save for it and say to edit it on the web, and other pages of the same document still edit and save [review]

## Edge cases
- EC-1: flow content with no text nodes (only float images, or empty) gives no paragraphs and `readOnlyFlowPage` still reports the page as flow, so mobile never treats it as an editable empty page
- EC-2: a blocks-only save with a stale revision to a flow page still reports the revision conflict (409) and changes nothing

## Agreed interfaces
- packages/core/src/flow.ts exports `flowParagraphs(doc: { content: readonly unknown[] }): string[]`, re-exported from packages/core/src/index.ts.
- functions/neon/editor.ts savePage: inside the transaction, after the revision check, if the stored page content has `flow`, the command has no `flow` and the command's `replaceFlow` is not `true`, throw `DbError("This page uses flowing text. Edit it in the web editor.", "conflict")`. No migration or schema change.
- The save command gains optional `replaceFlow: true` (packages/db/src/neon-editor.ts). Only the web editor's Undo of a flow conversion (FEAT-046 REQ-160) sends it, through `savePageContent(..., replaceFlow)` in apps/web/lib/actions/documents.ts; no mobile path sends it.
- apps/mobile/lib/flow-page.ts (no React Native imports) exports `readOnlyFlowPage(content: unknown): { paragraphs: string[] } | null`.
- apps/mobile/components/editor/FlowPageNotice.tsx renders the note and paragraphs with existing tokens. The text editor renders it instead of the page TextInput and skips text drafts for flow pages; the canvas renders it instead of block editing and offers no save; the Reader renders the paragraphs for flow pages.
- Acceptance uses the dedicated loopback database manifest_feat048_test, editor migrations 001–004 and 011, local signed sessions and the real HTTP handler. Pure checks load modules through a tolerant dynamic import so a missing export fails an assertion.

## Paths
- packages/core/src/flow.ts
- packages/core/src/index.ts
- functions/neon/editor.ts
- packages/db/src/neon-editor.ts
- apps/web/lib/actions/documents.ts
- apps/web/components/editor/flow/FlowEditor.tsx
- apps/mobile/lib/flow-page.ts
- apps/mobile/components/editor/FlowPageNotice.tsx
- apps/mobile/app/editor/[id].tsx
- apps/mobile/app/canvas-preview/[id].tsx
- apps/mobile/app/read/[id].tsx
- tests/acceptance/feat-048-flow-guard.test.ts
- tests/unit/feat-048-flow-paragraphs.test.ts

## Open questions
- none
