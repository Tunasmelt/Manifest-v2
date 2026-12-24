# Handoff

## Current state — 2026-12-24

- ISS-100 fixed: FEAT-045 REQ-140–144 renumbered to REQ-161–165, so `harness analyze` is clean across all features. Reopened red with owner approval against a temporary stub of the FEAT-045 modules and migration (the harness keys tests by name, so renamed tests had to fail first); the unchanged code was restored, frozen as `FEAT-045-b2`, verified (9 frozen + 185 unit) and accepted. FEAT-045 harness state lives in the Manifest-interaction worktree.
- FEAT-036 (mobile public profiles, follows, collections) is **verified, not accepted** on `feat/feat-036-mobile-discovery`, baseline `FEAT-036-b1`: 5 frozen cases + 185 unit tests pass, none skipped or missing. Branch merges main at `60b8189` (fonts, interaction system, FEAT-045/046); full suite 507 tests / 99 files, typecheck, lint (0 errors), architecture, lockfile and builds pass. Device review stays deferred by the owner: **REQ-148.b, 149.b, 150.b open; do not run accept without it.** The prepared APK in [the review](reviews/feat-036/README.md) predates the main merge and needs a rebuild before review. FEAT-035's device review is also still open.
- FEAT-048 (mobile flow content guard) is **verified, not accepted** on `feat/feat-048-mobile-flow-guard`, baseline `FEAT-048-b1`: 4 frozen + 188 unit. The Neon editor refuses a blocks-only save over flow content (409) unless the save sends `replaceFlow: true`, which only the web editor's Undo of a conversion (FEAT-046 REQ-160) does; mobile Reader, text editor and canvas show flow pages as read-only paragraphs. Full suite 514/101 and builds pass. REQ-167.b device review open. Full flow editing on mobile is still FEAT-047.

## Earlier state — 2026-12-20

- FEAT-046 (web flow editor) is **accepted** at `7115f73` on `claude/gracious-babbage-gfxyya`, draft PR #15 (not merged), baseline `FEAT-046-b3`: 17 frozen cases + 182 unit tests. A Chromium review of the production build found caret data loss, a no-op corner resize and overflow splicing; fixed as ISS-101–103 through two owner-confirmed reopens. No Neon change applied. [Evidence](reviews/feat-046/README.md). Harness state for FEAT-046 lives only in that cloud container; ISS-100 (FEAT-045 duplicate REQ IDs) still deferred.

## Earlier state — 2026-12-15

