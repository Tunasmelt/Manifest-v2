# FEAT-004 — Auth and profiles

## Intent
People sign up and sign in on web and mobile with email/password or Google through Neon Auth, get a profile in Postgres, and pick a username (ADR-008).

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-015 | Create a profile with a temporary username on a user's first authenticated API request | COMP-04 |
| REQ-016 | Let a user claim a unique username and save interests; the database enforces username rules | COMP-04 |
| REQ-017 | Web signs in through Neon Auth, protects app routes and redirects to onboarding while the username is temporary | COMP-06 |
| REQ-018 | Mobile signs in through Neon Auth with email/password and keeps the session across restarts | COMP-09 |
| REQ-097 | The API accepts only valid Neon Auth access tokens | COMP-04 |

## Acceptance
- REQ-097.a: a token signed by a key in the configured JWKS, with the configured issuer and an unexpired `exp`, is accepted and identifies the user by its `sub`
- REQ-097.b: a missing token, an expired token, a token from another issuer, and a token signed by a key outside the JWKS each get HTTP 401 and create no profile
- REQ-015.a: the first `GET /v1/me` for a user creates a profile with a `user_` username and the token's name as display name, or "New writer" without one; a repeat request returns the same profile
- REQ-016.a: `PUT /v1/me/username` with a free username replaces the temporary username, and the temporary one is free again
- REQ-016.b: claiming a username another profile holds returns HTTP 409 and leaves both profiles unchanged
- REQ-016.c: the database rejects a profile username that is reserved, starts with `user_` without being a temporary username, or breaks `^[a-z0-9_]{3,30}$`, even when written with direct SQL
- REQ-016.d: `PUT /v1/me/interests` saves interests without duplicates and `GET /v1/me` reads them back
- REQ-017.b: a signed-out request to an app route redirects to login with the original path and query in `next`
- REQ-017.c: web sign-up, login, Google sign-in, forgot-password and onboarding redirects work end to end against Neon Auth [review]
- REQ-018.a: mobile email/password sign-up, sign-in, sign-out, password reset by emailed code and onboarding work through Neon Auth and the profile API, and the session survives an app restart on a device [review]

## Edge cases
- EC-1: two users claiming the same username at once: exactly one succeeds and the other gets 409
- EC-2: concurrent first requests from one user create exactly one profile
- EC-3: a profile that already has a claimed username cannot claim another (409)

## Issues
Test-only reopen (ISS-99). FEAT-025 removes the Firebase emulator test foundation. Re-record the carried behaviour checks against local Postgres and locally signed Neon sessions. No product requirement changes.
- ISS-1: ADR-008 replaces Firebase Auth and Firestore profiles with Neon Auth and Postgres. Broken by the reopen: REQ-015, REQ-016, REQ-017. REQ-017.b keeps its original test as a carried regression check. `functions/neon/auth.ts`, `functions/neon/api.ts` and `functions/neon/profiles.ts` do not import `firebase` or `firebase-admin`, and `apps/web/middleware.ts` does not import a Firebase module directly or through `apps/web/lib/server/firebase.ts`.

- ISS-2: real Neon Auth access tokens carry the Auth host origin as `iss` (for example `https://ep-x.neonauth.c-9.us-east-2.aws.neon.tech`), not the full `NEON_AUTH_BASE_URL` with its `/neondb/auth` path, so web treated every real signed-in request as signed out. `accountForRequest` in `apps/web/lib/server/auth.ts`, with `NEON_AUTH_BASE_URL` set to an origin plus a path, accepts a token whose `iss` is that origin and rejects one whose `iss` is the full base URL or another origin. Run-checked 2026-12-04 against branch `main`.
- ISS-3: ADR-008 moves mobile sign-in off Firebase Auth. `apps/mobile/lib/auth-context.tsx`, `apps/mobile/lib/neon-auth.ts`, `apps/mobile/app/(auth)/login.tsx`, `signup.tsx`, `forgot-password.tsx`, `apps/mobile/app/onboarding/username.tsx` and `interests.tsx` do not import `firebase`, `@firebase/*`, `@manifest/db/profiles`, or `apps/mobile/lib/firebase.ts` directly.

