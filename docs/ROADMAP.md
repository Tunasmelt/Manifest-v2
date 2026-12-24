# Manifest — remaining feature slices

Planned on 2026-12-12 from the project review. FEAT-029 is accepted; [browser evidence](reviews/feat-029/README.md) records the observed flows. FEAT-030 CI/dependency remediation passes; historical warning/harness follow-ups remain in [its review](reviews/feat-030/README.md). FEAT-031 polls/focus mode is implemented and locally reviewed in [its review](reviews/feat-031/README.md). FEAT-032's isolated APIs and FEAT-033's hosted web/Android authentication are reviewed in [FEAT-032](reviews/feat-032/README.md) and [FEAT-033](reviews/feat-033/README.md); [HANDOFF.md](HANDOFF.md) records final gates and GitHub state. FEAT-034 mobile publication controls is implemented and physically reviewed in [its review](reviews/feat-034/README.md). FEAT-035 draft links/collaborators is implemented locally with device review explicitly deferred; [evidence and open checks](reviews/feat-035/README.md). FEAT-036 public profiles/follows/collections is implemented locally with device review deferred; [evidence and open checks](reviews/feat-036/README.md). FEAT-037–044 remain planned and reserve IDs here. Create each remaining `docs/features/FEAT-NNN.md`, agree its interfaces and paths, and run `harness analyze` before its Solo Harness brief. Reserving an ID does not create a harness baseline or establish acceptance.

## Baseline at the project review, before FEAT-029

- GitHub main is `4dab7de`, including the Neon migration and FEAT-026 design integration. Pushed FEAT-028 branch `b871bb8` includes FEAT-027; both remain unmerged.
- Latest full regression: 387 tests across 70 files passed. FEAT-028 was accepted against five frozen checks and 123 unit tests. Workspace typechecks, Functions build, architecture and lockfile checks passed during the review.
- Lint failed with two mobile errors and 22 mobile warnings; web reported 39 warnings. The dependency audit ran out of memory, so dependency vulnerability status is unknown.
- Live Neon inspection found Auth, the two storage buckets, and an enabled one-minute publish trigger. Only `publish` was listed as a deployed function, dated December 4 and running Node 24. Editor/profile API deployment and complete hosted app connectivity remain unverified; the code builds for Node 22.
- Android evidence is local, using synthetic accounts and dedicated Postgres. Hosted Google consent, actual password-reset email delivery, iOS and a physical-device release review remain open.

## Order and dependencies

| Slice | Deliverable | Depends on | Completion evidence |
| --- | --- | --- | --- |
| FEAT-029 | Web onboarding and route restoration | FEAT-028 baseline | New profiles complete username and interests without redirect loops; existing profiles and safe destinations still work. |
| FEAT-030 | Quality gates and harness reconciliation | FEAT-029 | Lint passes; dependency audit completes; old harness evidence and FEAT-026 status are reconciled; a clean checkout can run the documented checks in CI. |
| FEAT-031 | Web poll creation and focus mode | FEAT-029 | Both existing components are reachable from the editor and work with current Neon data, save handling and access control. |
| FEAT-032 | Hosted Neon API and HTTPS review environment | FEAT-030, FEAT-031 | A named non-production environment serves the web app, profile API, editor API and callback relay; migrations, runtime and storage are verified together. |
| FEAT-033 | Hosted Google and email authentication | FEAT-032 | Real accounts complete email/password, Google consent/session return, password reset and onboarding on web and Android; sessions restore after restart. |
| FEAT-034 | Mobile publication controls | FEAT-030 | Author can move private → draft → public, roll back, schedule and cancel publication, with truthful failure states. |
| FEAT-035 | Mobile draft links and collaborators | FEAT-034 | Author can copy a draft link and manage collaborator roles; grants and revocations change actual reader/editor access. |
| FEAT-036 | Mobile public profiles, follows and collections | FEAT-030 | Public author profiles and curated collections are reachable; follow/unfollow updates the Following list. |
| FEAT-037 | Mobile anthology management and reading | FEAT-035, FEAT-036 | Author can manage ordered chapters and cover metadata; readers follow chapters without accessing private documents. |
| FEAT-038 | Mobile dashboard and writing-session detail | FEAT-034 | A dashboard exposes actual writing sessions and document/reader totals, with empty and failed-read states. |
| FEAT-039 | Mobile canvas image zones | FEAT-028, FEAT-030 | Author can add/fill/replace/remove image zones and edit image metadata, preserving other blocks and recovery behaviour. |
| FEAT-040 | Mobile canvas movement and resizing | FEAT-039 | Blocks move and resize within the fixed format, save after interaction and reopen correctly; accessible controls offer the same changes. |
| FEAT-041 | Cross-platform accessibility and device review | FEAT-033–040 | Web keyboard review, Android physical-device review and iOS review cover the shipped journeys and record/fix observed defects. |
| FEAT-042 | Public pages, setup docs and release scope | FEAT-032 | Privacy/terms no longer contain placeholders or obsolete provider claims; setup/runbook and advertised feature scope match the product. |
| FEAT-043 | Operational readiness and recovery | FEAT-032 | Migration, backup/restore and rollback rehearsals succeed in a dedicated environment; health checks and operational logs are useful and redact secrets. |
| FEAT-044 | Reproducible signed mobile releases | FEAT-030, FEAT-033, FEAT-041–043 | Android/iOS release artifacts use the intended backend, signing and assets, install successfully and pass a release smoke review. |

