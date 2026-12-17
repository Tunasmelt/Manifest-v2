# FEAT-033 hosted authentication review

Status: hosted review completed, including owner-performed private credential checks. Final Solo Harness and GitHub results are recorded in [HANDOFF](../../HANDOFF.md). Production is unchanged.

## Environment — December 13, 2026

- Source branch: `feat/feat-033-hosted-auth`, based on FEAT-032 `465e204`.
- Isolated Neon branch: `review-feat-033`, `br-noisy-term-bewm6brw`, project `cold-block-07615407`, AWS us-east-2. Expires December 20 at approximately 14:52 Dubai.
- Attempting to branch from expiring `review-feat-032` was rejected without creating a child. The new branch was created from main through the existing policy; only its isolated services were deployed. Parent application schemas and the existing two profile migration records are inherited; no migration history or production rows were modified.
- Separate profile/editor/publication Functions use the existing FEAT-032 build artifacts and Node 24. Managed Google provider is shared/development-only. Production provider setup is outside this review.
- Latest HTTPS preview: [review site](https://manifest-feat032-review-ors4tgfyc-wades-projects-a38ed0c8.vercel.app), deployment `dpl_2EMbdVBekWwtFKYoYPYaaBvNpEyK`, READY, Preview environment in the existing non-production review project. Web source `84d45f8`. The Google/session functional re-review ran on `1ee139c`, deployment `dpl_AUWn4FGYouApJdx7AYe56iotp7Zj`, origin `https://manifest-feat032-review-1ykm6ny5o-wades-projects-a38ed0c8.vercel.app`; the final deployment changes only reset copy. The final reset page returned 200 and contains code wording instead of the obsolete link promise.
- Review-branch Auth/API settings are encrypted Preview variables. Exact review origins were added only to review Auth. Android keeps its original review relay origin, `https://manifest-feat032-review-f01f6oi9l-wades-projects-a38ed0c8.vercel.app` (`dpl_FLw8sfeHRz7QfuuMpbJV6p6pkpBH`); `/auth/mobile` is unchanged. Earlier deployments retain their own settings. No production hosting project or deployment was changed.
- Physical device: Pixel 9 Pro XL. Installed separate `com.manifest.app.review`, labelled Manifest Review, with the current source bundle and hosted review endpoints. No production app data was cleared. Temporary native application-ID/label changes in the external build cache were restored after producing the review APK.
- The existing Neon auth skill was missing locally and was installed for Codex into the existing ignored agent-skill configuration. Existing credentials, MCP configuration, local environment files and production services were preserved.

## Verification boundaries

The owner's Google/passkey return exposed a concrete defect: the ordinary signed-out middleware guard redirected the callback to login before the SDK challenge/verifier exchange. Three behavior cases reproduced assertion-red and froze as `FEAT-033-b1`. The fix uses the actual installed SDK before the app guard, validates callback inputs, preserves its secure session cookies and cleans verifier data from successful redirects and failures. Native callback handling is unchanged. Three frozen cases, one new unit and existing onboarding/native contracts pass (13 tests); hosted web re-review also passed after deployment.

Record account aliases, deployed origins, revision hashes and outcomes. Never commit the inbox address, passwords, emailed OTPs, session cookies, JWTs or verifier-bearing callback URLs. The account owner handles credentials and Google consent.

## Hosted outcomes and confidence

| Check | Evidence |
| --- | --- |
| Web Google | Owner completed real Google authentication with a passkey. Initial callback failed; after the fix, the existing Google consent/session returned to the correct application profile with a clean URL. Protected Create worked after reload; sign-out made protected Create redirect to login. These application outcomes were observed through the browser |
| First email profile | The chosen inbox initially had no review identity. A review-only identity was seeded, and the owner completed onboarding. Read-only review Postgres confirms its profile has a claimed username, non-null interests and an owned document. This is distinct from the inherited Google profile |
| Actual email delivery/reset | Owner confirmed receipt and successful password change on Android, then a second real receipt and reset on the web. No inbox access or OTP extraction was used by the agent |
| Old/new password | After identifying that an earlier Google session was still active, the agent explicitly signed it out and handed the email/password form to the owner. The owner confirmed the requested old-password rejection/new-password success check and asked to close out. This private credential result is owner-reported, not an automated assertion; no password was captured |
| Web session | Protected editor/Create and reload were observed. Google-session sign-out was observed independently. Full browser-process termination was not performed; no stronger browser-restart claim is made |
| Android Google/session | Owner completed Google on the physical Pixel; agent observed its protected application/profile, killed/relaunched the process, observed the restored profile and signed out to Welcome back |
| Android email | Owner confirmed the emailed reset and email/password sign-in. Protected writing was observed afterward. Private credential entry remained with the owner |
| Native callback boundaries | Actual Google account-chooser cancellation returned to login. Warm/cold synthetic invalid-verifier deep links stayed signed out. The existing native contract suite separately covers challenge binding and rejected exchange |
| Rejected/expired codes | A disposable managed review identity returned HTTP 400 INVALID_OTP before its managed expiry, then HTTP 400 OTP_EXPIRED after the unchanged server expiry at `2026-12-13T11:33:52.822Z`. Its original synthetic password still signed in, proving neither rejected reset changed it. No OTP value was read; the synthetic request used a deliberately nonmatching value. This is managed-service expiry evidence, not a claim of manually typing an expired code on both devices |
| Production comparison | Default main still lists only publish deployment 1, created December 4, Node 24. All provisioning, trusted origins, test identities and hosting changes were restricted to review resources. Firebase billing/settings were untouched |

The initial reset request reached code entry without delivery because the chosen address had no review account; the managed endpoint intentionally does not reveal account existence. Copy now describes codes and conditional account delivery, without adding an account-discovery endpoint. A reset for one account does not automatically replace an unrelated, already-active Google session; the direct credential check therefore started after explicit sign-out.

The disposable expiry identity was deleted after the check. Its passwords were generated only in process memory. The owner's review accounts and documents were retained. Review backend expiry remains December 20 at approximately 14:52 Dubai. Shared Google keys and managed SMTP are pre-production review configuration; custom production OAuth/SMTP, iOS and signed release testing remain later release work.

## Android artifact and automated verification

- Installed `com.manifest.app.review` labelled Manifest Review. The packaged current-source bundle hash matches `25fc7e62402f3e0ea8c2e3ac3b8dd7639efc4da49e925e9c1f70bc2a3eba79dd`; it embeds only review-feat-033 API/Auth settings and the review HTTPS relay. Native React Native/Expo/auth-session/web-browser/secure-store/crypto/linking versions match the cached native build; Expo asset/font modules are included by native autolinking. No other application data was cleared.
- APK SHA-256: `8dbc61cd4d9e5ca1d5af6aed1f8731afeaf5bd85366b56ffe7f20feb9a102783`. External artifact: `%TEMP%/manifest-feat033-review/manifest-feat033-review.apk`. Native build includes arm64-v8a for the Pixel; the packaged bundle was compared with the current export before installation. This is a debug-signed review artifact, not a production release.
- Initial full regression passed 415/416 cases; a 45-second frozen ESLint subprocess launch timed out during concurrent native/Metro builds. Isolated retry passed in 8.65 seconds. Subsequent build checks caught strict indexed-access typing for an absent verifier; corrected it before the successful deployment. No frozen test or timeout was changed.
- Clean post-fix full regression passed **420 tests across 82 files**. All workspace typechecks, web lint (38 existing warnings, zero errors), architecture and lockfile gates passed. Hosted production-mode web builds succeeded for the fixed middleware and final copy. No dependency or lockfile change was needed.
- Final Solo Harness verification/acceptance source and GitHub CI are recorded in HANDOFF; historical pre-fix runs do not establish freshness.
