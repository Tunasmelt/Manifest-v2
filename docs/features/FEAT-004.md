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
- tests/acceptance/feat-004-auth.test.ts (planned)

## Open questions
- none