## Agreed interfaces
- `functions/neon/auth.ts` exports `createTokenVerifier({ jwksUrl, issuer })`, which returns `verify(token)` resolving to `{ uid, name? }` (`uid` is the token `sub`) or rejecting with a `DbError` of kind `forbidden`. It uses `jose` with the remote JWKS and requires `exp`.
- `functions/neon/api.ts` exports `createApiHandler({ pool, verify })`, a Web `Request` → `Response` handler. It reads `Authorization: Bearer <token>`, returns 401 JSON `{ error }` when verification fails, and routes `GET /v1/me`, `PUT /v1/me/username` (`{ username }`) and `PUT /v1/me/interests` (`{ interests: string[] }`). Success bodies are `{ data: Profile }` using the `Profile` type from `@manifest/types`. `DbError` kinds map to 400, 403, 404, 409 and 503.
- `functions/neon/migrations/` holds the API's numbered migrations, applied with `applyMigrations` from `@manifest/db/sql`. `0001-profiles.sql` creates `manifest.profiles` (`id` = Neon Auth user ID, `username` unique, `display_name`, `interests`, `created_at`) with the username rules as a check constraint. Reserved names: admin, manifest, support, help, api, www, static, explore, create, read, editor. A temporary username is `user_` followed by 24 lowercase hex characters derived from the user ID.
- Web runs Next 16 and uses Neon's Next SDK `@neon/auth` (ADR-008). `apps/web/lib/auth/server.ts` exports `auth = createNeonAuth({ baseUrl: NEON_AUTH_BASE_URL, cookies: { secret: NEON_AUTH_COOKIE_SECRET } })` from `@neon/auth/next/server`; `apps/web/app/api/auth/[...path]/route.ts` exports `auth.handler()`; `apps/web/lib/auth/client.ts` exports `authClient = createAuthClient()` from `@neon/auth/next` with no arguments. Do not pass plugins, call `betterAuth()`, or run Better Auth migrations.
- Web keeps `apps/web/middleware.ts` as the route guard (REQ-017.b imports it; `auth.middleware()` is not used). `/api/auth/**` is public. A request with no `Authorization: Bearer` and no Neon Auth session cookie is signed out without any network call. `apps/web/lib/server/auth.ts` takes the token from `Authorization: Bearer`, or else from `auth.token()` when a Neon Auth session cookie is present, verifies it with `NEON_AUTH_JWKS_URL`, algorithm EdDSA and issuer = the origin of `NEON_AUTH_BASE_URL` (Neon Auth tokens carry the Auth host origin as `iss`, without the `/neondb/auth` path; run-checked 2026-12-04), and treats any failure as signed out. Web server code, including `app/(app)/layout.tsx` and the onboarding server actions in `lib/actions/profile.ts`, reads the account and profile through this module and forwards the token to the API at `MANIFEST_API_URL`; none of them imports Firebase.
- Web screens: sign-up uses `authClient.signUp.email({ email, password, name })`, login `authClient.signIn.email`, Google `authClient.signIn.social({ provider: "google", callbackURL })` with a same-origin callback that keeps `next`, sign-out `authClient.signOut()`. Forgot-password uses the email OTP reset (`emailOtp.sendVerificationOtp` with type `forget-password`, then `emailOtp.resetPassword`), because reset links need custom SMTP. Errors show the SDK's message (wrong password reads as invalid credentials). The Firebase session route `app/api/auth/session` and callback `app/auth/callback` are removed.
- `functions/neon/api-entry.ts` is the Neon Function entry for the API: `export default { fetch }` built from `createApiHandler` with a pool on `DATABASE_URL` and `createTokenVerifier({ jwksUrl: NEON_AUTH_JWKS_URL, issuer: origin of NEON_AUTH_BASE_URL })`. It applies `functions/neon/migrations` with `applyMigrations` before serving.
- Mobile talks to Neon Auth directly with `fetch`; `@neon/auth` takes no Expo plugin and Managed Auth has no Expo proxy or bearer support (run-checked 2026-12-04). `apps/mobile/lib/neon-auth.ts` exports `signUpEmail`, `signInEmail`, `signOut`, `currentSession`, `accessToken`, `sendPasswordResetCode` and `resetPassword`. Every request goes to `EXPO_PUBLIC_NEON_AUTH_URL` with `credentials: "omit"` and `Origin: EXPO_PUBLIC_AUTH_ORIGIN` (a trusted http(s) web origin; Neon rejects `manifest://` and requests without an Origin). After sign-up or sign-in it stores the signed `__Secure-neon-auth.session_token` cookie from `set-cookie` in `expo-secure-store` and sends it back as a `Cookie` header; a raw session token is not accepted. `accessToken` calls `GET /token` and caches the JWT until a minute before `exp`. Password reset uses `POST /email-otp/send-verification-otp` (type `forget-password`) and `POST /email-otp/reset-password`. Sign-out calls `POST /sign-out` and deletes the stored cookie even when the call fails.
- `apps/mobile/lib/auth-context.tsx` restores the session from the stored cookie on launch with `GET /get-session`, reads the profile from `EXPO_PUBLIC_MANIFEST_API_URL` `GET /v1/me` with the access token, and routes to onboarding while the username is temporary or interests are unset. The onboarding screens call `PUT /v1/me/username` and `PUT /v1/me/interests`. Auth error codes map to the same text as web (`INVALID_EMAIL_OR_PASSWORD` / `invalid_credentials` → "Wrong email or password.", `USER_ALREADY_EXISTS*` → "An account with this email already exists.").
- Mobile shows no Google button until the Google handoff is built (see Open questions). Screens outside FEAT-004 that still need a Firebase account stop working on mobile until their Phase 8 step.
- Contract fixtures (2026-12-04 retro): tests that stand in for Neon Auth read shapes captured from the real service under `tests/contract/neon-auth/`, not hand-written ones, because hand-written shapes hid ISS-2 and two misread errors (`7f9c384`, `794df15`). Each fixture starts with a `captured-from: <endpoint> <date>` line and holds no tokens, cookies, passwords or emails. Unit tests check that web and mobile token checks accept the captured claims shape, that both error-text helpers turn the captured wrong-password, existing-email and unknown errors into the form messages, and that mobile cookie extraction works on the captured `set-cookie` header. They are unit tests (editable) rather than an ISS, because the code already matches these shapes and a new acceptance test would pass at red.
- Tests use the disposable loopback Postgres database `manifest_feat004_test` on port 55417 with the `manifest_test` role and password, and a local JWKS served over loopback HTTP with an EdDSA key generated per run.

