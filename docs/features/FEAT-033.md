# FEAT-033 — Hosted Google and email authentication

## Intent
Verify the shipped authentication flows against managed Neon Auth on a named non-production branch, on web and physical Android. Keep production unchanged.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-141 | Hosted web authentication completes with real accounts and sessions | COMP-06 |
| REQ-142 | Hosted Android authentication completes and restores securely | COMP-09 |

## Acceptance
- REQ-141.a: account owner completes Google consent on the HTTPS review web app; the resulting profile completes onboarding and protected access works; sign-out and browser restart/reload reflect the real session [review]
- REQ-141.b: owner completes email/password sign-in and receives an actual reset email in the chosen inbox; reset succeeds using that emailed code, the old password fails, the new password signs in and rejected/expired codes do not report success [review]
- REQ-141.c: a web Google return to /onboarding/username with one valid verifier and its matching challenge cookie reaches the installed Neon SDK exchange before the app session guard, sets the returned secure session cookie and redirects to the same onboarding URL with its safe next destination preserved and verifier removed
- REQ-142.a: physical Android completes the system-browser Google challenge/verifier exchange against the same hosted environment, reaches onboarding/protected screens, restores its session after process restart and signs out [review]
- REQ-142.b: physical Android email/password and emailed-code reset work; Google cancellation, rejected verifiers and cold/warm callback attempts preserve the secure session boundary and expose truthful recovery controls [review]

## Edge cases
- EC-1: a rejected, missing-challenge, duplicate or malformed web verifier cannot mint a session cookie or carry verifier values into login destinations; transient exchange errors expose a safe failure without raw upstream detail
- EC-2: the /auth/mobile relay remains independent of web session exchange, preserving the fixed native target and existing state/verifier rejection rules

## Agreed interfaces
- Review exposed a real web callback defect after owner Google/passkey consent: middleware redirected to login before consuming the verifier. FEAT-033 now includes its behavioral assertion-red regression and fix; hosted manual checks remain separate acceptance lines. Use existing FEAT-004 and FEAT-027 contracts and implementations. Never invent failing tests for manual consent, email delivery or device availability.
- Handle only GET /onboarding/username callbacks containing neon_auth_session_verifier before accountForRequest. Validate one nonempty verifier against /^[A-Za-z0-9._~-]{1,4096}$/ and require the SDK-supported challenge/challange cookie. Delegate the actual exchange and cookie processing to auth.middleware({loginUrl:'/login'}) from the installed @neon/auth/next/server wrapper; do not implement another OAuth exchange. Successful redirects retain the same onboarding path and sanitiseNext(next), remove verifier data and preserve SDK Set-Cookie headers. Reject malformed/unbound attempts safely. Failed exchanges must not copy verifier parameters into login query/next destinations or logs. Preserve public routes, API behavior, Bearer auth and onboarding checks when no callback is present. Never intercept /auth/mobile.
- Acceptance uses the actual installed SDK plus an ephemeral loopback Auth protocol server with real HTTP responses, not module mocking, source-string assertions or remote credentials. Test successful response/cookie propagation, rejected/unbound/duplicate/malformed callbacks and upstream failure without logging callback secrets. Existing frozen tests and shared support remain unchanged. Unit tests are vertical and editable.
- If review discovers a code defect, add its concrete failing acceptance through a scoped test-writer packet before implementation. Amend this feature's agreed interfaces and paths for that defect before briefing. Frozen existing tests, harness state/configuration and shared test support remain guarded.
- Use named Neon review-feat-033, independently deployed profile/editor APIs and a Vercel Preview with its exact trusted Auth origin. Never redeploy or change the default Neon branch or existing production hosting. Keep Google shared credentials limited to development review. No paid plan, custom SMTP purchase or production OAuth cutover.
- Account owner handles interactive credentials, Google consent and new/reset passwords. Email destination was supplied in chat; do not put email addresses, passwords, OTPs, JWTs, verifier links or session cookies in committed evidence. Record account aliases and non-secret resource IDs instead.
- Install an Android review artifact using a distinct application ID where practical, and identify package, source revision, bundle/APK hash, endpoints and runtime. Never clear another app's data. Existing native build caches may be reused only after checking native dependency compatibility and the exact packaged current JavaScript bundle.
- Record actual observed success, failure and pending items separately. Local loopback protocol fixtures never substitute for managed Google identity, actual inbox delivery, or physical-device evidence. iOS remains FEAT-041.
- Keep reset-email copy consistent with emailed codes and the managed service's account-enumeration protection: a successful request is not proof that an account exists or a message was delivered. This is a copy-only correction; do not introduce account discovery.

## Paths
- apps/web/middleware.ts
- apps/web/app/(auth)/forgot-password/page.tsx
- apps/web/components/auth/ForgotPasswordForm.tsx
- tests/acceptance/feat-033-hosted-auth.test.ts (planned)
- tests/unit/feat-033-callback.test.ts (planned)
- docs/reviews/feat-033/README.md (planned)

## Open questions
- none
