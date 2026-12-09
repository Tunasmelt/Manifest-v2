# FEAT-001 — Core logic

## Intent
One tested home for the pure rules every surface shares, ported from Manifest v1 where it fits the block model.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-001 | Count words in a page's blocks and estimate read time per typography preset | COMP-01 |
| REQ-002 | Decide which content-state transitions and scheduled publishes are allowed | COMP-01 |
| REQ-003 | Turn a document's title, excerpt and author username into search tokens | COMP-01 |
| REQ-004 | Read an uploaded image's width and height from its bytes | COMP-01 |
| REQ-005 | Expose typography preset data and the mood vocabulary | COMP-01 |

## Acceptance
- REQ-001.a: words in text, quote and highlight blocks are counted; image zones count zero
- REQ-001.b: read time uses the preset's words-per-minute and is at least 1 minute for any non-empty document
- REQ-002.a: private→draft, draft→public, public→draft and draft→private are allowed; private→public is rejected
- REQ-002.b: a scheduled publish is allowed only for a draft with a time in the future
- REQ-003.a: tokens are lowercase, unique, without punctuation or stop words, capped at 50
- REQ-004.a: JPEG, PNG and WebP fixtures return their real width and height
- REQ-005.a: novel, journal and magazine each define family, size, line height and words-per-minute
- REQ-005.b: the mood vocabulary is a fixed list and unknown moods are rejected

## Edge cases
- EC-1: an empty document has zero words and zero read time
- EC-2: unsupported or truncated image bytes return null instead of throwing
- EC-3: TipTap JSON with nested marks and lists still counts every word once

## Issues
Test-only reopen (ISS-99). FEAT-025 removes the Firebase emulator test foundation. Re-record the carried behaviour checks against local Postgres and locally signed Neon sessions. No product requirement changes.

## Paths
- packages/core/package.json (planned)
- packages/core/src/index.ts (planned)
- packages/core/src/reading.ts (planned)
- packages/core/src/content-state.ts (planned)
- packages/core/src/search.ts (planned)
- packages/core/src/image.ts (planned)
- packages/core/src/constants.ts (planned)
- tests/acceptance/feat-001-core.test.ts (planned)
- tests/acceptance/fixtures/pixel.jpg (planned)
- tests/acceptance/fixtures/pixel.png (planned)
- tests/acceptance/fixtures/pixel.webp (planned)
- tests/acceptance/fixtures/pixel-lossless.webp (planned)

## Open questions
- none
