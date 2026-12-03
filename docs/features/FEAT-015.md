# FEAT-015 — Recover unsaved web page edits

## Intent
An author can recover unsaved page edits after reopening the editor in the same browser tab and sync them when Firebase is available.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-065 | Retain unsaved web page edits in the current tab, scoped to the signed-in account and document | COMP-06 |
| REQ-066 | Restore and sync compatible edits through the existing Firebase revision check | COMP-06 |
| REQ-067 | Show recovered edits and their sync status in the web editor | COMP-06 |

## Acceptance
- REQ-065.a: reopening with the same tab storage restores only that account and document's valid saved draft
- REQ-066.a: a recovered edit with a matching revision saves through Firebase and clears its local entry
- REQ-066.b: a recovered edit with a stale revision stays available and cannot overwrite newer Firebase text
- REQ-067.a: web editor recovery and reconnect save work against Firebase emulators [review]

## Edge cases
- EC-1: a Firebase write committed before reload is recognized by matching the saved content and is not repeated

## Agreed interfaces

- `apps/web/lib/editor-drafts.ts` exposes `readPageDrafts(storage, uid, documentId)` and `writePageDrafts(storage, uid, documentId, drafts)`. A page draft has `id`, `content` and `baseUpdatedAt`. Writes replace the current scoped list, empty writes remove it, and invalid stored entries are ignored. Tab session storage is the editor's local persistence.
- `pageDraftStatus(draft, serverPage)` returns `saved` for matching content, `ready` for a matching revision with differing content, and `conflict` for newer or missing server data. The editor sends only ready drafts and keeps stale edits available to copy.
- This slice covers existing page content in the web editor after an authenticated load. Offline navigation, title and layout metadata, and native editing are later work.

## Issues

## Paths
- apps/web/lib/editor-drafts.ts (planned)
- apps/web/hooks/use-autosave.ts
- apps/web/app/(editor)/editor/[id]/page.tsx
- apps/web/components/editor/EditorShell.tsx
- apps/web/components/editor/SaveIndicator.tsx
- packages/db/src/stores/editor-store.ts
- tests/acceptance/feat-015-page-recovery.test.ts (planned)

## Open questions
- none
