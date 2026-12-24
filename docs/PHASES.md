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
  8. (code merged to GitHub main; REQ-030.b browser review open) FEAT-007 Publish pipeline with a Neon schedule trigger. Hosted trigger configuration and observed delivery are separate checks.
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

## Remaining slices — planned on 2026-12-12

The project review found integration and release gaps after FEAT-028. [ROADMAP.md](ROADMAP.md) defines dependencies, completion evidence, the findings-to-feature mapping and deployment boundaries. FEAT-029 is accepted; FEAT-030 hosted CI and dependency remediation pass, with historical harness/warning follow-ups recorded in HANDOFF. FEAT-031 web polls/focus mode is implemented and locally reviewed. FEAT-032's isolated APIs and FEAT-033 hosted web/Android authentication are reviewed; HANDOFF records final gates and credential-review boundaries. FEAT-034 mobile publication controls is implemented and physically reviewed against isolated hosted APIs; [its review](reviews/feat-034/README.md) records scheduling, failure/recovery and artifact evidence. FEAT-035 draft links/collaborators is implemented locally with device review explicitly deferred by the owner; [its review](reviews/feat-035/README.md) records the remaining acceptance checks. FEAT-036 public profiles/follows/collections is implemented locally with device review deferred as well; [its review](reviews/feat-036/README.md) records that separate gate. FEAT-037 is the next planned feature. FEAT-037–044 remain reserved roadmap IDs, not implemented features or harness baselines.

| Phase | Order | Slices |
| --- | --- | --- |
| 9 — Release blockers | First | FEAT-029 web onboarding; FEAT-030 lint/dependency/CI quality gates and harness reconciliation; FEAT-031 web poll creation and focus mode |
| 10 — Hosted verification | After the blocker fixes | FEAT-032 hosted Neon APIs and HTTPS review environment; FEAT-033 real Google/email authentication and session return |
| 11 — Mobile feature parity | Local work can proceed after FEAT-030; hosted proof waits for Phase 10 | FEAT-034 publication; FEAT-035 draft links/collaborators; FEAT-036 public profiles/follows/collections; FEAT-037 anthologies; FEAT-038 dashboard; FEAT-039 canvas image zones; FEAT-040 canvas movement/resizing |
| 12 — Release readiness | After the relevant product slices | FEAT-041 iOS/Android/web accessibility and device review; FEAT-042 public pages and setup/release documentation; FEAT-043 operational recovery/health/logs; FEAT-044 reproducible signed mobile releases |

Merging pushed branches is an integration milestone, not proof of deployment. The review recorded GitHub main at `4dab7de` and the pushed FEAT-028 branch at `b871bb8`, including FEAT-027. This plan performs no merge, deployment or billing change. Keep the existing Firebase project on Spark.

- Later backlog outside these release slices: full offline navigation, notifications, ePub export, soundscapes, discover-similar and framework upgrades. Remaining canvas work is now tracked explicitly in FEAT-039/040. Any framework upgrade still needs its own scoped decision; Next 16 is already done under ADR-009.
