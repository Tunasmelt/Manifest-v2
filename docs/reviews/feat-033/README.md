# FEAT-033 hosted authentication review

Status: in progress. Interactive Google consent, actual reset-email completion and physical Android outcomes remain unverified until observed.

## Environment — December 13, 2026

- Source branch: `feat/feat-033-hosted-auth`, based on FEAT-032 `465e204`.
- Isolated Neon branch: `review-feat-033`, `br-noisy-term-bewm6brw`, project `cold-block-07615407`, AWS us-east-2. Expires December 20 at approximately 14:52 Dubai.
- Attempting to branch from expiring `review-feat-032` was rejected without creating a child. The new branch was created from main through the existing policy; only its isolated services were deployed. Parent application schemas and the existing two profile migration records are inherited; no migration history or production rows were modified.
- Separate profile/editor/publication Functions use the existing FEAT-032 build artifacts and Node 24. Managed Google provider is shared/development-only. Production provider setup is outside this review.
- HTTPS preview: `https://manifest-feat032-review-f01f6oi9l-wades-projects-a38ed0c8.vercel.app`, Vercel Preview deployment `dpl_FLw8sfeHRz7QfuuMpbJV6p6pkpBH` in the existing non-production review project. Source archive `465e204`; review-branch Auth/API settings are encrypted Preview variables. This exact origin was added to review Auth only. Previous deployments retain their own prior settings.
- Physical device: Pixel 9 Pro XL, Android ADB device connected. A separate `com.manifest.app.review` native build is being prepared with the current source bundle and hosted review endpoints; no production app state is cleared.
- The existing Neon auth skill was missing locally and was installed for Codex into the existing ignored agent-skill configuration. Existing credentials, MCP configuration, local environment files and production services were preserved.

## Verification boundaries

The owner's Google/passkey return exposed a concrete defect: the ordinary signed-out middleware guard redirected the callback to login before the SDK challenge/verifier exchange. Three behavior cases reproduced assertion-red and froze as `FEAT-033-b1`. The fix uses the actual installed SDK before the app guard, validates callback inputs, preserves its secure session cookies and cleans verifier data from successful redirects and failures. Native callback handling is unchanged. Three frozen cases, one new unit and existing onboarding/native contracts pass (13 tests). Hosted web re-review remains required; local protocol success does not establish managed Google success.

Record account aliases, deployed origins, revision hashes and outcomes. Never commit the inbox address, passwords, emailed OTPs, session cookies, JWTs or verifier-bearing callback URLs. The account owner handles credentials and Google consent.

## Pending observations

- Web Google consent, first profile/onboarding, protected access, reload/restart and sign-out.
- Web email/password and actual reset-email completion, old/new password checks, rejected/expired codes.
- Android Google, onboarding/protected access, process restart restoration and sign-out.
- Android email/reset, cancellation, rejected verifier and cold/warm callback boundaries.
- Final local Postgres/Solo Harness checks, GitHub push/CI and read-only production comparison.

## Observed Android checks so far

- Installed `com.manifest.app.review` labelled Manifest Review. The packaged current-source bundle hash matches `25fc7e62402f3e0ea8c2e3ac3b8dd7639efc4da49e925e9c1f70bc2a3eba79dd`; it embeds only review-feat-033 API/Auth settings and the review HTTPS relay. Native React Native/Expo/auth-session/web-browser/secure-store/crypto/linking versions match the cached native build; Expo asset/font modules are included by native autolinking. No other application data was cleared.
- Owner reported completing real Google sign-in on the Pixel. Observed the protected application and inherited author profile. Killing/relaunching the process restored the same profile. Sign-out returned to Welcome back.
- Warm and cold synthetic invalid-verifier deep links stayed signed out. Cancelling the actual Google account chooser with Back returned to login and left Google sign-in available.
- First reset-code request reached the code-entry screen but the chosen inbox had no review Auth identity. No received email was claimed. Seeded the review-only email identity and requested a fresh managed code; actual delivery and reset completion remain pending owner confirmation.
- First full local regression passed 415/416 cases; a 45-second frozen ESLint subprocess launch timed out during concurrent native/Metro builds. Its isolated retry now passes in 8.65 seconds. Frozen tests and their timeouts were not changed. A clean final full regression remains required.
