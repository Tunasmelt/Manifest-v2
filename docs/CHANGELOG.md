# Changelog

Append-only, newest last, with IDs.

## Before kickoff (Apr–Aug 2026, on Supabase)
Condensed from the old top-level `CHANGELOG.md`; full detail is in git history.
- Apr 2026: monorepo scaffold (Turborepo + pnpm), shared packages, Next.js 15 web and Expo 52 mobile skeletons, design tokens.
- May–Jun 2026: publish pipeline (three content states, draft link, scheduled publish via pg_cron, rollback), immersive reader, explore and landing, archive resurface, smart explore, comments and polls, anthologies, studio, dashboard, streaks, focus mode, AI assist, UI QA sweep.
- 2026-08-30: git initialised and pushed as Manifest-v2; ESLint made to run; `next build` fixed; image upload checks moved to file bytes; mobile Google sign-in added; scheduled publish set to every minute; Milestones 5, 6, 9, 10 re-audited (docs were stale, not code); M8 mobile canvas step 1 (static Skia preview) with `@shopify/react-native-skia@1.12.4`; tentap chosen for mobile text editing (not installed).
- Known gaps carried into this spec: mobile reader uses inline styles; collection page and publish modal partly built; discover-similar missing; Supabase never set up.

## 2026-11-30 — kickoff: spec + harness
- Installed Solo Harness v3 (`.claude/`, `docs/`, `CLAUDE.md`); config adapted for pnpm, Windows and the Firebase emulators.
- Spec for merging this repo with the "Manifest v1" rewrite onto Firebase: SPEC (35 terms), ARCHITECTURE (COMP-01..10), ADR-001..006, PHASES, FEAT-001..014.
- Test foundation: root Vitest, `tests/support/global-setup.ts` starts auth, Firestore and Storage emulators (project `demo-manifest`); `firebase.json`; deny-all placeholder rules until FEAT-003.
- No app code changed; Supabase code still in place until FEAT-014.

## 2026-11-30 — FEAT-002 Firebase data layer

- Added browser, server and mobile Firestore client factories, validated record access, and Firebase error classification with network-only retry.
- Added cursor pagination ordered by creation time and document ID. The cursor still works after its document is deleted.
- Kept the existing app data paths during the feature-by-feature Firebase migration.

## 2026-11-30 — FEAT-003 Security Rules

- Replaced the deny-all placeholders with Firestore access rules for profiles, username reservations, documents, pages, personal records, and collections.
- Restricted Storage uploads to the caller's own image folders with a 10 MiB limit and supported image content types.
- Kept document deletion on the trusted recursive path planned in FEAT-005 and actual upload byte validation in FEAT-006.

## 2026-11-30 — FEAT-004 Auth and profiles

- Added Firebase sign-in, profile provisioning, atomic username claims and profile interests.
- Added Firebase session cookies and onboarding redirects on web. Mobile uses persistent Firebase Auth and native Google Sign-In.
- Existing feature data paths move over in their assigned slices. Web and native sign-in remain explicit review gates.

## 2026-12-02 — FEAT-005 Documents and pages

- Moved document creation, author listing, page editing, ordering, and deletion to Firestore.
- Document creation writes the private document and first page together. Trusted writes validate page content and update counts and reading time.
- Connected web document creation and autosave, and mobile creation, library, editor, and canvas preview to the Firebase data layer.

## 2026-12-02 — FEAT-006 Image and avatar upload

- Added validated Firebase Storage uploads and recorded intrinsic image dimensions separately from canvas geometry.
- Removing or replacing a saved image zone cleans up the previous object after the page save.
- Avatar uploads on web and mobile update the profile and authored documents. Local review uses Firebase emulators on the demo project.

## 2026-12-02 — FEAT-007 Publish pipeline

- Moved web and mobile document state transitions to an author-only Firebase service.
- Added scheduling and cancellation for drafts. The one-minute handler rechecks each due draft inside a transaction and preserves its first published time on retries and republication.
- Kept the live Firebase project on Spark and exercised the publish pipeline with the local emulators.

## 2026-12-03 — FEAT-008 Draft links and collaborators

- Moved draft tokens into private Firestore records while preserving existing links. The trusted reader checks the token and draft state before returning pages.
- Added author-managed roles and revocation by username. Each grant updates the document and the collaborator's library together.
- Added a Shared with me section in web Studio and the mobile library. Collaborators without the editor role open shared documents in the reader.

## 2026-12-03 — FEAT-009 Reader, highlights, bookmarks

- Saved Firebase highlights by page and block. Readers reopen highlights at the exact quote when it moves, and deleted or ambiguous quotes remain unanchored.
- Added idempotent bookmarks and saved reading progress on web and mobile. Bookmark totals update with the bookmark record.
- Shared five paper tones across both readers and checked text contrast at 4.5:1 or higher.

## 2026-12-03 — FEAT-010 Explore, search, follows, collections

- Connected web and mobile Explore to Firebase with published-time cursors and filters for mood and read time.
- Updated public search tokens on publication, title edits, and author profile changes.
- Added atomic follow counts and a public-only Following feed. Web profiles and collections show public documents, with collections preserving editor order and notes.

## 2026-12-03 — FEAT-011 Comments and polls

- Connected the web comments panel and mobile comments sheet to public Firestore documents. Comment authors can delete their own comments, and the document count updates with each write.
- Connected the web poll creator and both readers to polls attached to pages. Each signed-in reader has one vote per poll, and changing or retracting it updates the tallies in the same transaction.

## 2026-12-03 — FEAT-012 Anthologies

- Connected Studio anthology management and public reading to Firebase. Authors can order their own documents and add chapter titles and notes.
- Applied the document publication transitions to anthologies and filtered nonpublic chapters from the public volume.
- The trusted document deletion flow removes the document from its anthologies before deleting it.

## 2026-12-03 — FEAT-013 Writing sessions, streaks, studio and dashboard

- Recorded words added on the writer's local date in the same transaction that saves a page. Web and mobile use shared calendar-date streak logic.
- Connected Studio groups, dashboard engagement counters, and the mobile Home writing activity and document summaries to Firebase.

## 2026-12-03 — FEAT-014 Firebase-only cleanup

- Removed the Supabase runtime, generated database types, migrations and dependencies. The web and mobile apps use their Firebase data paths directly.
- Removed the AI assist route, editor panel and entry points.
- Added executable workspace import, Firebase Admin boundary and fabricated fallback checks.

## 2026-12-03 — FEAT-015 Same-tab page recovery

- The web editor keeps unsaved page content in the current tab and can restore it after reload.
- Recovered edits use the original Firebase page revision. The editor keeps stale content visible and labels the conflict.

## 2026-12-03 — FEAT-016 Mobile page text recovery

- The mobile editor stores unsaved page text on the device and can restore it when the same account reopens the document.
- Compatible edits sync through the Firebase revision check. The editor labels conflicting text and keeps it available to copy.

## 2026-12-04 — FEAT-017 Neon text editor preview

- The opt-in web and mobile previews use Firebase accounts and a Neon Function to create, reopen, and save private text documents in Postgres.
- A save checks the page revision and updates the page, document totals, and writing activity together. The editors retain their draft recovery behavior in the preview.
