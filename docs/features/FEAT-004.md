# FEAT-004 — Auth and profiles

## Intent
People sign up and sign in on web and mobile with email/password or Google through Neon Auth, get a profile in Postgres, and pick a username (ADR-008).

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-015 | Create a profile with a temporary username on a user's first authenticated API request | COMP-04 |
| REQ-016 | Let a user claim a unique username and save interests; the database enforces username rules | COMP-04 |
| REQ-017 | Web signs in through Neon Auth, protects app routes and redirects to onboarding while the username is temporary | COMP-06 |
| REQ-018 | Mobile signs in through Neon Auth with email/password or Google and keeps the session across restarts | COMP-09 |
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
- REQ-018.a: mobile email/password and Google sign-in through Neon Auth succeed and the session survives an app restart on a device [review]

## Edge cases
- EC-1: two users claiming the same username at once: exactly one succeeds and the other gets 409
- EC-2: concurrent first requests from one user create exactly one profile
- EC-3: a profile that already has a claimed username cannot claim another (409)

## Issues
- ISS-1: ADR-008 replaces Firebase Auth and Firestore profiles with Neon Auth and Postgres. Broken by the reopen: REQ-015, REQ-016, REQ-017. REQ-017.b keeps its original test as a carried regression check. `functions/neon/auth.ts`, `functions/neon/api.ts` and `functions/neon/profiles.ts` do not import `firebase` or `firebase-admin`, and `apps/web/middleware.ts` does not import a Firebase module directly or through `apps/web/lib/server/firebase.ts`.

## Agreed interfaces
- `functions/neon/auth.ts` exports `createTokenVerifier({ jwksUrl, issuer })`, which returns `verify(token)` resolving to `{ uid, name? }` (`uid` is the token `sub`) or rejecting with a `DbError` of kind `forbidden`. It uses `jose` with the remote JWKS and requires `exp`.
- `functions/neon/api.ts` exports `createApiHandler({ pool, verify })`, a Web `Request` → `Response` handler. It reads `Authorization: Bearer <token>`, returns 401 JSON `{ error }` when verification fails, and routes `GET /v1/me`, `PUT /v1/me/username` (`{ username }`) and `PUT /v1/me/interests` (`{ interests: string[] }`). Success bodies are `{ data: Profile }` using the `Profile` type from `@manifest/types`. `DbError` kinds map to 400, 403, 404, 409 and 503.
- `functions/neon/migrations/` holds the API's numbered migrations, applied with `applyMigrations` from `@manifest/db/sql`. `0001-profiles.sql` creates `manifest.profiles` (`id` = Neon Auth user ID, `username` unique, `display_name`, `interests`, `created_at`) with the username rules as a check constraint. Reserved names: admin, manifest, support, help, api, www, static, explore, create, read, editor. A temporary username is `user_` followed by 24 lowercase hex characters derived from the user ID.
- Web keeps `apps/web/middleware.ts` as the route guard; it treats a request without a Neon Auth session as signed out without any network call. `apps/web/lib/server/auth.ts` reads the Neon Auth access token from `Authorization: Bearer` or the `manifest_session` cookie, verifies it with `NEON_AUTH_JWKS_URL` and issuer `NEON_AUTH_BASE_URL`, and treats any failure as signed out. Web server code forwards the token to the API at `MANIFEST_API_URL`. Access tokens last 15 minutes, so the sign-in screens under REQ-017.c must refresh the cookie.
- Mobile uses the Better Auth Expo client against the Neon Auth base URL with session storage in `expo-secure-store`. Whether Managed Better Auth accepts the Expo plugin unchanged is checked under REQ-018.a.
- Tests use the disposable loopback Postgres database `manifest_feat004_test` on port 55417 with the `manifest_test` role and password, and a local JWKS served over loopback HTTP with an EdDSA key generated per run.

## Paths
- functions/neon/auth.ts (planned)
- functions/neon/api.ts (planned)
- functions/neon/profiles.ts (planned)
- functions/neon/migrations/0001-profiles.sql (planned)
- functions/package.json
- apps/web/middleware.ts
- apps/web/lib/server/auth.ts (planned)
- apps/web/lib/auth-navigation.ts
- apps/web/components/auth/LoginForm.tsx
- apps/web/components/auth/SignUpForm.tsx
- apps/web/components/auth/ForgotPasswordForm.tsx
- apps/web/app/onboarding/username/page.tsx
- apps/web/app/onboarding/interests/page.tsx
- apps/web/package.json
- apps/mobile/lib/auth-context.tsx
- apps/mobile/app/(auth)/login.tsx
- apps/mobile/app/(auth)/signup.tsx
- apps/mobile/app/(auth)/forgot-password.tsx
- apps/mobile/app/onboarding/username.tsx
- apps/mobile/app/onboarding/interests.tsx
- apps/mobile/package.json
- packages/types/src/profile.ts
- tests/acceptance/feat-004-auth.test.ts

## Open questions
- none
