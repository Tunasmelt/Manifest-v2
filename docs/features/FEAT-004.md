# FEAT-004 — Auth and profiles

## Intent
People sign up and sign in on web and mobile with email/password or Google, get a profile, and pick a username.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-015 | Create a profile with a temporary username when a user signs up | COMP-04 |
| REQ-016 | Let a user claim a unique username and save interests during onboarding | COMP-03 |
| REQ-017 | Web keeps the signed-in user in a session cookie, protects app routes and redirects to onboarding while the username is temporary | COMP-06 |
| REQ-018 | Mobile signs in with email/password or Google and keeps the session across restarts | COMP-09 |

## Acceptance
- REQ-015.a: after a user is created on the auth emulator, a profile with a `user_` username and a display name exists
- REQ-016.a: claiming a free username updates the profile and reserves it; the old temporary username is released
- REQ-016.b: claiming a taken username fails with conflict
- REQ-016.c: saved interests are read back on the profile
- REQ-017.a: a valid ID token exchanged at the session route sets an httpOnly session cookie
- REQ-017.b: a signed-out request to an app route redirects to login with the original path in `next`
- REQ-017.c: web login, signup, Google sign-in and forgot-password screens work end to end [review]
- REQ-018.a: mobile email/password and Google sign-in succeed and the session survives an app restart on a device [review]

## Edge cases
- EC-1: two users claiming the same username at once: exactly one succeeds
- EC-2: an expired or forged session cookie is treated as signed out

## Issues

## Agreed interfaces

- `functions/src/auth.ts` exports `provisionProfile(user, db?)` and an Auth user-created trigger. Provisioning is idempotent and reserves the initial `user_` username atomically.
- `@manifest/db/profiles` exports `readProfile(db, uid)`, `claimUsername(db, uid, username)` and `saveProfileInterests(db, uid, interests)`. Username claims use a Firestore transaction and report a taken name as a `DbError` of kind `conflict`.
- `POST /api/auth/session` accepts a Firebase ID token in the Authorization bearer header from the same origin and sets an HTTP-only `__session` cookie. Node middleware verifies that cookie and preserves the original path and query when redirecting. A forged, invalid or expired cookie signs the request out.
- The harness calls the provisioning handler directly after creating an Auth emulator user. Live Google OAuth and mobile restart persistence are review-only gates.

- Mobile uses Firebase Auth persistence backed by AsyncStorage and native Google Sign-In. The Google workflow requires an Expo development build and configured platform OAuth clients.

## Paths
- functions/src/auth.ts (planned)
- packages/db/src/profiles.ts (planned)
- apps/web/lib/actions/auth.ts
- apps/web/lib/actions/profile.ts
- apps/web/middleware.ts
- apps/web/app/auth/callback/route.ts
- apps/web/app/api/auth/session/route.ts (planned)
- apps/web/app/api/check-username/route.ts
- apps/web/app/onboarding/username/page.tsx
- apps/web/app/onboarding/interests/page.tsx
- apps/mobile/lib/auth-context.tsx
- apps/mobile/lib/oauth.ts
- apps/mobile/lib/firebase.ts (planned)
- functions/package.json
- functions/tsconfig.json
- functions/.gitignore
- functions/src/index.ts
- firebase.json
- pnpm-workspace.yaml
- pnpm-lock.yaml
- packages/db/package.json
- packages/types/src/profile.ts
- apps/web/package.json
- apps/web/.env.example
- apps/web/lib/server/firebase.ts (planned)
- apps/web/lib/firebase-auth.ts (planned)
- apps/web/lib/auth-navigation.ts (planned)
- apps/web/components/auth/LoginForm.tsx
- apps/web/components/auth/SignUpForm.tsx
- apps/web/components/auth/ForgotPasswordForm.tsx
- apps/web/app/(app)/layout.tsx
- apps/web/components/nav/AppNav.tsx
- apps/mobile/package.json
- apps/mobile/app.config.js (planned)
- apps/mobile/.env.example
- apps/mobile/app/_layout.tsx
- apps/mobile/app/(auth)/login.tsx
- apps/mobile/app/(auth)/signup.tsx
- apps/mobile/app/(auth)/forgot-password.tsx
- apps/mobile/app/onboarding/username.tsx
- apps/mobile/app/onboarding/interests.tsx
- tests/acceptance/feat-004-auth.test.ts (planned)

## Open questions
- none
