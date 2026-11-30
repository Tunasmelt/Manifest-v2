# FEAT-007 — Publish pipeline

## Intent
An author moves a document private → draft → public, can roll back at any time, and can schedule a publish that happens with no app open.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-027 | Change a document's content state only through allowed transitions | COMP-03 |
| REQ-028 | Publish scheduled drafts automatically within 60 seconds of their time | COMP-04 |
| REQ-029 | Cancel a scheduled publish, leaving a plain draft | COMP-03 |
| REQ-030 | Set a published time on first publish and keep it after rollback | COMP-04 |

## Acceptance
- REQ-027.a: draft→public succeeds; private→public fails with invalid
- REQ-027.b: public→draft and draft→private succeed and the document disappears from public reads
- REQ-028.a: running the scheduled-publish function after a draft's time makes it public; drafts with later times stay drafts
- REQ-029.a: cancelling clears the scheduled time and the document stays a draft
- REQ-030.a: a document published, rolled back and republished keeps its first published time
- REQ-030.b: the state toggle, schedule picker and rollback in the web editor behave as described [review]

## Edge cases
- EC-1: a document rolled back to private before its scheduled time is not published
- EC-2: the scheduled-publish function publishing the same document twice does not change its published time

## Issues

## Paths
- packages/db/src/publish.ts (planned)
- functions/src/publish.ts (planned)
- apps/web/lib/actions/publish.ts
- apps/web/app/api/documents/[id]/state/route.ts
- apps/web/components/editor/ContentStateToggle.tsx
- apps/web/components/editor/SchedulePublishButton.tsx
- apps/web/components/editor/PublishModal.tsx
- tests/acceptance/feat-007-publish.test.ts (planned)

## Open questions
- none
