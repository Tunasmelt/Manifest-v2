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

## 2026-12-04 — FEAT-018–024 Neon editor preview
- FEAT-018: add, edit and reorder-on-reopen multiple pages in a private preview document.
- FEAT-019: list and reopen private Neon documents on web and mobile.
- FEAT-020: name a private preview document.
- FEAT-021: reorder pages.
- FEAT-022: delete a page.
- FEAT-023: permanently delete a document and its pages.
- FEAT-024: change the typography preset.
- All run in Postgres through the Neon Function in `functions/neon`, with Firebase accounts until Phase 8 step 3.

## 2026-12-04 — ADR-008: Neon replaces Firebase (Phase 8)
- Firebase Spark has no Cloud Functions, so production callables answered 404. Decided to move all data, auth, storage and functions to Neon, feature by feature on `neon/integration`, and remove Firebase in FEAT-025.

## 2026-12-04 — FEAT-002 Postgres data layer (Phase 8 step 1)
- `packages/db/src/sql`: connection pool, transactions, validated row reads, keyset pagination, migration runner with checksums and an advisory lock, and `DbError` mapped from SQLSTATE and socket errors.
- Tests run on a local Postgres on port 55417 with one disposable database per feature.

## 2026-12-04 — FEAT-004 Neon Auth and Postgres profiles (Phase 8 step 2, web)
- Neon project `cold-block-07615407` linked with `neon init`; Neon Auth (Managed Better Auth) on branch `main` with email/password and Google.
- Profile API in `functions/neon` (`GET /v1/me`, `PUT /v1/me/username`, `PUT /v1/me/interests`) with a `manifest.profiles` table; the database enforces username rules and reserved names. `api-entry.ts` is the Neon Function entry.
- Web sign-up, login, Google, emailed-code password reset, onboarding and the route guard use `@neon/auth`; the Firebase session route, auth callback and `lib/firebase-auth.ts` are gone.
- ISS-2: real Neon Auth tokens carry the Auth origin as `iss`; web and the API check that origin.
- Auth error codes map to clear messages ("Wrong email or password.", "An account with this email already exists.").
- Checked end to end in the browser against Neon `main`. Mobile sign-in (REQ-018) is still on Firebase.

## 2026-12-04 — Web on Next 16 (ADR-009)
- `apps/web` on Next 16.5 and React 19.2 for `@neon/auth`; ESLint flat config; `next dev` no longer writes `AGENTS.md`.

## 2026-12-04 — FEAT-004 mobile sign-in on Neon Auth
- ISS-3: mobile email/password sign-up, sign-in, sign-out, emailed-code reset and onboarding call Neon Auth directly (`apps/mobile/lib/neon-auth.ts`), keeping the signed session cookie in `expo-secure-store`. Google on mobile is deferred (no Expo proxy in Managed Auth).
- Contract fixtures captured from the real service (`tests/contract/neon-auth/`) back the unit tests for token claims, error text and cookie extraction.
- Flow run-checked against Neon `main` with the mobile module in Node; screens rendered on Expo web. Device run of REQ-018.a still open.

## 2026-12-04 — FEAT-017 Neon editor on Neon Auth (Phase 8 step 3)
- ISS-1: the editor entry `functions/neon/index.ts` verifies Neon Auth access tokens (Auth origin as issuer); the Firebase verifier, the `Manifest-Web` assertion and `MANIFEST_NEON_WEB_SECRET` are gone.
- The Neon editor is the only editor: web forwards the session's access token, mobile sends `accessToken()`; the preview switch and Firebase document, page and publish calls in the editor screens are removed. Publishing, sharing, image zones and polls stay hidden until their Phase 8 steps.
- FEAT-018–024 frozen suites pass unchanged. Web checked end to end against Neon Auth `main` with a local editor entry: create, list, open, signed-out redirect, `Manifest-Web` rejected.

## 2026-12-04 — FEAT-003 Neon access policy (Phase 8 step 4)
- ISS-1: `functions/neon/access.ts` is the one access policy for the Neon API: `documentAccess` (owner, viewer, commenter, editor, public read), `documentChangeAllowed` (fixed owner, owner-only collaborators and content state, no private to public without draft), `ownRecordAccess`, `writingSessionChangeAllowed` and `storageUploadAllowed` (own folder, images only, up to 10 MiB).
- The Neon editor decides document access through it (read to open, manage to delete, write otherwise). Collaborators and public reads take effect when those records move to Postgres (steps 8–10); uploads use it in FEAT-006 (step 5).
- Security Rules stay in force for data still on Firebase until FEAT-025; their tests are carried.

