# FEAT-027 — Native Neon Google sign-in

## Intent
Sign in to Neon from Android and iOS through the system authentication browser. Managed Neon Auth ignores native Google ID-token exchange, as confirmed by a live invalid-token probe on 2026-12-09. Use its OAuth session challenge and verifier protocol instead. Review the migrated mobile app on Android against local Postgres.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-124 | Start Google OAuth from mobile with Neon and exchange its verifier using the matching session challenge, storing the signed session in SecureStore | COMP-09 |
| REQ-125 | Relay the HTTPS OAuth callback to the fixed Manifest app URI without exposing session cookies, accepting arbitrary redirect targets or caching the response | COMP-06 |
| REQ-126 | Expose Google sign-in on login and signup, handle cancellation and failures, and restore the existing session and profile after restart | COMP-09 |
| REQ-127 | Review the migrated mobile auth, onboarding, editor, Reader, Library, Explore, comments and polls against local Postgres | COMP-09 |

## Acceptance
- REQ-124.a: the mobile client posts provider google and the state-bound HTTPS callback to sign-in/social, retains the challenge cookie only for that attempt, opens only the configured Neon host, exchanges the returned verifier at get-session with that challenge, and persists only a valid signed session cookie
- REQ-125.a: the HTTPS relay returns a noncacheable redirect to manifest://auth/google carrying only state and verifier or a generic error; missing, duplicate or malformed state/verifier is rejected and an arbitrary redirect parameter cannot change the destination
- REQ-126.a: cancellation preserves any existing session, mismatched callback state or URI makes no exchange, and an exchange without both a user and session cookie leaves the existing stored session intact
- REQ-126.b: login and signup show Google sign-in; cancellation returns to the form, a successful session reaches onboarding or Home, and restarting restores the user and profile [review]
- REQ-127.a: Android review covers onboarding, editing and reopening, Reader, Library, Explore, comments and polls using local Postgres; record screenshots and observed failures in the handoff [review]

## Edge cases
- EC-1: overlapping attempts are rejected and busy state is cleared after cancellation or failure; challenge cookies never become the persisted session
- EC-2: an OAuth start response without a valid challenge or with an off-host URL fails before the browser opens; an expired or rejected verifier leaves the current session intact

## Agreed interfaces
- Extend createNeonAuth in apps/mobile/lib/neon-auth.ts with beginGoogle(callbackURL: string): Promise<{ url: string; challenge: string }> and completeGoogle(verifier: string, challenge: string): Promise<SessionUser>. The former reads only __Secure-neon-auth.session_challenge or legacy session_challange from Set-Cookie. The latter calls GET /get-session?neon_auth_session_verifier=..., validates the user and new session cookie before storing either, and invalidates the JWT cache.
- apps/mobile/lib/google-auth.ts exports createGoogleSignIn({ auth, callbackUrl, randomState, openSession }): { signIn(): Promise<SessionUser | null> }. auth supplies beginGoogle/completeGoogle; randomState(): string returns cryptographically random 32–128 hex characters; openSession(url, redirectUri) returns Promise<{ type: string; url?: string }>. The fixed redirect URI is manifest://auth/google. Browser cancel/dismiss returns null. The production wrapper announces successful users through the existing session listener and uses the installed Expo auth/browser APIs; no Firebase or separate identity store.
- apps/web/lib/auth/mobile-callback.ts exports mobileGoogleCallback(request: Request): Response. apps/web/app/auth/mobile/route.ts delegates GET to it. State must match /^[a-f0-9]{32,128}$/; verifier is a single nonempty URL-safe opaque string of at most 4096 characters. Reject duplicate state/verifier and missing state. Missing verifier becomes a generic sign-in error. Never forward provider error text or session credentials. Ignore redirect targets.
- Mobile callback URL comes from EXPO_PUBLIC_AUTH_ORIGIN + /auth/mobile, HTTPS except loopback/Android emulator development addresses. Start URL must have the configured Auth origin and remain under its path. Expo Crypto supplies 32 random bytes encoded as hex, Expo WebBrowser opens the session, and SecureStore owns persistence.
- Local HTTP contract tests exercise the managed protocol shape observed live, without claiming to emulate Google identity verification. Local Postgres and ephemeral JWKS tests cover the API/profile and app data independently. Hosted Google consent and iOS require separate observed evidence.

## Paths
- apps/mobile/lib/neon-auth.ts
- apps/mobile/lib/google-auth.ts
- apps/mobile/app/(auth)/login.tsx
- apps/mobile/app/(auth)/signup.tsx
- apps/mobile/app/auth/google.tsx (planned)
- apps/mobile/app/_layout.tsx
- apps/mobile/app/read/[id].tsx
- apps/mobile/components/reader/CommentsSheet.tsx
- packages/config/tokens.ts
- apps/mobile/.env.example
- apps/mobile/metro.config.js
- apps/mobile/package.json
- pnpm-lock.yaml
- apps/web/lib/auth/mobile-callback.ts
- apps/web/app/auth/mobile/route.ts (planned)
- docs/PHASES.md
- docs/reviews/feat-027/** (planned)
- tests/acceptance/feat-027-native-google.test.ts (planned)

## Open questions
- Real Google consent needs an accessible trusted HTTPS callback. Do not mark hosted OAuth or iOS reviewed from local contract tests.

## Device review fixes
- Metro hashes imported modules lazily instead of eagerly hashing the whole shared pnpm store on Windows.
- Android status-bar colours follow the app surface and Reader paper tone; comment actions and highlight removal controls have 44 dp targets.
- Android Reader text stays controlled and immutable with the keyboard suppressed. Touch-down focuses selection, and the last selected range survives focus moving to the colour toolbar. Native review covers creation, reload, deletion and attempted keyboard modification.
- Highlight fill/text pairs are shared tokens included in the existing independent contrast checks, so highlighted text remains legible on every paper tone.