- FEAT-035 is **automatically verified, not accepted**, at `c7f49ac` on `feat/feat-035-mobile-sharing`, baseline `FEAT-035-b1`: five frozen cases plus all 143 unit tests passed, no skips/missing tests. Full regression passed 434 tests/86 files after a frozen dependency re-link and warmed Node compilation resolved the unchanged FEAT-030 lint subprocess timeout. Workspace types, lint (17 existing mobile/38 web warnings), architecture, lockfile, web/Functions builds and Android export/build passed. Audit: 1,443 locked versions, zero findings. [Evidence and deferred review](reviews/feat-035/README.md). [GitHub quality runs](https://github.com/Tunasmelt/Manifest-v2/actions/workflows/quality.yml?query=branch%3Afeat%2Ffeat-035-mobile-sharing).
- Added author draft-link copy/open and collaborator invite/role change/confirmed revoke, plus invited-editor text/canvas opening through existing authenticated open/shared APIs. Actual writes remain server-authorized and existing recovery retains forbidden/conflicting local work. Publication/sharing management remains author-only; comments retain SPEC/FEAT-011's public-only policy. Only `expo-clipboard ~7.0.1` was added; unrelated lockfile resolutions were preserved.
- The owner explicitly chose “Continue local work; review device later” on December 14. **REQ-145.b, REQ-146.b and REQ-147.b remain open; do not run accept without that review.** Prepared uninstalled debug APK `%TEMP%/manifest-feat035-review/manifest-feat035-review.apk`, package `com.manifest.app.sharingreview`, SHA-256 `79df4c62d21c4145eee17a38876310db1f54d4d784aeb0f2aca1ef192fb35cf0`. Packaged current-source bundle hash matches `2297280e613bff5a31235e8fccd2319fbb36c7b860911b7beb757bd26ade1b3b`, and native clipboard class inclusion is checked. Recheck isolated review API availability before device review; its last recorded expiry is December 20. Use disposable identities/documents and preserve the owner's existing apps/writing.
- Production, main and Firebase Spark were not changed by this slice; no hosted account, document, migration or deployment was created. External native build settings/manifest/lockfile were restored byte-for-byte. One temporary clipboard junction in `C:/m18/apps/mobile/node_modules` remains because automatic approval review blocked removal with only “blocked by policy”; details are in the review. Android 16 KB/release compatibility remains FEAT-044. Next action is FEAT-035 device review and acceptance; FEAT-036 is the next planned feature. FEAT-034's pushed closeout `d15ff63` passed [GitHub CI](https://github.com/Tunasmelt/Manifest-v2/actions/runs/49109191562).

- FEAT-034 is accepted at `9ff5ebe` on `feat/feat-034-mobile-publication`, baseline `FEAT-034-b1`: four frozen cases plus all 140 unit tests passed, no skips/missing tests. Bounded full regression passed 426 tests/84 files; workspace types, lint (17 existing mobile/38 web warnings, zero errors), architecture, lockfile, web/Functions builds and Android export/build passed. [Physical review, artifact hashes and coverage boundaries](reviews/feat-034/README.md). [GitHub quality runs](https://github.com/Tunasmelt/Manifest-v2/actions/workflows/quality.yml?query=branch%3Afeat%2Ffeat-034-mobile-publication).
- Native owner controls reuse the existing publication/schedule/cancel APIs and save flow. Physical Pixel review passed typed save, private/draft/public, rollback, preserved first publication, local scheduling/cancellation, rejected-request input retention, and real conflict blocking/recovery after process death. Final debug APK `ebe9c97d05044e8b45a7c8c6ab236b0a0adfc71e382aff3f4564291501d85855` is separately installed as Manifest Publication Review; its packaged current-source bundle matches the export. The disposable account was signed out/deleted, its two documents removed, temporary credentials cleared, and external native package/label configuration restored. The owner's original Manifest Review app/accounts/writing were preserved.
- Production, main and Firebase Spark are unchanged; no new hosted deployment or migration was needed. Android's observed 16 KB native-library compatibility warning is explicitly tracked under FEAT-044, not treated as release clearance. FEAT-035 draft links/collaborators is next; no merge is implied. FEAT-033 closeout `2261ee5` is pushed and its [GitHub CI passed](https://github.com/Tunasmelt/Manifest-v2/actions/runs/49104837108).

- FEAT-033 is accepted at `319cd3e` on `feat/feat-033-hosted-auth`, baseline `FEAT-033-b1`: three frozen cases plus all 138 unit tests passed, no skips/missing tests. Clean regression passed 420 tests/82 files; workspace types, web lint (existing warnings), architecture, lockfile and hosted builds passed. [Hosted review and private-credential evidence boundaries](reviews/feat-033/README.md). [GitHub quality runs](https://github.com/Tunasmelt/Manifest-v2/actions/workflows/quality.yml?query=branch%3Afeat%2Ffeat-033-hosted-auth).
- Fixed the real Google callback bug by letting the installed Neon SDK exchange its bound verifier before the ordinary app guard. Hosted Google protected access/reload/sign-out and physical Pixel Google/process-restoration/cancellation/cold-warm rejection checks passed. Owner confirmed actual email receipt, Android/web resets, onboarding and private old/new password checks. Managed disposable-account checks independently returned INVALID_OTP and OTP_EXPIRED after natural expiry, preserving the original password; the disposable identity was deleted. No passwords or OTPs were captured. These owner-performed credential results are not represented as automated UI assertions.
- Latest [HTTPS review site](https://manifest-feat032-review-ors4tgfyc-wades-projects-a38ed0c8.vercel.app), Vercel Preview `dpl_2EMbdVBekWwtFKYoYPYaaBvNpEyK`, uses isolated Neon `review-feat-033` / `br-noisy-term-bewm6brw`. Backend expires December 20 at approximately 14:52 Dubai. Installed Android package `com.manifest.app.review` keeps the earlier review relay origin; its unchanged `/auth/mobile` route remains trusted. Production, main, Firebase Spark and existing production apps were not changed. FEAT-034 mobile publication controls is the next slice; no merge is implied by closeout.

- FEAT-032 on `feat/feat-032-hosted-review` is accepted at source `adac871` against `FEAT-032-b1`: three frozen cases and all 137 unit tests passed, none skipped or missing. Full regression passed 416 tests across 80 files; workspace types, lint (existing warnings), architecture, lockfile and Functions build passed. Deployment checks also passed under Node 24. [Complete hosted review, deployment IDs, endpoint settings and runbook](reviews/feat-032/README.md). [GitHub quality runs for this branch](https://github.com/Tunasmelt/Manifest-v2/actions/workflows/quality.yml?query=branch%3Afeat%2Ffeat-032-hosted-review).
- Named non-production Neon branch `review-feat-032` (`br-soft-sound-bem2kn3m`) has separate profile/editor/publish deployment-1 APIs, Auth, public avatars, private document images and its own schedule. Twelve unchanged migrations applied with checksum history and repeat no-op. [Vercel Hobby HTTPS Preview](https://manifest-feat032-review-hi0s6vx98-wades-projects-a38ed0c8.vercel.app) passed onboarding, literal typing, autosave/reload and signed-out Reader/media. A draft scheduled for 10:39:00 UTC actually published at 10:39:01.305 UTC. Review branch expires December 20 at 16:00 Dubai; frontend connectivity ends then unless deliberately renewed.
- Production is unchanged: main still has only the December 4 publish deployment 1, with original Auth/storage settings; Firebase billing remains untouched. The new Vercel review project's required initial provider-labelled Production slot was bootstrapped without backend credentials; the actual reviewed application is its separate Preview. No existing hosting project, main merge, mobile installation or production deployment occurred. Temporary sessions were signed out, the fixed-password browser test identity deleted, and temporary credential files removed. FEAT-033 real Google/email authentication is next; no Google consent, reset-email delivery or release-device success is inferred from this slice.

- FEAT-031 on `feat/feat-031-web-polls-focus` exposes owner poll creation and a persistent focus frame around the existing editor. Polls retain page IDs through reorder and reject stale ID/index pairs transactionally. Browser review passed real typing, focus entry/Escape/button exit, keyboard restoration, failed poll retry, retained failed edits, save/reload and public Reader reopening. The actual Next route returned 409/400/401 for stale/malformed/signed-out requests without extra writes. [Evidence](reviews/feat-031/README.md).
- Browser review fixed duplicate ProseMirror model versions that broke literal typing, and light text on the light canvas. Final full regression passed 412 tests across 78 files; scoped lint, architecture, lockfile gate and Functions types/build passed. Exact-version audit: 1,442 versions, zero findings. Solo Harness accepted source `38472cf` against `FEAT-031-b1`: four frozen cases and all 136 unit tests passed, none skipped or missing. Production unchanged; no merge/deployment requested. FEAT-032 is the next roadmap slice, with any hosted work requiring a named non-production environment.

- The owner authorized CI installation and failure repairs. The active `.github/workflows/quality.yml` passed [hosted run 49037649081](https://github.com/Tunasmelt/Manifest-v2/actions/runs/49037649081) at source `c75a0d7`: frozen install, lint, typechecks, architecture, lockfile gate, clean-Postgres bootstrap, **406 tests across 75 files**, web/Functions builds, Android export and strict audit all passed. [Failure history, repairs and evidence](reviews/feat-030/ci-follow-up.md).
- FEAT-030-S1/S2 affected versions are remediated through reviewed scoped overrides, Turbo/Zod upgrades and four small compatibility patches. The downloaded hosted audit reports **1,437 locked versions, zero findings**, matching the local lockfile hash. The original 151-ID inventory remains historical evidence. No audit failures are suppressed. The 61 lint warnings retain their bounded follow-ups; old baseline and device limitations remain separate obligations.
- Production is unchanged. The workflow has contents-read permission, disposable local Postgres and no deployment step or production credentials. Dependencies and lockfile changed only on feature branches; nothing is merged into main or deployed.
- FEAT-030's original Solo Harness acceptance at `3b9afbc` (4 frozen + 129 unit cases) and FEAT-027's gate below are historical after these CI/dependency commits. The hosted suite includes all frozen acceptance cases and 134 unit tests, but does not manufacture refreshed harness status. [Initial slice review](reviews/feat-030/README.md).

## FEAT-030 original Solo Harness gate reconciliation

| Features | Current evidence at `3b9afbc` | Remaining boundary |
| --- | --- | --- |
| FEAT-030 | Accepted `FEAT-030-b1`, 4 frozen + 129 unit cases, no skips/missing | Local acceptance includes explicit open security/CI obligations; it is not release clearance. |
| FEAT-027 | Freshly verified `FEAT-027-b1`, 5 frozen + 129 unit cases, no skips/missing | Hosted Google consent and iOS remain open. |
| FEAT-001–025 | All their behavior tests pass in the 401-test regression; historical gate refresh preflight finds different frozen bytes in global-setup.ts, local-auth.ts and vitest.config.ts | Old snapshots contain mixed LF/CRLF; normalized text matches current files. No new baseline or freshness is claimed. FEAT-025 is also in accepted state. |
| FEAT-028–029 | Behavior tests pass in the regression; historical accepted baselines retained | This CLI cannot directly verify accepted states. Required lifecycle confirmation remains an owner action. |
| FEAT-026 | Three existing frozen token/contrast cases pass | No recorded local baseline; complete primitive/screen device evidence remains FEAT-041. |

- `.gitattributes` now pins current runner/support files to CRLF across platforms; acceptance files remain LF. A checkout with core.autocrlf=false reproduced all three current runner/support hashes exactly. Guarded source files and frozen tests have no Git diff.
- The initial FEAT-001 refresh detected its old mixed-ending bytes and marked it invalid before running tests. Supported `restore FEAT-001`, `verify FEAT-030` (detecting the temporarily displaced shared bytes), and `restore FEAT-030` recovered the diagnostic states and exact current worktree. Both returned to verified; final FEAT-030 verification/acceptance ran afterwards. No manual state edit or manufactured red occurred.
- Full regression, builds and export ran against the functional implementation committed in `8c8bb39`; `3b9afbc` adds only the byte-format pin and reconciliation documentation. Final gate runs use `3b9afbc`. Web build ID and Android bundle hash are in the review.
- Owner boundary: edit_guard's R-guarded rule says “Only the harness CLI or a human edits it.” The owner explicitly authorized the `.github/**` installation and CI repairs, now completed above. Historical baseline lifecycle reconciliation remains a separate obligation.

- FEAT-029 on `feat/feat-029-web-onboarding` removes the web onboarding bypass, preserves safe destinations through auth and onboarding, and exposes retryable profile failures. Four assertion-red cases were recorded and frozen as `FEAT-029-b1`. Local browser review passed new-account onboarding, saved-editor restoration, reload and failure recovery against actual Neon handlers and dedicated Postgres. The full regression passed 394 tests across 72 files, including the web build and app typechecks; scoped web lint, architecture and lockfile checks passed. [Review evidence](reviews/feat-029/README.md). Solo Harness accepted source `741ceaf` against `FEAT-029-b1`: four frozen cases and all 126 unit tests passed, with none missing or skipped. Production is unchanged; no merge is requested.
- [ROADMAP.md](ROADMAP.md) and PHASES retain FEAT-031–044 as planned work. Prior feature gates are historical evidence unless explicitly refreshed against the current candidate.

- FEAT-028 on `feat/feat-028-mobile-canvas` adds individual text, quote and highlight block editing, attribution/colour controls and block creation to the native canvas. It builds on the pushed FEAT-027 branch; neither branch has been merged into main.
- Local Android review passed save/reopen, block preservation, page navigation, failed-save recovery after restart, stale-revision conflicts, explicit discard confirmation and text-editor refresh on return. The full regression passed 387 tests across 70 files, including web build and both app typechecks; architecture checks passed. [Review evidence](reviews/feat-028/README.md) and Postgres snapshots are synthetic and local. Solo Harness accepted `FEAT-028-b1` at `c5a74cd`, with five frozen cases and 123 unit tests passing.

- FEAT-025 removes the Firebase runtime, legacy adapters, Functions source, rules, project configuration and dependencies. Neon is the application backend.
- Merge commit 4246c5e integrates GitHub main at 7bcbe8f, including FEAT-026 tokens, native primitives, fonts and mobile styling, with the Neon flows.
- Under Node 22, Solo Harness refreshed and verified FEAT-001 through FEAT-025 against local Postgres. FEAT-025-b2 passed nine frozen cases and 117 unit tests. Web builds without a configured editor API, web/mobile/Functions typechecks, the Neon Functions build and architecture checks passed.
- Tests use dedicated loopback databases and ephemeral EdDSA sessions with a local JWKS server. Pure Reader contrast and writing-streak assertions were preserved.
- Studio read failures surface an error, web sign-out uses Neon Auth, and sitemap data is loaded at request time.
- FEAT-025 is merged into main at `4dab7de`. FEAT-027 adds native system-browser Google sign-in through Neon's challenge/verifier protocol and the fixed `/auth/mobile` relay. The local Android auth, onboarding, editing, Reader, Library, Explore, comments and polls review is complete; [screenshots and Postgres evidence](reviews/feat-027/README.md) record the observed results.
- Device review fixed Windows Metro hashing, Android selection/highlight persistence, Reader/status-bar colours, highlight contrast and comment action targets. The final 379-test regression, workspace typechecks, architecture checks and web build pass. Solo Harness verified `FEAT-027-b1` at `7be9cdd`: five frozen cases and 120 unit tests passed. Real Google consent and iOS remain open.
- Verification and resource changes were local. No hosted deployment was performed.


The Stop hook rewrites the auto block below. Read it at session start; never @-import it.

## FEAT-028 review

- Five new assertion-red acceptance cases were recorded and frozen as `FEAT-028-b1`. The controller preserves later edits during acknowledgements, scopes durable drafts by author/document/page and rejects invalid or wrong-page acknowledgements.
- Android changed text and quote bodies, attribution and highlight colour, and added a quote to page two. The original image zone and geometry stayed unchanged. The Postgres snapshot records two pages and 19 words after conflict resolution.
- Removing the loopback API connection showed save failure and blocked page navigation. Force-stopping and reopening restored the draft, and saving after reconnection acknowledged it. A competing Postgres revision remained unchanged by the stale mobile save; keeping the local draft and explicitly discarding it were both reviewed.
- Text-body editing replaces formatting only in the edited block, as stated in the sheet. Dragging, resizing, image editing and iOS remain outside this slice. FEAT-027 hosted Google consent remains open. No production deployment or billing changes were made.
- Solo Harness accepted source `c5a74cd` against `FEAT-028-b1`: five frozen cases and all 123 unit tests passed, with no missing or skipped tests. A tool restart interrupted the first verification; its database-startup retry failed before collection, and verification passed after Postgres answered a query. No tests were weakened or changed.
- Final APK embedded bundle SHA-256: `746222CFCAD48B6B9281B57C25C09089EE035C6E9E7694BCAD09149DA59E1DA7`. Its hash matches the repository export. Installed-artifact checks confirmed `Canvas`/`Preview` badges and that pending text `Text saved before opening canvas.` reached the canvas as saved content.

## FEAT-027 review

- Local native OAuth used an explicitly labelled protocol contract, SecureStore and the real API handlers against dedicated Postgres. Browser cancellation, new-user onboarding, existing-user Home, sign-out and cold restart passed. This does not establish real Google identity verification.
- Android created, renamed, edited and reopened two Journal pages with 16 words; Library state filters and Explore search/read-time filtering passed. Reader restored page two, bookmark and the `second` highlight at offsets 2–8; comments persisted and deleted, and poll votes cast, switched and withdrew.
- A native hardware Backspace attempt left Reader text unchanged. The keyboard stays suppressed while Android selection works. Shared highlight fill/text pairs participate in the independent WCAG contrast checks.
- The current native build is a local review artifact, using loopback APIs. Hosted Google consent needs the user's interactive account sign-in. No production deployment or billing change was made; the existing Firebase project remains on Spark.
- A separate APK export with the managed Neon Auth URL reached the real accounts.google.com sign-in page for Neon Auth after correcting emulator DNS. The browser is awaiting the user's private sign-in and consent; no successful hosted session exchange is claimed. App content continues to use dedicated local Postgres.

## FEAT-004 review

- Solo Harness verified source commit `2a70c82` on `feat/feat-004` against frozen baseline `FEAT-004-b1`. The full local suite passed 56 tests. Web and mobile typechecks and the Functions build passed.
- Browser review exercised email signup and login, profile provisioning through the actual Auth trigger, username and interests onboarding, the HTTP-only cookie, protected redirects, password reset, and the Google popup against the Firebase emulators.
- The Android JavaScript bundle exported successfully for debug. Device sign-in and restart persistence remain open under REQ-018.a. Native Google sign-in needs configured OAuth clients and a development build.
- The Windows Android debug build reached native CMake, where Ninja failed to regenerate its build manifest. The build also reported an object path past CMake's Windows limit. The Android JavaScript bundle and native Java and Kotlin compilation had passed.
- Automatic execution review blocked launching the local Metro server and preparing the alternate embedded Android test build. The device review still needs a development build and configured Google OAuth clients.

## FEAT-005 review

- Solo Harness verified source commit `dae8831` on `feat/feat-005` against `FEAT-005-b1`. All eight frozen cases and 20 unit tests passed. The full 66-test run also passed before the mobile navigation guard was added.
- Browser review against the Firebase emulators covered document creation, autosave and reload, offline edits saving on reconnect, and a failed save showing an error and retaining the edit until the next successful save.
- The Functions emulator accepted an authenticated document creation and rejected a signed-out request. Both app typechecks, the Functions build, and the Android JavaScript debug export passed. The Functions emulator used host Node 26; the build targets Node 22.
- REQ-023.b still needs an on-device run of editing, Back with pending changes, and canvas preview. FEAT-005 remains verified. Its branch is based on `feat/feat-004`.
- Follow-up emulator review ran the mobile Firebase initialization and shared data layer against local Auth, Firestore, and Functions under `demo-manifest`. Signup fired `onAuthUserCreated` and created the profile and username reservation without seeding. The callable created a private document, saved text and counts, updated metadata, appended and reordered pages, and persisted page and document deletion. Signed-out, other-user, direct counter, stale, and invalid writes were rejected.
- The follow-up ran the mobile data layer in Node with the platform adapter stubbed. The Android screen and canvas preview review stays open. No live Firebase resources or billing settings changed.

## FEAT-006 review

- Solo Harness accepted source commit `ae5fd3a` on `feat/feat-006` against `FEAT-006-b1`. All four frozen cases and 21 unit tests passed. The full suite passed all 71 tests.
- Browser review placed and resized an image zone, rejected text named as a PNG, rendered a validated image after reload, and confirmed removal of the Storage object. Web avatar upload persisted after reload.
- The mobile avatar callable rejected signed-out and invalid requests, then persisted a valid image and profile URL. Both app typechecks, the Functions build, and Android JavaScript debug export passed. Android photo picker and canvas rendering still need a device run.
- Verification used only the `demo-manifest` Firebase emulators. The live project remains on Spark. The branch is based on `feat/feat-005`.

## FEAT-007 review

- Solo Harness accepted source commit `7bc2622` on `feat/feat-007` against `FEAT-007-b1`. All seven frozen cases and 22 unit tests passed. The full suite passed all 79 tests.
- Browser review covered the guarded state PATCH, the editor state toggle, the scheduling and cancellation controls, rollback to private, and the first published time. A direct invocation of the built scheduler handler published a due draft with the editor closed. Replaying it kept the first published time.
- The mobile publication callable rejected signed-out requests, a different user, and a private-to-public transition. The owner could publish through draft. Both app typechecks, the Functions build, and Android JavaScript debug export passed. The native state menu still needs a device run.
- The scheduler is configured for a one-minute interval. Local review invoked the handler explicitly, and live scheduler delivery remains untested. The Firebase project remains on Spark. The branch is based on `feat/feat-006`.

## FEAT-008 review

- Solo Harness accepted source commit `996b18c` on `feat/feat-008` against `FEAT-008-b1`. All seven frozen cases and 23 unit tests passed. The full suite passed all 87 tests.
- Browser review rendered a valid draft link in a fresh signed-out session. A wrong token and the same link after rollback denied the draft. Inviting a viewer added the item to Shared with me. Revocation removed the item and ended reader access.
- The mobile reader and shared library callables passed against local Firebase. Both app typechecks, the Functions build, and the Android debug JavaScript export passed. The mobile reader and library screens still need a device run.
- Legacy inline draft tokens move to private storage when the author opens sharing controls, grants access, or changes publication through the trusted service. Existing collaborator entries without library pointers appear after the author saves their grant through the new sharing controls. No bulk migration or live deployment ran. The live Firebase project remains on Spark.

## FEAT-009 review

- Solo Harness verified source commit `2a704cf` on `feat/feat-009` against `FEAT-009-b1`. All eight frozen cases and 25 unit tests passed. The full suite passed all 97 tests.
- REQ-040.a passed in Chrome against local Firebase. The public reader saved and restored a highlight, re-anchored it after a page edit, toggled a bookmark, changed paper tone and font size, turned to page three, and restored that position after reload. A signed-out reader could read the public pages.
- The mobile callable loaded and saved highlights, bookmarks and progress against local Firebase. Both app typechecks, the Functions build, and the Android debug JavaScript export passed. See the Android UI follow-up for the REQ-040.b screen review.
- Verification used only demo Firebase emulators. The live project remains on Spark. The branch is based on `feat/feat-008`.

## FEAT-010 review

- Solo Harness verified source commit `5e2a935` on `feat/feat-010` against `FEAT-010-b1`. All nine frozen cases and 26 unit tests passed. The full suite passed all 107 tests.
- Chrome review against the demo Firebase emulators covered signed-out Explore and search, the signed-in search palette, read-time filtering, ordered collection notes, follow and unfollow counts, and the public-only Following feed.
- The actual Firestore profile trigger refreshed author summaries and search tokens. The mobile discovery callable passed Explore, search and authenticated Following, including signed-out denial for Following. Both app typechecks, the Functions build and the Android JavaScript export passed. The Functions emulator ran on host Node 26 and the build targets Node 22.
- See the Android UI follow-up for the mobile Explore portion of REQ-047.a.
- Verification used only the `demo-manifest` Firebase emulators. The live Firebase project remains on Spark. The branch is based on `feat/feat-009`. Legacy Supabase paths remain during the migration, with cleanup planned in FEAT-014.

## FEAT-011 review

- Solo Harness verified source commit `98a64e1` on `feat/feat-011` against `FEAT-011-b1`. All six frozen cases and 27 unit tests passed. The full suite passed all 114 tests.
- Chrome used the web editor to create a poll on a draft. After publication the reader changed its vote and restored the correct tally after reload. The comments panel posted and deleted a comment, and the document count followed both writes. Signed-out readers could list public comments and were denied writes.
- The Firebase client SDK exercised public comments and polls, an authenticated vote, comment deletion, and signed-out write denial through the callable used by mobile. Both app typechecks, the Functions build and the Android JavaScript export passed. The Functions emulator ran on host Node 26 and the build targets Node 22.
- See the Android UI follow-up for the mobile comments and polls portion of REQ-052.a.
- Verification used only the `demo-manifest` Firebase emulators. The live Firebase project remains on Spark. The branch is based on `feat/feat-010`. Legacy Supabase paths remain during the migration, with cleanup planned in FEAT-014.

## FEAT-012 review

- Solo Harness accepted source commit `4605431` on `feat/feat-012` against `FEAT-012-b1`. All five frozen cases and 28 unit tests passed. The full suite passed all 120 tests.
- Chrome exercised Studio creation, renaming, chapter ordering, chapter titles and notes, cover upload and cleanup, publication, rollback, and deletion. Signed-out readers saw only public chapters and followed chapter navigation. Both Firestore and the rendered anthology reflected document deletion.
- Both app typechecks and the Functions build passed. The Functions emulator ran on Node 26 and the build targets Node 22. Verification used only the `demo-manifest` Firebase emulators. The live Firebase project remains on Spark. The branch is based on `feat/feat-011`.

## FEAT-013 review

- Solo Harness verified source commit `75f55a0` on `feat/feat-013` against `FEAT-013-b1`. All six frozen cases and 29 unit tests passed. The full suite passed all 127 tests.
- Chrome checked two editor saves accumulating on the same local date, exclusive Studio lanes, the dashboard calendar and streak, and document engagement figures. Trusted highlight creation and removal updated the stored document counter.
- The local Functions emulator accepted a mobile editor save with its time zone and returned the author's sessions, document counts, and archive from `authorHome`. The callable denied a signed-out request. Both app typechecks, the Functions build and the Android JavaScript export passed.
- REQ-061.a still needs on-device review of mobile Home after an editor save. Existing documents without highlight or poll vote counters display zero until a trusted mutation initializes those counters. The Functions emulator ran on Node 26 and the build targets Node 22.
- Verification used only the `demo-manifest` Firebase emulators. The live Firebase project remains on Spark. The branch is based on `feat/feat-012`.

## FEAT-014 review

- Solo Harness verified source commit `7c72dff` on `feat/feat-014` against `FEAT-014-b1`. All six frozen cases and 29 unit tests passed. The full regression suite passed all 133 tests.
- The cleanup removed the shipped Supabase clients, generated types, migrations, dependencies and lockfile entries, and the AI assist route, panel and triggers. An offline frozen install passed.
- `pnpm check:architecture` passed on the workspace. Intentional bad fixtures also confirmed that upward imports, direct and transitive client access to Firebase Admin, and fabricated catch results are rejected.
- The production web build, both app typechecks, Functions build, and Android JavaScript export passed. Chrome against the production web build exercised the demo Firebase flows for discovery, following, comments, polls, anthologies, writing sessions, Studio and dashboard. Mobile Firebase callables passed local checks. The Functions emulator used Node 26 and the build targets Node 22.
- All verification used local `demo-manifest` Firebase emulators. The live Firebase project remains on Spark. The branch is based on `feat/feat-013`.

## FEAT-015 review

- Solo Harness accepted source commit `684a252` on `feat/feat-015` against `FEAT-015-b1`. All four frozen cases and 30 unit tests passed. The full regression suite passed all 138 tests.
- Chrome checked that a same-tab reload recovered unsent text, synced it through the Firebase revision check, and kept a stale draft visible while Firestore retained the newer text.
- Recovery covers existing page content in the web editor. The roadmap leaves offline navigation and mobile editing for later slices.
- Both app typechecks, the Functions build, and architecture checks passed. Verification used the `demo-manifest` Firebase emulators. The live project remains on Spark. The branch is based on `feat/feat-014`.

## FEAT-016 review

- Solo Harness accepted source commit `5ee1dc5` against `FEAT-016-b1`. All four frozen cases and 31 unit tests passed. The full regression suite passed all 143 tests.
- The mobile data layer restored a locally stored draft and saved it through the real `editDocument` callable on the `demo-manifest` Auth, Firestore, and Functions emulators. A stale save was rejected and the newer Firestore text persisted.
- The emulator review used a filesystem adapter for device storage. Native AsyncStorage restart and editor UI interaction remain unverified. The slice covers existing page text after an authorized online load.
- Both app typechecks, the Functions build, architecture checks, and the Android release JavaScript export passed. The Android development export hit a Windows path error. The live Firebase project remains on Spark. The branch was created from GitHub `main` at `ccdfe9c`.

## FEAT-017 review

- FEAT-016 merged through PR #3 and this branch starts from GitHub `main` at `15887d8`.
- Solo Harness verified `FEAT-017-b1` with five frozen cases and 32 unit tests. The full regression suite passed all 149 tests. Both app typechecks, the Functions typecheck, architecture checks, and the Android release JavaScript export passed.
- The editor schema and `manifesteditor` Function ran on the disposable `feat-017-preview` branch in Neon project `cold-block-07615407`. The runtime role can read and write editor rows and cannot change the schema.
- Chrome exercised Firebase sign-in, Neon-backed creation, autosave, reload, and stale draft preservation. The mobile HTTP client and draft helpers exercised the same hosted API using real Firebase sign-in. The native editor UI and restart remain open under REQ-074.a.
- The smoke test deleted its temporary Firebase Auth accounts and Neon rows. Editor previews are opt-in. The production Firestore data path and Firebase billing settings were left in place.

## FEAT-018 review

- The Neon editor preview can append a blank page, switch between pages, and save each page independently. Reopening restores the page order. The migration preserves existing FEAT-017 pages at position zero.
- Solo Harness verified `FEAT-018-b1` with three acceptance cases and 33 unit tests using local Postgres and the demo Firebase emulators. The full regression suite passed all 153 tests. Both app typechecks, the Functions typecheck, architecture checks, and the Android JavaScript export passed.
- Chrome covered appending with a pending edit, editing both pages, switching pages, reopening in order, checking the persisted totals, and switching between pages with matching mobile block IDs.
- A locally built APK on the Android emulator signed in through Firebase Auth, appended and selected a second page, autosaved both edits to Postgres, and reopened both pages in order after restarting the app.
- Apply `functions/neon/002-pages.sql` to the target preview database before deploying the updated Neon editor function. FEAT-018 uses the existing preview opt-in settings. Production stays on Firebase Spark.

## Web UI follow-up

- Restored Tailwind CSS compilation in Next.js. Chrome against the demo Firebase emulators rendered Explore, the public Reader, and the signed-in Dashboard with generated layout and theme utilities.
- The terms and privacy pages still contain private-beta placeholder copy. Live scheduled publication and production web flows still need verification.

## Android UI follow-up

- The Android emulator used demo Firebase Auth, Firestore and Functions. Explore passed title search, the read-time filter and the Following feed. Library displayed owned and shared documents and opened them in the editor and Reader respectively.
- Reader displayed the saved highlight on the correct word, saved a bookmark, turned to page two and restored the reading position after reopening. The new highlight control opened the removal confirmation, and the callable confirmed the deletion. The comments sheet loaded an existing comment, posted a new one and confirmed its deletion after reopening. Poll voting updated the displayed counts when casting, switching and withdrawing a vote.
- Restored NativeWind styling and fixed the Expo Router tab names. Added the app's root route and confirmed a signed-in cold launch reached Home with the session intact on Android.
- Installed and launched a separate production-configured APK on the Pixel 9 Pro XL. Firebase project `manifest-7fd34` has a Firestore database and responds to Auth configuration requests. The production callable endpoints returned HTTP 404. Production stays on Spark.

## FEAT-019 review

- The Neon preview create screens show the signed-in author's documents, with title, page count and last update. The API returns 20 documents per page, with document ID breaking update-time ties.
- Solo Harness verified `FEAT-019-b1` with three frozen cases and 35 unit tests. The full regression suite passed all 158 tests. The web, mobile and Functions typechecks passed.
- Chrome and the Android emulator each opened a listed document and rendered both saved pages. Both loaded the final document after the first 20. Chrome preserved the typography preset while paging, and Android refreshed the list after returning from the editor.
- Apply `003-document-list.sql` after the earlier preview migrations to index the list query. Verification used demo Firebase emulators and local PostgreSQL. Production stays on Firebase Spark.

## FEAT-020 review

- Owners can rename private Neon preview documents from the web and mobile editors. Title changes update the document list while preserving saved pages and their revisions.
- Solo Harness verified `FEAT-020-b1` with three frozen cases and 36 unit tests. The full regression suite passed all 162 tests. Web, mobile and Functions typechecks and the architecture checks passed.
- Chrome and the Android emulator each renamed a document, saw the title in the preview list, and reopened it with its original page content. Verification used the demo Firebase emulators and local PostgreSQL. Production stays on Firebase Spark.

## FEAT-021 review

- Owners can reorder pages in the private Neon editor preview. Page positions change atomically, and page content, revisions and document totals are preserved. A stale reorder after an append returns a conflict.
- Chrome passed drag and keyboard reordering. The Android emulator passed reordering with the page movement controls. Both kept the moved page selected and reopened the document in the saved order.
- Solo Harness verified `FEAT-021-b1` with three frozen acceptance cases and 37 unit tests. All 166 regression tests, the web, mobile and Functions typechecks, and architecture checks passed.
- Verification used local Postgres and the demo Firebase emulators. The feature uses the existing preview opt-in and database migrations. Production stays on Firebase Spark.

## FEAT-022 review

- Owners can confirm deletion of a page in the private Neon editor preview. Deletion compacts page positions and updates document totals while keeping surviving page revisions. The API rejects outdated page revisions and keeps at least one page.
- Chrome and the Android emulator canceled and confirmed deletion and reopened the document with two surviving pages. Chrome retained selection and saved a pending edit on a surviving page. Android selected the next surviving page.
- Solo Harness verified FEAT-022-b1 with four frozen acceptance cases and 38 unit tests. All 171 regression tests passed, along with the web, mobile and Functions typechecks and architecture checks.
- Verification used local Postgres and the demo Firebase emulators. The preview uses the existing database migrations. Production stays on Firebase Spark.

## FEAT-023 review

- Owners can confirm permanent document deletion from the private Neon preview list. The API deletes the document and its pages together, keeps other documents and writing history, and rejects outdated document revisions.
- Chrome and the Android emulator canceled and confirmed deletion, refreshed the list, and confirmed that the other document survived. Chrome also surfaced a stale revision and preserved the pagination cursor and typography preset after deleting from the second page.
- Solo Harness verified FEAT-023-b1 with three frozen acceptance cases and 39 unit tests. All 175 regression tests passed, along with web, mobile and Functions typechecks and architecture checks.
- Verification used local Postgres and the demo Firebase emulators with the existing migrations. The hosted preview runtime role needs DELETE on manifest_editor.documents before deployment. Production stays on Firebase Spark.

## FEAT-024 review

- Owners can change typography on existing private Neon preview documents on web and mobile. Preset changes recalculate read time without changing page content, page revisions, word count or writing history.
- Chrome and the Android emulator changed presets and reopened with Magazine selected. The saved page remained intact in both previews.
- Solo Harness verified FEAT-024-b1 with three frozen acceptance cases and 40 unit tests. All 179 regression tests passed, along with the web, mobile and Functions typechecks and architecture checks.
- Verification used local Postgres and the demo Firebase emulators with the existing migrations. Production stays on Firebase Spark.

<!-- auto:start -->
Updated: 2026-12-12T23:57:35.298Z
Branch: feat/feat-031-web-polls-focus · HEAD 38472cf
Last commits:
- 38472cf feat(FEAT-031): wire web polls and persistent focus editing
- 3b6f650 docs: record successful hosted CI and dependency remediation
- c75a0d7 fix(ci): remediate dependency advisories with tested compatibility patches
Features:
- FEAT-001: verified (baseline FEAT-001-b2)
- FEAT-002: verified (baseline FEAT-002-b3)
- FEAT-003: verified (baseline FEAT-003-b4)
- FEAT-004: verified (baseline FEAT-004-b6)
- FEAT-005: verified (baseline FEAT-005-b4)
- FEAT-006: verified (baseline FEAT-006-b3)
- FEAT-007: verified (baseline FEAT-007-b3)
- FEAT-008: verified (baseline FEAT-008-b4)
- FEAT-009: verified (baseline FEAT-009-b4)
- FEAT-010: verified (baseline FEAT-010-b4)
- FEAT-011: verified (baseline FEAT-011-b4)
- FEAT-012: verified (baseline FEAT-012-b4)
- FEAT-013: verified (baseline FEAT-013-b3)
- FEAT-014: verified (baseline FEAT-014-b2)
- FEAT-015: verified (baseline FEAT-015-b3)
- FEAT-016: verified (baseline FEAT-016-b3)
- FEAT-017: verified (baseline FEAT-017-b3)
- FEAT-018: verified (baseline FEAT-018-b2)
- FEAT-019: verified (baseline FEAT-019-b2)
- FEAT-020: verified (baseline FEAT-020-b2)
- FEAT-021: verified (baseline FEAT-021-b2)
- FEAT-022: verified (baseline FEAT-022-b2)
- FEAT-023: verified (baseline FEAT-023-b2)
- FEAT-024: verified (baseline FEAT-024-b2)
- FEAT-025: accepted (baseline FEAT-025-b2)
- FEAT-027: verified (baseline FEAT-027-b1)
- FEAT-028: accepted (baseline FEAT-028-b1)
- FEAT-029: accepted (baseline FEAT-029-b1)
- FEAT-030: accepted (baseline FEAT-030-b1)
- FEAT-031: accepted (baseline FEAT-031-b1)
Active run: FEAT-031-feature-dev-02 (returned)
<!-- auto:end -->