## 2026-12-05 — FEAT-006 uploads on Neon Object Storage (Phase 8 step 5)
- ISS-1: buckets `document-images` (private) and `avatars` (public_read) in `neon.ts`; `functions/neon/storage.ts` wraps `@aws-sdk/client-s3` (path-style) and reads the image type from the bytes (JPEG, PNG, GIF, WebP).
- Editor: `POST /editor/images` and `GET /editor/images/{storagePath}` with a `manifest_editor.images` table; saves keep only images uploaded to that page and set their dimensions; removed images, pages and documents delete their objects. Profile API: `PUT /v1/me/avatar` with `avatar_url` on the profile; the previous avatar is deleted.
- Every upload passes FEAT-003 `storageUploadAllowed`. Web reads images through `/api/images/...` with the session token; mobile uploads avatars through the API. Author summaries are no longer copied; documents read the avatar from the profile.
- Lockfile: adds `@aws-sdk/client-s3`; pnpm also deduplicated eslint resolver entries left from the Next 16 lint upgrade.
- Tests use an in-memory object store. Run-checked on Neon `main` (buckets deployed 2026-12-05): private reads refused, public avatar reads, avatar replace and delete, byte-based type check.

## 2026-12-05 — FEAT-005 documents on the Neon editor (Phase 8 step 6)
- ISS-1: the web editor drops the former preview switch and its dead Firebase branches; the canvas offers text, image zone, quote and highlight blocks. Publishing, collaborators, focus mode and polls stay hidden until their steps.
- The mobile canvas preview opens through the Neon editor; mobile text saves keep non-text blocks.
- REQ-019 to REQ-022 run in the Neon editor (FEAT-017 to FEAT-024); a document's format is fixed at creation. The Firebase document tests stay as carried checks until FEAT-025.

## 2026-12-05 — FEAT-015, FEAT-016 page recovery on Neon (Phase 8 step 7)
- No code change: since FEAT-017 the web and mobile editors save, and replay recovered drafts, through the Neon editor's revision check (FEAT-017 REQ-073 and EC-1).
- Their frozen Firebase tests stay as carried checks; FEAT-025 ports them, with FEAT-005's, before removing `functions/src`.

## 2026-12-05 — FEAT-007 publish pipeline on Neon (Phase 8 step 8)
- `functions/neon/005-publish.sql` adds content state, draft token, scheduled and published times and mood to editor documents. `functions/neon/publish.ts` moves transition, schedule, cancel and scheduled publish to Postgres; the editor gains `publication`, `schedulePublish` and `cancelSchedule` commands and grants reads by stored content state.
- `neon.ts` declares the `publish` Neon Function and a schedule trigger every minute. Web publish actions use the Neon editor; the editor shows publish controls again.
- Firebase tests in `feat-007-publish.test.ts` stay as carried checks until FEAT-025. Not yet deployed to Neon `main`.
- Deployed to Neon `main` (2026-12-05): editor migrations 001 to 005, the `publish` function and its every-minute trigger. A live scheduled draft was published 56.5 s after its time with no local call.

## 2026-12-05 — FEAT-008 draft links and collaborators on Neon (Phase 8 step 9)
- `functions/neon/006-collaborators.sql` adds `manifest_editor.collaborators` (grant and library entry in one row, keyed to `manifest.profiles`). `functions/neon/sharing.ts` invites by username, revokes, lists collaborators and shared documents, and reads a document for the owner, a collaborator, anyone while public, or a draft-token holder while draft.
- The editor applies collaborator roles, adds `invite`, `revoke`, `collaborators` and `shared` commands, and serves `POST /editor/read` with or without a session. Web collaborator actions, the studio's shared list and draft links, the web and mobile reader and the mobile library use the Neon editor.
- ISS-2: the first Neon EC-1 test moved public straight to private, which REQ-027 forbids; it now rolls back through draft.
- `006-collaborators.sql` applied to Neon `main` (2026-12-05).

