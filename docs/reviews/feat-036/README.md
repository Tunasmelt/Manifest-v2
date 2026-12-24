# FEAT-036 — Mobile public profiles, follows and collections

## Scope and review boundary

Reuse the existing discovery APIs for public profiles, public writing, follows, Following and curated collections. No migration, server policy, dependency or hosted configuration change is planned. Production and Firebase Spark remain unchanged.

The owner previously chose local work with device review later. FEAT-035's three physical review requirements remain open independently; FEAT-036's REQ-148.b, REQ-149.b and REQ-150.b will also remain open until actual device evidence exists. A compiled artifact or HTTP test does not establish native navigation, touch behavior or a completed device review.

## API details preserved

- A follow response's followingCount belongs to the caller. The target author's followingCount must not be replaced by that value.
- Author writing uses real publication cursors and filters by author. Public results omit private/draft documents, draft tokens and collaborator grants.
- Reader author entry resolves the opened public document's owner ID through existing public discovery. A missing public resolution reports unavailable; it does not inspect private writing.
- Following returns the latest documents up to its explicit limit, without a cursor. An empty feed does not prove the caller follows nobody.
- Collection index returns the latest ten collections; detail preserves server entry order and editor notes while omitting unpublished writing. No collection-management capability or extra pagination is inferred.

## Progress

Five mapped tests failed on assertions against the original controller stubs, with dedicated loopback `manifest_feat036_test`, actual HTTP handlers, existing migrations and locally signed JWKS sessions working. Solo Harness recorded/froze `FEAT-036-b1`; no infrastructure failure was counted as red. The follow fixture deliberately gives the target two following edges and the caller one, catching incorrect count replacement. Implementation and final gates are in progress.

Implemented controllers and native routes now pass the five frozen HTTP/Postgres cases plus three sequential unit slices. Author pages, collection index/detail and viewer-keyed Following use the same tested controllers. Following refreshes on selection/focus instead of loading once. Native focus wrappers wait for the real pending action before a fresh active-focus read; sibling author/document targets avoid nested-button propagation. Reader author navigation stays in the existing tone-aware chrome row. Only the new public route groups bypass the account redirect/overlay; authenticated tabs keep their existing guard.

Source review also found a cross-screen race: returning to Following before a follow request finished could refresh it too early. The author route now defers removal while that mutation is pending and disables the swipe gesture for that interval, then allows navigation after success or failure. Read-only loading still permits leaving. This navigation guard needs the same deferred device review as the rest of the native UI.

Workspace typechecks pass after correcting an optional avatar URI type. Lint passes with 16 existing mobile warnings (previously 17), 38 existing web warnings and no new warnings in the added files. The added pending-follow navigation guard also passes a fresh mobile typecheck and scoped author-page lint with zero warnings.

Full regression passed **442 tests across 88 files** in 213.93 seconds. Node 22 compilation caching and a standalone Reader/canvas lint preflight were used before the serial `pnpm exec vitest run --maxWorkers=1`, following FEAT-035's Windows startup findings. The preflight had zero errors; the full suite's existing 45-second lint subprocess check passed unchanged. No frozen test, timeout or rule was edited. HANDOFF records web/Functions build results and the final committed candidate's automated harness gate; the device-review requirements remain separate.

## Prepared Android artifact

- Separate package `com.manifest.app.discoveryreview`, label **Manifest Discovery Review**, debug-signed. No installation or device-data change was performed.
- Artifact: `%TEMP%/manifest-feat036-review/manifest-feat036-review.apk`; SHA-256 `cb3d155623e58b83c0b81bd3cd188b5d90ae2826c219f592cebb3f397f92e749`.
- Packaged bundle SHA-256 exactly matches the current-source export: `80311a8eb0d9378e792993003ea5350ffba9310dc65eab5ef2805e68d9656e8e`. The carried native clipboard class remains present for FEAT-035 controls; no new native dependency was added.
- Export uses only the inherited isolated FEAT-034/033 review API/Auth/reader configuration. The last recorded backend expiry is December 20 at approximately 14:52 Dubai; availability must be rechecked before later review. No new hosted resources or credentials were created.
- Temporary external-cache application ID, label and dependency manifest were restored byte-for-byte. The pre-existing FEAT-035 clipboard junction was reused and left unchanged; its previously blocked cleanup was not retried. Native 16 KB compatibility and signed release reproducibility remain FEAT-044.
- Compilation and bundle verification are build evidence only. Public-route behavior, navigation timing and touch/layout review remain open on actual devices.

## Deferred device checks

Review profile navigation from cards and the public Reader, signed-out direct author/collection routes, actual avatar/names/counts, public paging and Reader return. Exercise missing/empty/failed loads, follow/unfollow and Following refresh on return (including Back during a pending mutation), unknown relationship retry, self/signed-out mutation guards and rapid taps. Check the latest-ten collection index, ordered notes/entries, author navigation and omission of rolled-back documents after refresh. Use only synthetic identities/content on a named isolated review backend; no existing personal writing should be changed.

FEAT-035 remains a separate open review. Once a device is available, its behavior can also be reviewed on a later artifact, but its automated gate must be refreshed against that actual candidate before acceptance.
