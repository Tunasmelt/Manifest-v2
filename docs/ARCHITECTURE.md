# Architecture

Stack: see SPEC.md Tech stack.

Import direction is one-way from apps to db, types, and core. Web and mobile never import each other. Firebase Admin is limited to Cloud Functions and web server code, including route handlers, server actions, and Node middleware. Web server code can call trusted Functions services. Client code can call Next.js server actions through their declared server boundary.

| ID | Component | Allowed imports |
| --- | --- | --- |
| COMP-01 | `packages/core` — pure logic: word count, read time, typography preset data, mood vocabulary, content-state transitions, image dimensions, search tokens, highlight anchoring, streaks | zod only; no React, DOM, React Native, Firebase or network |
| COMP-02 | `packages/types` — Zod schemas and TypeScript types for every Firestore collection | zod, COMP-01 |
| COMP-03 | `packages/db` — Firebase client factories, data-access functions per collection, `DbError`, Zustand stores | firebase (client SDK, until FEAT-025), pg (in `src/sql` only), zustand, COMP-01, COMP-02 |
| COMP-04 | `functions/` — Cloud Functions (`functions/src`): scheduled publish, document triggers, counters, `openDraft` callable, until each moves; `functions/neon`: the Neon Functions HTTP API (editor, profiles), its migrations and Neon Auth token checks | `functions/src`: firebase-admin, firebase-functions; `functions/neon`: pg, jose, COMP-03 `sql`; both: COMP-01, COMP-02, shared request types and errors from COMP-03 |
| COMP-05 | `firestore.rules`, `storage.rules`, `firestore.indexes.json` — Security Rules and indexes | none |
| COMP-06 | `apps/web` — Next.js app: routes, server actions, route handlers, components; sign-in through `@neon/auth` (`lib/auth`, `app/api/auth/[...path]`) | COMP-01, COMP-02, COMP-03, COMP-07, COMP-08; `@neon/auth`, jose; firebase-admin in server-only files until FEAT-025 |
| COMP-07 | `packages/ui` — shared primitives (`.web.tsx` / `.native.tsx`) | react, react-native, COMP-08 |
| COMP-08 | `packages/config` — design tokens, Tailwind preset, tsconfig base | none |
| COMP-09 | `apps/mobile` — Expo app: tabs, editor, reader, auth | COMP-01, COMP-02, COMP-03, COMP-07, COMP-08 |
| COMP-10 | Test foundation — `vitest.config.ts`, `firebase.json`, `tests/support/**`, root scripts | vitest, @firebase/rules-unit-testing, firebase, firebase-admin, all components |

## Firestore model
- `users/{uid}` — profile; `followerCount`, `followingCount`.
- `usernames/{username}` → `{ uid }` — uniqueness.
- `users/{uid}/following/{uid}`, `users/{uid}/followers/{uid}` — follows.
- `users/{uid}/bookmarks/{documentId}` — bookmark with document summary.
- `users/{uid}/progress/{documentId}` — reading progress.
- `users/{uid}/sessions/{yyyy-mm-dd}` — writing session.
- `documents/{id}` — owner, author summary, format, preset, content state, mood, draft token, scheduled publish time, word count, page count, read time, collaborators map, search tokens, counters.
- `documents/{id}/pages/{pageId}` — position, blocks.
- `documents/{id}/highlights/{id}`, `/comments/{id}`, `/polls/{id}` (options embedded), `/polls/{id}/votes/{uid}`.
- `collections/{slug}`, `anthologies/{id}` — ordered entries with document summaries.
- Storage: `document-images/{uid}/**`, `avatars/{uid}/**`.

## Target backend (ADR-008)
Phase 8 replaces Firebase with Neon. COMP-03 becomes the Postgres data layer, COMP-04 the Neon Functions HTTP API in `functions/neon` (the only code with database credentials), and COMP-05 API authorisation plus Object Storage bucket policies. Web and mobile call the API with a Neon Auth session; neither connects to Postgres directly. The component table above is updated as each component is ported. Ported so far: COMP-03 `src/sql` (FEAT-002) and sign-in, profiles and usernames (FEAT-004: web through `@neon/auth`, the API in `functions/neon/api.ts`). Mobile sign-in (FEAT-004 REQ-018) and every other feature still use Firebase.

## Errors
Data-access functions throw `DbError` with `kind`: `not-found | forbidden | conflict | network | invalid | unknown`, mapped from Firebase error codes. Only `network` is retried. No catch-and-return-fallback-data anywhere (`scripts/check-no-mocks.mjs`).

Run `pnpm check:architecture` from the repository root to check import boundaries and fallback data in application code.