## 2026-12-05 — FEAT-009 reader, highlights and bookmarks on Neon (Phase 8 step 10)
- `functions/neon/007-reader.sql` adds highlights, bookmarks and reading progress (counts from joins). `functions/neon/reader.ts` saves, lists (re-anchored), recolours and removes highlights, sets bookmarks, and saves and reads progress; the editor exposes them as reader commands.
- The editor's image route serves signed-out readers of public documents and of drafts with their token; the web image proxy forwards them. Web and mobile readers use the Neon editor; `packages/db/src/highlights.ts` no longer imports Firebase.
- The local test Postgres was rebuilt at `C:\Users\user\.manifest-postgres` (Postgres 18.7, `start.ps1`) after a Temp cleanup removed the old one; every Neon-ported feature re-verified on it.
- `007-reader.sql` applied to Neon `main` (2026-12-05).

## 2026-12-05 — FEAT-010 explore, search, follows and collections on Neon (Phase 8 step 11)
- `functions/neon/008-discovery.sql` adds follows, collections and collection entries, a partial index for public documents and a GIN title index. `functions/neon/discovery.ts` lists and searches public documents (Postgres full-text search over current rows, so renames and unpublishing show at once), follows, the following feed, collections and profiles; the editor serves them at `POST /editor/discover`.
- Web explore, search and feed routes, collection and profile pages, the follow action and the sitemap, and the mobile explore tab, use the Neon editor. The sitemap no longer lists Firebase anthologies; the featured collection is the newest one.

## 2026-12-05 — FEAT-002 dropped-connection mapping
- `DbError.from` maps pg's codeless "Client has encountered a connection error and is not queryable" to `network`. pg throws it instead of 57P01 when the termination is seen before the next query, which made REQ-007.a fail in three verify runs; a repro gave that form 39 times in 40. Unit test added.

## 2026-12-06 — FEAT-011 comments and polls on Neon (Phase 8 step 12)
- `functions/neon/009-interactions.sql` adds comments, polls, poll options and poll votes (a vote can only name an option of its own poll; counts and tallies from `count(*)`). `functions/neon/interactions.ts` adds, lists and deletes comments, creates and lists polls, sets votes and reads counts; the editor serves them at `POST /editor/interact`.
- The web comment, poll and vote routes, the web reader's polls, and the mobile comments sheet and reader polls use the Neon editor; `packages/db/src/interactions.ts` no longer imports Firebase. Dashboard totals stay on Firebase until step 14.
- Run-check helpers in the session scratchpad were rebuilt after a Temp cleanup removed them.

## 2026-12-06 — FEAT-011 interactions migration on Neon main
- `functions/neon/009-interactions.sql` applied to Neon `main` in one transaction; tables, foreign keys and indexes checked afterwards.

## 2026-12-06 — FEAT-012 anthologies on Neon (Phase 8 step 13)
- `functions/neon/010-anthologies.sql` adds anthologies and their entries (one entry per document; deleting a document deletes its entries). `functions/neon/anthologies.ts` creates, renames, publishes and deletes anthologies and adds, reorders, titles and removes entries; the editor serves them at `POST /editor/anthology` and anthology covers at `/editor/images?anthologyId=`.
- The web anthology actions, studio anthologies page, anthology page and reader chapter navigation use the Neon editor; `packages/db/src/anthologies.ts` holds the types without Firebase.

## 2026-12-06 — FEAT-012 anthologies migration on Neon main
- `functions/neon/010-anthologies.sql` applied to Neon `main` in one transaction; tables, foreign keys and indexes checked afterwards.
- The anthology cover read checks ownership through `ownRecordAccess` (FEAT-003 access rule).

## 2026-12-06 — FEAT-013 studio, dashboard and writing sessions on Neon (Phase 8 step 14)
- `functions/neon/studio.ts` reads writing sessions, studio groups, dashboard totals (per-document `count(*)` of highlights, bookmarks, comments and poll votes) and the author home; the editor serves the `studio`, `dashboard`, `sessions` and `home` commands. No migration.
- The web studio and dashboard and the mobile home and profile use the Neon editor clients; the studio's draft links come from `studio` instead of paging `list`.