FEAT-034–040 may be developed against local Postgres while hosted review is pending. Hosted verification for those slices depends on FEAT-032 and FEAT-033. Start one Solo Harness worker at a time; the dependency table does not authorize parallel workers.

## Release blockers — FEAT-029 to FEAT-033

### FEAT-029 — Web onboarding and route restoration

Remove the preview-era middleware bypass now that Neon is the application backend. Keep username/interests onboarding consistent with the app layout and preserve safe internal destinations. Cover new, partly onboarded and existing profiles, signed-out requests, API requests and auth callback routes. See [the draft feature spec](features/FEAT-029.md).

### FEAT-030 — Quality gates and harness reconciliation

CI installation and dependency remediation now pass [hosted verification](reviews/feat-030/ci-follow-up.md), with 406 tests and zero known audit findings. The warning follow-ups and historical mixed-ending/accepted-state harness reconciliation remain open; CI success does not close those separate obligations.

- Fix the Reader lint error and the canvas sheet apostrophe error without disabling the relevant rules merely to obtain a pass. Triage the 61 existing warnings separately from errors; either resolve a warning or record its bounded follow-up.
- Make dependency auditing complete with bounded resource use. Record advisory results and disposition; an audit crash cannot count as a clean result. Preserve the lockfile unless a reviewed dependency change is needed.
- Reconcile FEAT-026 evidence from the merged design work. Refresh existing feature gates on a stable release candidate through supported harness commands; stale content hashes are not proof of failing behaviour. Never edit harness state/configuration or frozen tests to manufacture a pass.
- Document a clean-checkout CI command sequence: install the pinned runtime/package manager, start dedicated local Postgres, apply the test setup, run tests/typechecks/lint/architecture/lockfile checks and build the apps. CI must use synthetic sessions and no production credentials.
- Workflow installation under guarded `.github/**` is a separate repository-owner action outside normal feature-worker paths. This item stays open until that action is completed and a real GitHub run succeeds. Do not list guarded workflow files in a worker's `allowed_paths`.

### FEAT-031 — Web poll creation and focus mode

Wire the existing `PollCreator` and `FocusMode` into `EditorShell`. Poll creation remains author-only, respects the active page, reports request failures and becomes visible in the reader after reopening. Opening/exiting focus mode flushes or preserves unsaved edits, retains page/preset selection and supports keyboard exit. Do not add another editor or duplicate existing API handlers.

### FEAT-032 — Hosted Neon API and HTTPS review environment

Implemented and reviewed on `review-feat-032`, with a separate Vercel Hobby Preview. [Deployment IDs, endpoints, migration/runtime/storage proof and observed schedule delivery](reviews/feat-032/README.md). The review backend expires December 20, 2026; production is unchanged. The original acceptance scope follows.

Inventory actual deployed resources first. Declare/build the profile and editor entry points alongside publication, verify migrations and storage credentials, and provide endpoint settings for web and mobile. Choose and test a supported runtime consistently; record the existing hosted Node 24/build Node 22 discrepancy rather than assuming compatibility.

Deploy a named non-production HTTPS frontend with `/auth/mobile`, trusted Auth origin settings and application API connectivity. Demonstrate authenticated profile creation, document create/save/reopen, denial of unauthorized writes, avatar and private image reads/writes, and public-reader access. Record deployment revisions, environment names and endpoint origins without credentials. An enabled publish trigger is configuration evidence; observe an actual due draft publishing before claiming delivery.

