# FEAT-028 — Mobile canvas review

Review date: 2026-12-12. Android emulator `cerebro_test`, package `com.manifest.app`.

## Environment

The APK uses loopback Auth protocol responses, ephemeral signed sessions and the actual Neon API handlers against dedicated local Postgres `manifest_feat028_device` on port 55417. The account and two-page document are synthetic. This review does not establish hosted Google identity verification or a production deployment.

The fixture starts with a positioned text block, quote with attribution, gold highlight block and an image zone. The second page is blank. Acceptance tests use separate database `manifest_feat028_test` and the actual authenticated Neon editor.

## Verification

- Five acceptance cases cover targeted block updates, saved blocks and word count, failed-save recovery, stale revisions and edits made during an in-flight save.
- Three focused unit cases cover invalid patches, line breaks and local-storage/acknowledgement failures.
- The regression run passed 387 tests across 70 files under Node 22, including the web production build and both app typechecks. Architecture checks passed. The final Solo Harness gate is recorded in [HANDOFF](../../HANDOFF.md).

## Android results

| Check | Observed result |
| --- | --- |
| Canvas entry and return | Opened from the text editor after pending saves; returning refreshed the primary text from the canvas/server revision. |
| Individual blocks | Edited text and quote bodies, changed attribution to `Canvas Writer`, and changed a highlight block from gold to sage. Other blocks and all image-zone attributes persisted unchanged. |
| New block and pages | Added a quote to blank page two, entered its body, and navigated back after saving. Both pages reopened with their own content. |
| Failed save | Removing the device's loopback API connection produced `Save failed` and `Retry save`; attempting page navigation showed `Changes not saved` and stayed on the page. |
| Recovery | After force-stopping the app and restoring the API connection, opening the canvas restored `This canvas draft survives a failed save.` as `Unsaved`. Saving acknowledged the draft. |
| Conflict | A competing save through the actual API changed the primary text to `Remote canvas version.`. The stale native save showed `Save conflict`, retained `Keep my conflicting canvas draft.`, and did not overwrite Postgres. |
| Explicit discard | `Keep local draft` cancelled the confirmation without losing the edit. Confirming `Use saved page` loaded the server version; returning to the text editor showed that refreshed version. |

Postgres records two pages and 19 words after the explicit conflict resolution. [Persisted data](postgres.json), [canvas](canvas.png), [failed save](failed-save.png), [restored draft](recovered.png), [conflict](conflict.png) and [block sheet](block-sheet.png) provide synthetic review evidence.

## Review fixes

- Corrected exact optional-property types and kept save/storage errors visible inside the block sheet.
- Set `Saving…` before awaiting draft persistence so the visible save state is current.
- Replaced the stale text editor `Web only` badges with `Canvas` for quote/highlight blocks and `Preview` for image zones.
- Dismissed Gboard's first-run handwriting tutorial and disabled stylus handwriting on the review emulator. This was review-device setup, not an app change.

## Scope

Text, quote attribution and highlight block colour can be edited individually. New text, quote and highlight blocks can be added. Other block content, image zones and geometry are preserved. Editing a body's plain text replaces formatting only in that block; the sheet explains this before editing.

Dragging, resizing, image editing and iOS review remain outside this slice. FEAT-027 hosted Google consent remains a separate open review.
