# FEAT-017 — Neon text editor

## Intent
An author signed in with Neon Auth creates, reopens and saves a text document through the Neon editor function backed by Postgres. It is the only editor on web and mobile (ADR-008).

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-071 | Initialize a profile on the first Neon editor request with a valid Neon Auth access token | COMP-04 |
| REQ-072 | Create and load private Neon documents with the existing editor data shape | COMP-04 |
| REQ-073 | Save page content, document totals, and writing activity through a revision check | COMP-04 |
| REQ-074 | Web and mobile use the Neon editor as their only editor, authenticated by Neon Auth | COMP-06 |

## Acceptance
- REQ-071.a: the editor entry `functions/neon/index.ts`, configured with a Neon Auth JWKS and base URL, accepts a token signed by a JWKS key with the Auth origin as issuer, and initializing the profile twice creates one Postgres profile
- REQ-071.b: the editor entry answers 401 to a `Manifest-Web` assertion, a token signed by a key outside the JWKS, a token whose issuer is the full Auth base URL, and a missing token
- REQ-072.a: an author can create and reopen their private document while signed-out requests and other accounts cannot read or save it
- REQ-073.a: a matching revision saves the page, document totals and writing activity in one transaction
- REQ-073.b: concurrent saves against one revision yield one success and one conflict while preserving the winner
- REQ-074.a: web and mobile create, list, open and save documents only through the Neon editor and preserve a conflicting draft [review]
- REQ-074.b: `functions/neon/index.ts`, `apps/web/lib/server/neon-editor.ts`, `apps/web/lib/actions/documents.ts`, `apps/web/app/(app)/create/page.tsx`, `apps/web/app/(editor)/editor/[id]/page.tsx`, `apps/mobile/lib/neon-editor.ts`, `apps/mobile/app/(tabs)/create/index.tsx` and `apps/mobile/app/editor/[id].tsx` import no `firebase`, `firebase-admin`, `@firebase/*`, `apps/web/lib/server/firebase.ts`, `apps/mobile/lib/firebase.ts`, `functions/src/**`, `@manifest/db/documents`, `@manifest/db/pages` or `@manifest/db/publish`, and none of them mentions `isNeonEditorPreview` or `neonEditorPreview`

## Edge cases
- EC-1: when the save commits before its acknowledgement is lost, reopening returns the saved content and a stale retry leaves totals and writing activity unchanged

## Issues
Test-only reopen (ISS-99). FEAT-025 removes the Firebase emulator test foundation. Re-record the carried behaviour checks against local Postgres and locally signed Neon sessions. No product requirement changes.
- ISS-1: ADR-008 moves sign-in to Neon Auth (FEAT-004), so the editor's Firebase token check, the web `Manifest-Web` assertion minted from a Firebase session, and the opt-in preview switch no longer work. Web has no Firebase session, so the web editor cannot open. Broken by the reopen: REQ-071, REQ-074. REQ-072.a, REQ-073.a, REQ-073.b and EC-1 keep their original tests as carried checks; their injected verifier is not the deployed one.

