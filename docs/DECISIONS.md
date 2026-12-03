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
