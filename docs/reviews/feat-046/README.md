# FEAT-046 review — 2026-12-20

Accepted at `7115f73` on `claude/gracious-babbage-gfxyya` (PR #15), baseline `FEAT-046-b3`.

## Automated
| Check | Result |
|---|---|
| `harness verify FEAT-046` | 17/17 frozen cases (REQ-155–160, EC-1–7, ISS-101–103), unit suite 182/182, none skipped/missing |
| Web typecheck, `check:architecture` | pass |
| CI `quality` | 96/97 files at `eeea45f` (only ISS-102 red, then fixed) |

## Browser review (Chromium, production `next build`, local Postgres + local editor/API/JWKS handlers; no Neon)
| Area | Result |
|---|---|
| Typing, Enter, Backspace, Up/End, Home | text lands at the caret |
| Ctrl+A, Ctrl+B, ArrowRight, type | marks applied, text appended, nothing lost |
| Selection toolbar marks, heading, link validation (`javascript:` rejected) | pass |
| Photo tray upload → insert float figure (40 %, left) | pass |
| Corner-handle resize | 40 % → 54 %, persists after reload |
| Drag photo body to move (REQ-157) | moved before the drop paragraph, persists |
| Overflow, 40 paragraphs | page 1: 01–33, page 2: 34–40 + typed END, in order; editor follows the caret |
| Viewer opening the editor URL | 404 |
| Console errors | none (font CORS noise excluded) |

## Issues found and fixed in this review
- ISS-101: keypress inserted at a stale ProseMirror selection after native caret moves (data loss). Fixed: read the DOM selection first.
- ISS-102: corner resize did nothing. The first ISS-102 test searched for the handle inside `topLevelOf(img)`; reopened (owner-confirmed) to search within the float figure. Fixed: a `::after` corner on the selected frame resizes; body drags stay moves.
- ISS-103: keys typed during a new-page append spliced into another paragraph. Fixed: overflow moves after the page is appended.

## Not reviewed / follow-ups
- Block-page conversion with Undo notice (REQ-160) and the published reader (REQ-159) were covered by frozen tests only, not in the browser.
- Photo tray panel is unstyled (no visible heading, raw file input) and the editable area shows a black outline: cosmetic, not filed yet.
- ISS-100 (FEAT-045 duplicate REQ IDs) remains deferred.
