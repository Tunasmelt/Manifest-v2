# FEAT-028 — Mobile canvas editing

## Intent
Edit individual text, quote and highlight blocks on mobile without flattening the rest of the page. Save through the existing Neon editor with durable local recovery and revision conflicts.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-128 | Edit individual text, quote and highlight blocks while preserving page geometry, images and untouched rich content | COMP-09 |
| REQ-129 | Save the edited canvas page through the authenticated Neon editor with its expected revision | COMP-09 |
| REQ-130 | Recover local canvas changes separately for each author, document and page | COMP-09 |
| REQ-131 | Offer mobile canvas editing and honest save, retry and conflict controls | COMP-09 |

## Acceptance
- REQ-128.a: changing text in a selected text, quote or highlight block preserves its ID, geometry and other attributes and every untouched block; quote attribution and highlight colour can be changed without changing body text; invalid targets or mismatched attributes are rejected
- REQ-129.a: flushing a canvas edit through the real Neon editor persists all blocks and returns the new page revision; reopening shows the edited text, quote attribution, highlight colour and unchanged image, and document word count follows the core calculation
- REQ-130.a: a failed save keeps a recoverable local draft; remounting restores the content and revision, another author or page cannot read it, and successful acknowledgement removes only the acknowledged draft
- REQ-131.a: Android edits text, quotes and highlight blocks, saves and reopens the canvas, preserves other blocks, and offers retry or explicit conflict resolution without silent overwrite [review]

## Edge cases
- EC-1: a changed server revision produces a conflict, preserves the local draft and server content, and does not retry an overwrite until the author explicitly resolves it
- EC-2: an edit made while an earlier save is in flight survives its acknowledgement, advances to that acknowledgement's revision and saves on the next flush; simultaneous flush calls do not send overlapping writes

## Agreed interfaces
- apps/mobile/lib/canvas-editor.ts exports canvasBlockText(block), updateCanvasBlock(content, blockId, patch), and createCanvasPageEditor(options). Text conversion reuses the existing plain-text/TipTap conversion in editor-drafts.ts by exporting those helpers. Editing a body's plain text replaces formatting in that block only; the UI explains this before editing.
- updateCanvasBlock accepts patch { text?: string; attribution?: string; color?: "gold" | "ember" | "sage" | "stone" }. It rejects unknown/image targets, attribution on non-quotes and colour on non-highlights. It preserves content exactly when text is absent and rejects invalid patches with no mutation.
- createCanvasPageEditor takes { storage, uid, documentId, page, save }, where storage implements asynchronous getItem/setItem/removeItem and save(blocks, expectedUpdatedAt) returns Promise<Page>. It returns Promise<controller> with snapshot(), edit(content): Promise<void>, flush(): Promise<boolean>, and useServerPage(page): Promise<void>. Snapshot is { page, content, status, error? }; status is saved, unsaved, saving, error or conflict. edit validates and persists before resolving. flush is single-flight, retains later edits, validates acknowledgement identity and keeps drafts on failure. A restored draft equal to server content is cleared, a different revision conflicts. useServerPage is an explicit discard of local changes, not an automatic recovery action.
- UI uses existing canvas-preview route and renderer; text/quote/highlight content is edited in an accessible native sheet with attribution/colour controls. Existing editor gains an entry that first flushes pending text edits and reloads the document when returning. Page navigation flushes first and blocks on failure. No dragging, resizing, new dependencies, hosted deployments or billing changes.
- Local recovery keys include uid, documentId and pageId. Acknowledgements are applied only to their own draft; local storage writes are ordered. Invalid or corrupt stored payloads never become a save request.

## Paths
- apps/mobile/lib/canvas-editor.ts (planned)
- apps/mobile/lib/editor-drafts.ts
- apps/mobile/app/canvas-preview/[id].tsx
- apps/mobile/app/editor/[id].tsx
- apps/mobile/components/editor/canvas/CanvasPreview.tsx
- apps/mobile/components/editor/canvas/CanvasBlockSheet.tsx (planned)
- tests/acceptance/feat-028-mobile-canvas.test.ts (planned)
- docs/reviews/feat-028/README.md (planned)

## Open questions
- none
