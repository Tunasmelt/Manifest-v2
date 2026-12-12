# Phases

- Phase 1 — Foundation: FEAT-001, FEAT-002, FEAT-003, FEAT-004
- Phase 2 — Writing: FEAT-005, FEAT-006, FEAT-007, FEAT-008
- Phase 3 — Reading and discovery: FEAT-009, FEAT-010
- Phase 4 — Interaction: FEAT-011, FEAT-012, FEAT-013
- Phase 5 — Cleanup: FEAT-014
- Phase 6 — Offline recovery: FEAT-015, FEAT-016
- Phase 7 — Neon migration: FEAT-017 text editor preview, FEAT-018 multiple preview pages, FEAT-019 private preview document list, FEAT-020 preview document titles, FEAT-021 preview page reordering, FEAT-022 preview page deletion, FEAT-023 preview document deletion, FEAT-024 preview typography
- Phase 8 — Neon backend (ADR-008). Work lands on branch `neon/integration`, which merges to main only when the phase is complete; until then features still on Firebase may not work there. Each step reopens an existing feature with `reopen-red` unless marked new. In order:
  1. (done) FEAT-002 Postgres data layer: connection pool, `DbError` from SQL errors, keyset pagination, migration runner, local Postgres test foundation
  2. (Android local review complete under FEAT-027; hosted Google consent and iOS open) FEAT-004 Neon Auth on web and mobile; profiles and usernames in Postgres, with reserved usernames enforced by the database
  3. (done) FEAT-017–024 Neon editor: replace Firebase token checks with Neon Auth sessions and make it the only editor (no preview opt-in)
  4. (done for ported data) FEAT-003 Access control: authorisation on every API route and Object Storage bucket policies, replacing Security Rules
  5. (done) FEAT-006 Image and avatar upload to Object Storage
  6. (done) FEAT-005 Remaining document and page behaviour: format, image zones, mobile canvas preview
  7. (done, no code change) FEAT-015, FEAT-016 Page recovery against Postgres revisions; web and mobile already replay through the Neon editor since FEAT-017
  8. (done, deployed to `main`; REQ-030.b browser review open) FEAT-007 Publish pipeline with a Neon schedule trigger
  9. (done, migration on `main`) FEAT-008 Draft links and collaborators
  10. (done, migration on `main`) FEAT-009 Reader, highlights, bookmarks
  11. (done, migration on `main`) FEAT-010 Explore with Postgres full-text search, follows, collections
  12. (done, migration on `main`) FEAT-011 Comments and polls
  13. (done, migration on `main`) FEAT-012 Anthologies
  14. (done, no migration) FEAT-013 Writing sessions, streaks, studio and dashboard
  15. (done; merged to main) FEAT-014 and FEAT-025 Remove Firebase: legacy source, configuration and dependencies removed. Tests use local Postgres and signed Neon sessions. The design system from FEAT-026 is integrated with the Neon flows.
- Design system — FEAT-026 merged from main into the Neon migration branch, preserving the tokens, native primitives, fonts and mobile screen styles.
- Native authentication and mobile review — FEAT-027 adds system-browser Google OAuth through Neon's challenge/verifier protocol, a fixed HTTPS callback relay and SecureStore session restoration. Android review uses dedicated local Postgres; hosted Google consent and iOS require separate evidence.
- Mobile canvas editing — FEAT-028 edits individual text, quote and highlight blocks through the existing Neon save route, preserving images and geometry. Local drafts are scoped to author/document/page, and stale revisions require explicit resolution. Dragging, resizing and image editing remain later work.
- Later (not specified yet): offline navigation, notifications, ePub export, soundscapes, discover-similar, mobile canvas editor steps 2–5, Expo 54 upgrade (Next 16 done under ADR-009)