## 2026-12-09 — FEAT-025 Firebase removal and design integration
- Integrated the merged FEAT-026 design system with the Neon web/mobile backend changes.
- Removed Firebase packages, legacy data adapters, Functions code, rules and emulator configuration. Local tests use Postgres and locally signed Neon sessions.
- Preserved the carried assertions through Solo Harness test-only reopens and verified all 25 refreshed feature gates. FEAT-025 passed nine frozen checks and 117 unit tests under Node 22.
- Fixed Studio failure handling, Neon sign-out and request-time sitemap loading. Web production builds, all app typechecks, the Functions build and architecture checks passed.
- Android JavaScript export stalled at Metro startup. Fresh mobile device review remains open.

## 2026-12-10 — FEAT-027 native Google sign-in and Android review
- Added Neon OAuth challenge/verifier exchange through the system authentication browser, a fixed noncacheable HTTPS-to-app relay, and Google controls on native login and signup. Sessions remain in SecureStore.
- Completed the local Android auth/onboarding, editing, Reader, Library, Explore, comments and polls review against dedicated Postgres; screenshots and persisted data are in `docs/reviews/feat-027`.
- Fixed Metro's eager store hashing on Windows, Android Reader text selection and toolbar range retention, status-bar surfaces, comment action targets and highlight contrast. Added explicit Expo asset and crypto dependencies.
- Final regression passed 379 cases; workspace typechecks, architecture checks, web build and targeted contrast/auth checks passed. Real Google consent and iOS remain open pending separate evidence.

## 2026-12-12 — FEAT-028 mobile canvas editing
- Added editing for individual text, quote and highlight blocks, quote attribution, highlight colour and creation of new blocks. Existing image zones, geometry and untouched rich content are preserved.
- Added author/document/page-scoped local canvas drafts, revision-safe single-flight saves, retry controls and explicit conflict discard confirmation. The text editor flushes before opening the canvas and refreshes on return.
- Android review covered block saves, new blocks, page switching, failed-save recovery after restart, conflicts without overwriting the server, discard confirmation and return to the text editor. Evidence lives in `docs/reviews/feat-028`.
- The regression passed 387 tests across 70 files, including web build and app typechecks. Architecture checks passed. Production was not deployed or reconfigured; Firebase Spark remains unchanged.

## 2026-12-12 — Remaining feature plan
- Added ROADMAP with FEAT-029–044, dependencies, completion evidence and coverage for every main project-review finding.
- Added a draft FEAT-029 web onboarding spec. Reserved FEAT-030–044 in the roadmap; their specs and harness baselines are created when work starts.
- Reconciled PHASES/SPEC wording for native canvas continuation and the distinction between code merged to main and actual deployment. No app code, harness state, hosted resources or billing changed.

## 2026-12-12 — FEAT-029 web onboarding and route restoration

- Removed the Neon editor onboarding bypass; preserved safe return paths through login, signup, username and interests. Profile failures now expose a retryable response and onboarding retry.
- Four frozen assertion-red cases, three focused unit cases and a local browser/Postgres review cover onboarding, reload, document persistence and returning-account routes. Full regression passed 394 tests across 72 files; scoped web lint, architecture and lockfile checks passed. Solo Harness accepted `741ceaf` against `FEAT-029-b1`, with four frozen cases and 126 unit tests passing and none skipped or missing. Production unchanged.

## 2026-12-13 — FEAT-030 quality gates and reconciliation

- Fixed Reader captured mutation and canvas apostrophe lint errors without rule changes. Added bounded exact-version OSV scanning with fail-closed HTTP/format/deadline handling and CLI status codes. No dependency or lockfile changes.
- Full regression passed 401 tests across 74 files; workspace lint/typechecks, architecture, lockfile checks, web/Functions builds and Android JavaScript export passed. Warning inventory assigns follow-ups to all 61 warnings.
- OSV completed coverage of 1,452 locked versions: 151 advisory IDs across 43 affected versions. Findings remain open for remediation; no clean security gate is claimed. Added clean-checkout commands and an owner-installable CI workflow draft. Hosted CI and accepted-state/FEAT-026 harness limitations remain explicit. Production unchanged; final gate refresh is recorded in HANDOFF.
- Pinned current runner/support CRLF bytes across checkouts, preserving acceptance LF. A checkout hash probe passed. Historical FEAT-001–025 mixed-ending snapshots remain incompatible; diagnostic states were recovered with supported restore commands. Solo Harness accepted FEAT-030 at `3b9afbc` (4 frozen + 129 unit cases) and freshly verified FEAT-027 (5 frozen + 129 unit cases). No stale or unsupported historical gate is represented as fresh.