## Agreed interfaces
- `functions/neon/editor.ts` exports `createEditorPool(connectionString)`, `applyEditorMigration(pool, sql)` and `createNeonEditorHandler(pool, verify)`. `verify(token)` resolves to `{ uid, name? }` or rejects. The handler reads only `Authorization: Bearer <token>`; any other scheme, including `Manifest-Web`, is 401. The web assertion and `MANIFEST_NEON_WEB_SECRET` are removed.
- `functions/neon/index.ts` default-exports `{ fetch }` from `createNeonEditorHandler` with a pool on `MANIFEST_NEON_RUNTIME_DATABASE_URL ?? DATABASE_URL` and `verify = createTokenVerifier({ jwksUrl: NEON_AUTH_JWKS_URL, issuer: new URL(NEON_AUTH_BASE_URL).origin })` from `functions/neon/auth.ts` (FEAT-004). It throws at import when the database URL, `NEON_AUTH_JWKS_URL` or `NEON_AUTH_BASE_URL` is missing. It does not import Firebase.
- The API accepts POST /editor with a direct JSON command. Commands are `profile`, `create` with format and typographyPreset, `open` with documentId, and `save` with documentId, pageId, blocks, expectedUpdatedAt and optional timeZone (later features add more). Replies have `{ data }` or `{ error, kind }`. Profile returns Profile, create returns `{ document, page }`, open returns `{ document, pages }`, and save returns Page. Authentication is 401, access denial 403, absent records 404, bad input 400, and stale saves 409.
- Data is in the manifest_editor schema with profiles (id = Neon Auth user ID), documents (id, owner_id, word_count, page_count), pages (id, document_id, content, updated_at), and writing_sessions (user_id, date, word_count). Store the existing shape for API records and maintain revision precision across processes.
- Web: `apps/web/lib/server/neon-editor.ts` exports `webNeonEditor(command)`. It takes the access token from `neonAuthToken()` in `apps/web/lib/server/auth.ts` and sends it as `Bearer` to `MANIFEST_NEON_EDITOR_URL`; a missing URL or token throws (no Firebase fallback). Pages and actions read the account with `currentAccount()` from `@/lib/server/auth`. The create page lists the author's documents from the `list` command; the editor page opens with `open`; every document action in `lib/actions/documents.ts` calls only the Neon editor. Collaborators, draft links, publishing, image zones and polls stay hidden in the editor, as in the former preview, until their Phase 8 steps. `app/(app)/layout.tsx` always applies the onboarding redirect.
- Mobile: `apps/mobile/lib/neon-editor.ts` exports `mobileNeonEditor(command)`, which sends `Bearer` + `accessToken()` from `./neon-auth` to `EXPO_PUBLIC_MANIFEST_NEON_EDITOR_URL`; a missing URL or session throws `DbError` `forbidden`. The create tab, editor screen and `app/_layout.tsx` use only the Neon editor; Firebase document, page and publish calls are removed. Local drafts keep their `neon:` + user ID key.
- Text authoring, page structure, titles and typography are in scope; metadata, publishing, sharing and image uploads wait for their Phase 8 steps. Guard any Postgres integration test to loopback or an explicitly named disposable test branch and use only test data.
- Tests serve a local JWKS over loopback HTTP with an EdDSA key generated per run (as FEAT-004) and set the editor entry's environment before importing it.

## Running the editor

- Set `MANIFEST_NEON_EDITOR_URL` on web and `EXPO_PUBLIC_MANIFEST_NEON_EDITOR_URL` on mobile. Sign-in is Neon Auth (FEAT-004).
- Apply `functions/neon/001-editor.sql` and later editor migrations over the branch's direct Postgres connection. Deploy `functions/neon/index.ts` with `NEON_AUTH_JWKS_URL`, `NEON_AUTH_BASE_URL` and a pooled `MANIFEST_NEON_RUNTIME_DATABASE_URL` using a role that can read, insert and update editor rows.
- The acceptance suites require PostgreSQL on loopback port 55417 with database `manifest_feat017_test` and the matching disposable test role and password `manifest_test`. The carried checks still use the Firebase Auth emulator started by the existing Vitest setup until FEAT-025.

- ISS-2 (Phase 8 step 15, FEAT-025): `feat-017-neon-editor.test.ts` is rewritten in place to sign sessions with a local EdDSA key and JWKS server through `createTokenVerifier` instead of the Firebase Auth emulator, keeping each test's file and name so they stay carried checks; it imports no Firebase package. No REQ's behaviour is broken, so no test is new and none fails at red; the ISS is recorded here rather than under Issues because a listed issue needs a test that fails at red.

## Paths
- functions/neon/editor.ts
- functions/neon/index.ts
- functions/neon/001-editor.sql
- functions/package.json
- functions/tsconfig.json
- pnpm-lock.yaml
- packages/db/src/neon-editor.ts
- packages/db/package.json
- apps/web/lib/server/neon-editor.ts
- apps/web/middleware.ts
- apps/web/app/(app)/layout.tsx
- apps/web/app/(app)/create/page.tsx
- apps/web/lib/actions/documents.ts
- apps/web/app/(editor)/layout.tsx
- apps/web/app/(editor)/editor/[id]/page.tsx
- apps/web/components/editor/EditorShell.tsx
- apps/web/components/editor/SaveIndicator.tsx
- apps/web/components/editor/DeletePreviewDocumentButton.tsx
- apps/web/components/editor/canvas/Canvas.tsx
- apps/web/components/editor/sidebar/PageSidebar.tsx
- apps/mobile/lib/neon-editor.ts
- apps/mobile/lib/auth-context.tsx
- apps/mobile/app/_layout.tsx
- apps/mobile/app/(tabs)/create/index.tsx
- apps/mobile/app/editor/[id].tsx
- tests/acceptance/feat-017-neon-editor.test.ts
- tests/acceptance/feat-017-neon-auth.test.ts (planned)

## Open questions
- The editor keeps its own `manifest_editor.profiles` row per user next to the FEAT-004 `manifest.profiles`. Merge them when FEAT-003 adds authorisation on every API route.
