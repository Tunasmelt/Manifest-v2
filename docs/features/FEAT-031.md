# FEAT-031 — Web poll creation and focus mode

## Intent
Make the existing poll creator and focus mode reachable from the web editor, preserving the current canvas, page selection and Neon save/recovery flow.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-137 | Authors create polls after the intended document page through the existing API | COMP-06 |
| REQ-138 | Web focus mode preserves editing state and supports keyboard exit | COMP-06 |

## Acceptance
- REQ-137.a: the editor exposes poll creation to the owner only; opening defaults to the active page, submits a question and two to six labelled options through the existing poll API, and persists the poll against that page in local Postgres
- REQ-137.b: a created poll is visible after its page in the public reader after reopening; the owner can correct a failed poll request and retry without losing the form [review]
- REQ-138.a: entering and leaving focus mode keeps one editable canvas, the active page, typography preset and unsaved content; Escape and End session return to the editor without resetting its save flow
- REQ-138.b: browser review covers editing before/during focus, Escape/button exit, restored keyboard focus, save/reload and visible pending/failed save state against actual local Neon handlers [review]

## Edge cases
- EC-1: poll request failure retains the question/options/target for retry and never reports success; focus transitions retain pending or failed edits and expose the actual save state instead of claiming they are saved
- EC-2: poll placement follows a selected page ID through local reorder; a stale index/ID pair or deleted target is rejected without inserting a poll on another page

## Agreed interfaces
- Integrate existing EditorShell, PollCreator and FocusMode. No second editor, duplicate API or separate save controller. Keep EditorShell, useAutosave and the same Canvas mounted while focus chrome is toggled, so pending drafts and TipTap content survive transitions. Format, active page and preset continue to come from the existing store.
- FocusMode becomes a frame around children with active: boolean and onExit(): void. It shows focus controls only while active. Preserve the existing timer/word-goal presentation where truthful; use shared countWords for all counted block types. Do not display fictitious sound playback, muted notifications or an invented streak. Include a visible save indicator/error state, an accessible Focus mode region/dialog, End session and Escape. Restore keyboard focus to the Focus mode trigger on exit.
- EditorShell ownership is already represented by its non-null publication prop from the trusted editor page. Use this owner boundary for PollCreator visibility; focus remains available to permitted editors. API authorization remains authoritative even if a caller bypasses the UI.
- PollCreator receives documentId, pages: { id: string; position: number }[], activePageId: string | null and optional onCreated. Default the selected page when opening; retain the selected ID while the form is open and derive its current position at submit. Provide labels for question, page and options. Block duplicate submits and invalid/deleted targets; preserve inputs on failure, clear only on acknowledged success, and provide an accessible result/error message.
- Extend the existing CreatePollInput and POST /api/polls payload with optional afterPageId: string. Existing index-only callers keep working. New UI sends both ID and current afterPageIndex. Validate the optional ID, and inside createPoll's existing document-row transaction reject a mismatching ID/index with DbError kind conflict before any insertion. A missing page stays not-found. Web interactionError maps conflict to 409. No new database migration or endpoint.
- Test React through a real DOM using the root happy-dom dev dependency and the web app's React 19 instance. The test file may build a temporary component bundle with existing esbuild and alias server transport boundaries to loopback adapters. Those adapters must use the actual Neon editor handler, signed local sessions/JWKS and dedicated Postgres, not fabricated successful data. Existing API/authorization regression tests remain unchanged. Avoid source-string matching, hook-call simulators or assertions tied to private variable names.
- Use an isolated loopback database manifest_feat031_test. UI event/transport fixtures belong in the new acceptance file; do not edit frozen tests, vitest.config or tests/support. Every new mapped case must fail on assertions before implementation. Two review-only lines are closed separately by a real local browser run.
- Browser review exposed incompatible ProseMirror model copies during literal typing. Pin the editor/view graph to one compatible model version and keep a public Fragment interoperability regression. Canvas text explicitly inherits dark ink on its light surface so normal and focus editing remain readable.

## Paths
- apps/web/components/editor/EditorShell.tsx
- apps/web/components/editor/PollCreator.tsx
- apps/web/components/editor/FocusMode.tsx
- apps/web/components/editor/canvas/Canvas.tsx
- apps/web/app/api/polls/route.ts
- packages/db/src/interactions.ts
- functions/neon/interactions.ts
- package.json
- pnpm-lock.yaml
- tests/unit/feat-031-poll-target.test.ts
- tests/unit/feat-031-prosemirror-compat.test.ts
- tests/acceptance/feat-031-web-polls-focus.test.ts
- docs/reviews/feat-031/README.md

## Open questions
- none
