# Decisions

Append-only. Supersede, never edit.

## ADR-001 — Merge into this repo, keep its content model
- Context: two codebases existed. This repo (Manifest-v2) had broad features on Supabase with no tests; "Manifest v1" was a tested rewrite with few features.
- Decision: this repo is the base. Its TipTap block model for pages stays. From Manifest v1 we take `packages/core` logic that fits this model (word count, read time, typography preset data, mood vocabulary, content-state transitions, image dimensions), the `DbError` pattern, `check-no-mocks.mjs`, the import-direction rules, and its features: collaborators with roles, keyset pagination, highlight anchoring by quote, five paper tones with a contrast check.
- Alternatives: continue Manifest v1 and port features into it; adopt v1's markdown + slot-grid model.
- Consequences: v1's slot-grid layout engine is not used. The existing web editor and reader keep working while the backend changes underneath.

## ADR-002 — Firebase replaces Supabase
- Context: the Supabase database was never set up and its SQL had security bugs (any user could raise another user's word counts; draft pages were readable by anyone).
- Decision: Firestore, Firebase Auth, Cloud Storage, Cloud Functions and Security Rules. Server logic that was SQL (profile trigger, scheduled publish, draft access) moves to Cloud Functions. Joins are replaced by stored summaries (author summary, document summary) kept up to date by functions.
- Alternatives: fix and keep Supabase.
- Consequences: counts and summaries are denormalised and maintained by functions; `in` queries are capped at 30 values; every rule needs a rules test.

## ADR-003 — Keyword search without a search service
- Context: Firestore has no full-text search.
- Decision: a Cloud Function writes lowercase search tokens from title, excerpt and author username onto each public document; search uses `array-contains-any`.
- Alternatives: Algolia or Typesense extension (paid, third party).
- Consequences: no sentence-level or typo-tolerant search.

## ADR-004 — AI assist removed
- Context: the scope lists AI-generated content as a non-goal, but this repo shipped an AI writing assistant.
- Decision: remove `/api/ai-assist` and `AIAssistPanel`.
- Alternatives: keep it; limit it to metadata suggestions.
- Consequences: none on data.

## ADR-005 — Tests run on the Firebase emulator
- Context: the harness needs a runnable acceptance suite; the old code had none.
- Decision: Vitest at the repo root, run against the Firebase Emulator Suite with demo project `demo-manifest`. Security Rules are tested with `@firebase/rules-unit-testing`. Nothing in tests talks to a real Firebase project.
- Alternatives: pure unit tests only.
- Consequences: Java is required locally; the test command starts the emulators.

## ADR-006 — Web auth via session cookies
- Context: server components and middleware need the signed-in user.
- Decision: client signs in with the Firebase JS SDK; a route handler exchanges the ID token for an httpOnly session cookie; `next-firebase-auth-edge` verifies it in middleware. Mobile uses the Firebase JS SDK with AsyncStorage persistence and `expo-auth-session` for Google.
- Alternatives: client-only auth; `@react-native-firebase` (needs a custom dev build).
- Consequences: one more dependency on web.

## ADR-007 — Firebase session cookies on Node middleware

- Context: Manifest uses Next.js 15.5, which supports a Node.js middleware runtime. The Auth emulator and production Firebase both expose the Admin SDK’s session-cookie APIs.
- Decision: use the Admin SDK’s native session-cookie exchange and verification in server code. Node middleware calls the same verification helper as route handlers and server components. This supersedes ADR-006’s choice of `next-firebase-auth-edge`. Browser SDK sign-in and the mobile persistence design still apply. Use native Google Sign-In in the Expo development build because Google no longer supports Android custom-scheme OAuth redirects.

## ADR-008 — Neon replaces Firebase

- Context: the live Firebase project is on the free Spark plan, which does not include Cloud Functions. Every trusted write, trigger and the scheduled publish run on Functions, so the production callables return HTTP 404. The Blaze plan needs a card and has no hard spending cap. FEAT-017–024 already run the editor on Neon Postgres through a Neon Function. The Phase 1 review found Security Rules gaps (direct page writes, a public avatar folder that accepts any file, reserved usernames enforced only in clients) that a single authorised API removes.
- Decision: remove Firebase entirely and run the backend on Neon. Postgres holds all data. Neon Auth (Managed Better Auth) signs people in with email/password and Google on web and mobile. Neon Object Storage holds document images and avatars. One HTTP API, deployed as Neon Functions from `functions/neon`, serves web and mobile; a Neon schedule trigger runs scheduled publish. Next.js stays the web frontend, and its server code calls the API with the signed-in session. Joins and transactions replace stored summaries and counters kept by triggers. This supersedes ADR-002, ADR-003 (search moves to Postgres full-text search when FEAT-010 is ported), ADR-005 (tests run on local Postgres instead of the Firebase emulator), and ADR-006 and ADR-007 (web sessions come from Neon Auth).
- Alternatives: Firebase Blaze with budget alerts; Neon Postgres with Firebase Auth and Cloudflare R2; Supabase (free projects pause after seven inactive days).
- Consequences: each feature from FEAT-002 to FEAT-024 is ported by `reopen-red` with an ISS that cites this ADR, listing the REQs whose behaviour moves as broken. Security Rules tests are replaced by API authorisation tests. Neon Auth and Object Storage are in beta. On the free plan, Postgres, Object Storage and Functions share 5 GB of monthly network transfer, so images need caching in front of them. Free compute scales to zero after five idle minutes, so the first request after idle is slower. The web frontend needs its own host. Existing Firebase accounts are not migrated.

## ADR-009 — Web on Next 16

- Context: Neon's Next.js SDK for Neon Auth (`@neon/auth` 0.8.2, and the older `@neondatabase/auth`) requires Next 16. FEAT-004 web sign-in uses it (ADR-008). SPEC listed the Next 16 upgrade as out of scope.
- Decision: upgrade `apps/web` to Next 16.5 and React 19.2. ESLint uses the flat config from `eslint-config-next` 16 because `next lint` is gone. `middleware.ts` stays (Next 16 deprecates the name in favour of `proxy.ts` but still runs it) because FEAT-004 REQ-017.b imports it. `agentRules` and `experimental.agentUpgrade` are off so `next dev` does not write `AGENTS.md`.
- Alternatives: keep Next 15 and run `@neon/auth` outside its supported range; use the browser client against the Auth URL directly, which relies on third-party cookies.
- Consequences: build, lint, the unit suite and all acceptance suites passed on Next 16 (2026-12-04). Renaming `middleware.ts` to `proxy.ts` needs a FEAT-004 reopen. Expo 54 stays out of scope.