### FEAT-033 — Hosted Google and email authentication

Hosted web and physical Android review completed, with owner-performed credential checks explicitly distinguished from automated observations. Fixed the real Google callback/session ordering bug. [Deployment, credential-review and managed OTP-expiry evidence](reviews/feat-033/README.md). Production is unchanged; the original acceptance scope follows.

Use real managed Neon Auth for web and Android consent, verifier/session exchange, sign-out, restart restoration, first-profile onboarding and an actual emailed reset code. Cover cancellation, expired codes, rejected verifiers and cold/warm callback handling. Interactive credentials and consent stay with the account owner. Local protocol fixtures do not close this slice. Record iOS authentication evidence under FEAT-041 as well.

## Mobile feature parity — FEAT-034 to FEAT-040

### FEAT-034 — Publication controls

Implemented and reviewed on the physical Pixel against isolated hosted review APIs, including scheduling, cancellation, retained history, rejected requests and conflict recovery. [Artifact hashes and coverage boundaries](reviews/feat-034/README.md). Production is unchanged; the original scope follows.

Reuse the existing publication handlers for state transitions, scheduled publish and cancellation. Show current state, draft link availability and scheduled time. Preserve pending text/canvas work before a publication action; reject invalid transitions and prevent other users from changing publication. Verify timezone boundaries and first-published time after rollback/republication.

### FEAT-035 — Draft links and collaborators

Implemented locally with real API/Postgres tests and a separately named review APK. The owner deferred physical review; its review-only requirements and final acceptance remain open. [Current evidence and resumption checklist](reviews/feat-035/README.md). The original scope follows.

Add native author controls to copy/open draft links, invite by username, select/change roles and revoke access. Exercise signed-out draft access, invalid/stale tokens, each collaborator role, the Shared with me list and immediate denial after revocation. Make the supported editor role usable without expanding access beyond the backend policy; no real-time collaborative editing is included.

### FEAT-036 — Public profiles, follows and collections

Implemented locally with actual API/Postgres tests and a separate review APK. Physical review and final acceptance remain open under the owner’s review deferral. [Current evidence and review checklist](reviews/feat-036/README.md). The original scope follows.

Add public author and collection pages reachable from native discovery and reader surfaces. Show only permitted documents, ordered collection entries and notes. Following must support follow/unfollow, empty/error states and refresh after changes. Review loading, pagination, missing records and private-content denial; do not treat a working Following list as proof that author management controls exist.

### FEAT-037 — Anthologies

Reuse current anthology endpoints for creation, metadata, chapter titles/notes/order, covers and deletion. Add a native anthology reader entry with chapter navigation. Preserve changes on failed writes, confirm destructive actions, and enforce author/access rules after a chapter's publication changes. Retain the existing distinction between anthologies and curated collections.

### FEAT-038 — Dashboard and writing sessions

Expose the existing dashboard/session responses on mobile, including date boundaries, streaks, document totals and reader-activity totals. Refresh after writes and avoid turning failed reads into zero-valued success. Cover empty accounts, local date/timezone changes, deleted documents and separation of different authors' figures.

### FEAT-039 — Canvas image zones

Use the existing Object Storage API and picker support. Add/fill/replace/remove image zones, edit alt text and supported wrapping metadata, and preserve all other blocks. Verify file bytes and limits, cancelled selection, failed upload and private image access after restart. Retain a valid prior image until a replacement is acknowledged; define cleanup of unattached uploads. Extend FEAT-028 recovery for image metadata without persisting credentials or temporary signed URLs.

### FEAT-040 — Canvas movement and resizing

Add position/size changes in document coordinates, preserving portrait/landscape/square geometry. Provide native gestures and equivalent accessible controls. Reuse revision checks and draft recovery; test cancelled gestures, rapid changes during saving, bounds, scrolling versus dragging, conflicting revisions and restart. Changes to image geometry must not silently flatten text or reorder unrelated blocks.

## Release review and operations — FEAT-041 to FEAT-044

### FEAT-041 — Cross-platform accessibility and devices

Review shipped journeys with real content on web, Android hardware and iOS. Include VoiceOver/TalkBack labels, keyboard navigation/focus, text scaling, touch targets, reduced motion, contrast and all reader paper tones. Reconcile FEAT-026's primitive/screen evidence and identify any remaining use of unreviewed colours or styles. Record exact artifact/environment and distinguish local fixtures from hosted accounts. Unavailable devices remain open checks, never inferred passes.

