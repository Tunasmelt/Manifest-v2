# FEAT-029 — Web onboarding and route restoration

## Intent
Remove the preview-era routing bypass so a new Neon account can finish username and interests onboarding, then reach its intended document or app page without a redirect loop.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-132 | Apply the same profile onboarding rules to web routes with the Neon editor configured | COMP-06 |
| REQ-133 | Preserve safe internal destinations through sign-in and both onboarding steps | COMP-06 |

## Acceptance
- REQ-132.a: when the Neon editor endpoint is configured, signed-in accounts with no profile or a reserved initial username can reach username onboarding, accounts without interests can reach interests onboarding, and app routes require the missing step without cycling through create
- REQ-132.b: a new web account completes username and interests, reaches its intended page, reloads successfully and can create/save/reopen a document against the local Neon handlers and Postgres [review]
- REQ-133.a: safe internal paths and query strings survive both onboarding steps, external or malformed destinations fall back safely, and an already onboarded account can visit create/editor without being forced back into onboarding

## Edge cases
- EC-1: signed-out protected pages redirect to sign-in with a safe return path, protected API requests answer unauthorized, and public reader/discovery and auth callback routes retain their existing access rules
- EC-2: a failed profile lookup surfaces a recoverable failure rather than admitting an incomplete account or reporting onboarding complete

## Agreed interfaces
- Reuse apps/web/lib/auth-navigation.ts sanitiseNext, onboardingPath and signedInCallbackURL. MANIFEST_NEON_EDITOR_URL is an API endpoint setting, not a preview-mode or onboarding bypass switch.
- Keep apps/web/middleware.ts and the app/editor layouts consistent with the profile API. Default user_ usernames require username onboarding; missing interests require interests onboarding. Completed steps retain the safe next destination.
- Test real routing functions with controlled account/profile responses and loopback handlers; production Auth and private credentials are not needed for the regression tests. Record a separate browser journey with synthetic accounts and actual local profile writes.
- Preserve existing authorization, noncacheable auth relay and reader/public routes. Do not rename middleware, alter guarded harness files, weaken existing tests or add another auth provider. Record any required change to a frozen FEAT-004/017 assertion as needs-red-reopen rather than editing it.
- This is a draft planning spec. Inspect existing routing tests and settle any necessary stub/interface before the test-writer brief so new red checks fail on assertions rather than imports.

## Paths
- apps/web/middleware.ts
- apps/web/lib/auth-navigation.ts
- apps/web/lib/server/auth.ts
- apps/web/app/(app)/layout.tsx
- apps/web/app/(editor)/layout.tsx
- apps/web/app/onboarding/username/page.tsx
- apps/web/app/onboarding/interests/page.tsx
- apps/web/components/auth/LoginForm.tsx
- apps/web/components/auth/SignUpForm.tsx
- apps/web/components/auth/UsernameForm.tsx
- apps/web/components/auth/InterestsPicker.tsx
- tests/acceptance/feat-029-web-onboarding.test.ts (planned)
- docs/reviews/feat-029/README.md (planned)

## Open questions
- none