## Paths
- functions/neon/auth.ts
- functions/neon/api.ts
- functions/neon/profiles.ts
- functions/neon/migrations/0001-profiles.sql
- functions/package.json
- functions/neon/api-entry.ts
- apps/web/middleware.ts
- apps/web/lib/server/auth.ts
- apps/web/lib/auth/server.ts
- apps/web/lib/auth/client.ts
- apps/web/lib/auth/errors.ts (planned)
- apps/web/app/api/auth/[...path]/route.ts
- apps/web/app/(app)/layout.tsx
- apps/web/app/(auth)/layout.tsx
- apps/web/lib/actions/profile.ts
- apps/web/components/auth/UsernameForm.tsx
- apps/web/components/auth/InterestsPicker.tsx
- apps/web/lib/auth-navigation.ts
- apps/web/components/auth/LoginForm.tsx
- apps/web/components/auth/SignUpForm.tsx
- apps/web/components/auth/ForgotPasswordForm.tsx
- apps/web/app/onboarding/username/page.tsx
- apps/web/app/onboarding/interests/page.tsx
- apps/web/package.json
- apps/mobile/lib/auth-context.tsx
- apps/mobile/lib/neon-auth.ts (planned)
- apps/mobile/app/(auth)/login.tsx
- apps/mobile/app/(auth)/signup.tsx
- apps/mobile/app/(auth)/forgot-password.tsx
- apps/mobile/app/onboarding/username.tsx
- apps/mobile/app/onboarding/interests.tsx
- apps/mobile/package.json
- packages/types/src/profile.ts
- tests/acceptance/feat-004-auth.test.ts

## Open questions
- Google sign-in on mobile: Managed Auth has no Expo proxy or one-time-token endpoint, so the browser session cannot reach the app. Plan a web handoff (one-time code to `manifest://`) once the web app has an https URL.