### FEAT-042 — Public pages and documentation

Replace privacy/terms placeholders and the obsolete Firebase storage statement with reviewed product-specific copy and real dates. Do not invent legal/operator/contact details. Add a root setup guide with runtime requirements, local Postgres, environment-variable names, test/build commands and the Windows Android build procedure. Reconcile SPEC/PHASES/HANDOFF with actual delivered scope; label historical Firebase material as historical and keep useful frozen-test history. Identify unused native Google SDK/configuration for removal only after verifying there are no active callers and validating native builds.

### FEAT-043 — Operational readiness

Prove backup/restore and migration rollback or forward-recovery procedures against a dedicated database before touching live data. Document artifact/configuration rollback, account/data migration policy, health checks, logs and incident response. Logs must exclude tokens, credentials, draft links and private document content. Check scheduler delivery and storage access in the deployed environment, not just unit handlers. Record runtime compatibility and recovery evidence; do not add third-party analytics prohibited by SPEC.

### FEAT-044 — Signed mobile releases

Make Android and iOS release builds reproducible from a clean checkout. Verify identifiers, versions/build numbers, icons/splash assets, backend endpoints, trusted HTTPS callbacks and absence of loopback/fixture settings in release artifacts. Keep signing credentials outside the repository. Install signed artifacts and review auth, create/save/reopen, reader, media and failure handling. App-store submission/publication is a separate action; producing an artifact does not publish it.

FEAT-034's physical Pixel review exposed Android's 16 KB page-size compatibility warning in the cached debug native libraries (including Expo modules, Reanimated/worklets and Skia). Rebuild or update the affected native artifacts and verify alignment plus installation on a 16 KB device before release. Dismissing that debug warning for a product review does not close this release requirement.

## Findings coverage

| Review finding | Closing slices |
| --- | --- |
| New-account web redirect loop | FEAT-029, FEAT-033 |
| Lint errors/warnings, dependency audit crash, no CI runs | FEAT-030 |
| Stale older harness gates and absent local FEAT-026 gate entry | FEAT-030, FEAT-041 |
| Unreachable web poll creation/focus mode | FEAT-031 |
| Missing/unverified hosted editor/profile API settings and deployment | FEAT-032 |
| Hosted runtime discrepancy, storage and scheduler proof | FEAT-032, FEAT-043 |
| Actual Google consent/session return and reset-email delivery | FEAT-033, FEAT-041 |
| Native publication/sharing/authoring gaps | FEAT-034, FEAT-035 |
| Native public profiles, collections and follow controls | FEAT-036 |
| Native anthology and dashboard gaps | FEAT-037, FEAT-038 |
| Native canvas image editing and gestures | FEAT-039, FEAT-040 |
| iOS, physical-device and accessibility evidence | FEAT-041 |
| Privacy/terms placeholders, missing root README and stale roadmap/cleanup | FEAT-042 |
| Monitoring, restore/rollback and operational runbooks | FEAT-043 |
| Local debug APK versus reproducible signed release artifacts | FEAT-044 |
| Pushed FEAT-027/028 still unmerged | Integration milestone below |

## Integration and release rules

- Track merging separately from feature completion. FEAT-027/028 are already pushed; merge their verified source through the normal PR flow after relevant blockers and review evidence are resolved. No merge is performed by this planning update.
- Production stays unchanged while these slices are planned and implemented locally. Use a named non-production environment for hosted checks. Keep the existing Firebase project on Spark; provisioning a feature never implies billing upgrades.
- Release preparation must produce a concrete deployment/configuration diff and verification evidence before the final production approval step. Planning a hosted slice does not authorize an undisclosed provider, paid resource, public launch or app-store submission.
- Each implementation slice follows Solo Harness: spec/interface agreement, worker packet, assertion red, frozen acceptance, vertical unit-test implementation, verify and observed review answers. Existing frozen tests change only through a legitimate reopen. Pure release/device/operations tasks need explicit review evidence; do not create artificial failing tests for a manual action.
- On a stable release candidate, reconcile the feature gates, run regression/typechecks/lint/builds/architecture checks, and verify that local and origin commits match. Keep implemented, verified, accepted, merged and deployed as separate states.
- Full offline navigation, notifications, ePub export, soundscapes, discover-similar and framework upgrades remain a later backlog. They are not prerequisites invented by this review. AI writing, monetisation and real-time collaborative editing remain non-goals.