## 2026-12-13 — Hosted CI installation and failure repairs

- Installed the owner-authorized GitHub quality workflow. The first hosted failure exposed missing clean-runner databases; added a fixed-loopback bootstrap. The second run passed all checks except the strict audit, correctly reporting the original vulnerabilities.
- Remediated affected dependencies with reviewed version overrides, Turbo/Zod upgrades and small pnpm patches preserving Metro asset loading, URI decoding and legacy callback/sync cleanup. Five new compatibility tests reproduce and cover the API changes; patch and lockfile bytes are pinned across checkouts.
- Hosted run [49037649081](https://github.com/Tunasmelt/Manifest-v2/actions/runs/49037649081), source `c75a0d7`, passed every step: 406 tests/75 files, frozen installation, lint/types/architecture/lockfile, web/Functions builds, Android export and strict OSV audit. The downloaded artifact confirms 1,437 locked versions and zero findings, with the same lockfile hash as local verification. No audit suppressions, merge or production deployment.

## 2026-12-13 — FEAT-031 web polls and focus mode

- Wired existing owner poll creation and focus mode into the web editor. Focus preserves the mounted canvas/autosave, selected page/preset and visible save status; Escape/button exit restore keyboard focus. Polls default to the active page ID, retain failed forms, and reject stale ID/index placement inside the existing transaction.
- Real browser review found and fixed incompatible ProseMirror model copies that broke typing, plus low-contrast paper text. Verified typing before/during focus, failure retention/retry, saved reload and the reopened public Reader poll against dedicated local Postgres. Synthetic snapshot confirms two Journal pages, 22 body words and one page-two poll with two options.
- Full regression passed 412 tests across 78 files. Scoped lint, architecture, lockfile gate and Functions types/build passed; exact-version audit completed 1,442 versions with zero findings. Solo Harness accepted source `38472cf` against FEAT-031-b1: four frozen cases and 136 unit tests passed, none skipped or missing. Production unchanged.

## 2026-12-13 — FEAT-032 isolated hosted review

- Build profile, editor and publication APIs as self-contained Node 24 artifacts; declare their prebuilt Neon archives and remove profile cold-start DDL. Added a guarded review migration runner reusing existing advisory locks/checksums and all twelve unchanged migrations.
- Provisioned schema-only `review-feat-032` with isolated Auth/storage/functions/schedule and a separate Vercel Hobby HTTPS Preview. Real managed synthetic identities passed profile/document/media writes, unauthorized-write denial, browser onboarding, typing/save/reload and signed-out Reader/media. Observed schedule delivery at 10:39:01.305 UTC for a 10:39:00 UTC draft. [Deployment evidence and endpoint settings](reviews/feat-032/README.md).
- Full regression: 416 tests/80 files; workspace types, lint, architecture, lockfile and Functions build pass. Node 24 deployment checks pass separately. Solo Harness accepted `adac871`, FEAT-032-b1, three frozen + 137 unit cases, no skips/missing tests. Production/Firebase unchanged; no main merge. Review backend expires December 20. Real-account Google/email and mobile release reviews remain separate slices.

## 2026-12-13 — FEAT-033 hosted web/Android authentication

- Fixed web Google callback/session ordering through the installed SDK, preserving secure cookies and clean destinations while rejecting unbound/duplicate/malformed verifiers. Kept native relay behavior independent. Corrected reset copy to describe codes and conditional account delivery.
- Reviewed real managed Google on web and Pixel, protected access/reload, Android process restoration, sign-out, provider cancellation and cold/warm rejected callbacks. Owner confirmed real emails, private password changes, email sign-in and onboarding. Disposable managed-service tests proved invalid-code and natural-expiry rejection without changing the password; no OTP was read. [Evidence and confidence boundaries](reviews/feat-033/README.md).
- Accepted `319cd3e`, FEAT-033-b1: three frozen + 138 unit cases, no skips/missing tests. Full regression passed 420 tests/82 files; types, lint, architecture, lockfile and hosted web builds passed. Isolated review backend/HTTPS Preview and separately installed Android review package only; production and Firebase unchanged. FEAT-034 is next.

## 2026-12-13 — FEAT-034 mobile publication controls

- Added native author publication controls for private/draft/public, rollback, scheduling and cancellation, reusing existing APIs, shared command types and the current editor save flow. Refreshes publication metadata without replacing local writing; failed saves/requests retain acknowledged state and retry fields. Strict local date/time validation rejects invalid calendar/clock/DST-gap and non-future input.
- Physical Pixel review against isolated hosted APIs passed typed save/reopen, state transitions, retained publication history, Asia/Dubai schedule conversion, cancellation, invalid/rejected requests and real save-conflict blocking/recovery after process restart. Final separately installed debug artifact uses the existing design-system Button; its packaged bundle matches the current export. [Evidence and limitations](reviews/feat-034/README.md).
- Solo Harness accepted `9ff5ebe`, FEAT-034-b1: four frozen + 140 unit cases, none skipped/missing. Full bounded regression passed 426 tests/84 files; types, lint, architecture, lockfile, web/Functions and Android builds passed. Existing mobile lint warnings reduced from 22 to 17; no dependency change. Native 16 KB compatibility remains an explicit FEAT-044 release task.
- Removed the disposable hosted identity and both test documents, restored external native build settings, and preserved the owner's review app/writing. Production, main and Firebase Spark remain unchanged. FEAT-035 draft links/collaborators is next.

## 2026-12-15 — FEAT-035 local sharing implementation; device review deferred

- Added native author draft-link copy/open, invite/role change/confirmed revoke and truthful failure/retry state. Reused the existing APIs, save flow and draft recovery; invited editors can enter text/canvas editing while author publication/sharing controls stay hidden. Public-only comments policy is unchanged.
- Added Expo Clipboard 7.0.1 for SDK 52, preserving all unrelated dependency resolutions. Prepared a separately named, uninstalled debug APK containing the current-source bundle and native clipboard class; no device runtime success is inferred from compilation. [Artifact and review plan](reviews/feat-035/README.md).
- Solo Harness verified `c7f49ac`, FEAT-035-b1: five frozen + 143 unit cases, none skipped/missing. Full regression passed 434 tests/86 files; types, lint, architecture, lockfile, web/Functions and Android builds passed. A fresh frozen install and Node compilation cache resolved the existing lint subprocess's startup timeout without test/rule changes. Audit covered 1,443 versions with zero findings.
- Physical review was explicitly deferred by the owner; three review-only requirements remain open and the feature is not accepted. Production/Firebase Spark and hosted data/settings are unchanged. Native cache settings were restored; automatic approval review blocked removal of the temporary clipboard junction, which remains documented for later cleanup.

## 2026-12-13 — Interaction system: motion, loading and feedback
- Added `docs/INTERACTION.md` and `packages/config/interaction.ts`: durations, easing, press scale, stagger, loading thresholds (show after 150 ms, hold 400 ms, slow after 8 s), feedback timing and reduced-motion rules, with unit tests.
- Web: `--mf-*` motion variables and `.mf-*` classes in `globals.css`; `Button` with width-stable busy state, `Spinner`, `Skeleton` family, `ProgressBar`, `Toaster`/`toast()` with Undo and pause; route loading uses skeletons; the save indicator crossfades and settles.
- Mobile: `Spinner`, `ProgressBar`, `PressableScale`, `FadeIn`, `useLoadingIndicator`; `Button` loading keeps its width; toasts gain actions, persistent errors and background pause.
- Not reviewed on a device; existing screens adopt the components as they are touched.
- Softer type on web: Figtree replaces Geist for UI, DM Mono replaces JetBrains Mono, Fraunces renders with SOFT 100. The magazine typography preset keeps Geist via `--font-magazine`. Mobile adds `@expo-google-fonts/figtree` 0.4.1 and `@expo-google-fonts/dm-mono` 0.4.2 (approved) and uses the same faces; its magazine preset keeps Geist.
