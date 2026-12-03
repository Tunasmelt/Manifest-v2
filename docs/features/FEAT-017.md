# FEAT-017 — Neon text editor preview

## Intent
An author can use Firebase sign-in to create, reopen, and save a text document through a Neon Function backed by Postgres.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-071 | Initialize a profile on the first authenticated Neon editor request | COMP-04 |
| REQ-072 | Create and load private Neon documents with the existing editor data shape | COMP-04 |
| REQ-073 | Save page content, document totals, and writing activity through a revision check | COMP-04 |
| REQ-074 | Use the Neon editor through opt-in web and mobile previews | COMP-06 |

## Acceptance
- REQ-071.a: a verified Firebase user can initialize the same Postgres profile twice without duplicating it
- REQ-072.a: an author can create and reopen their private document while signed-out requests and other accounts cannot read or save it
- REQ-073.a: a matching revision saves the page, document totals and writing activity in one transaction
- REQ-073.b: concurrent saves against one revision yield one success and one conflict while preserving the winner
- REQ-074.a: web and mobile clients use the hosted Neon editor preview and preserve a conflicting draft [review]

## Edge cases
- EC-1: when the save commits before its acknowledgement is lost, reopening returns the saved content and a stale retry leaves totals and writing activity unchanged

## Agreed interfaces
- `functions/neon/editor.ts` exports `createEditorPool(connectionString)`, `applyEditorMigration(pool, sql)` and `createNeonEditorHandler(pool, verifyFirebaseToken, webSecret?)`. The verifier takes a Firebase ID token and resolves to `{ uid, name? }`. The returned handler accepts a Web Request and resolves a Web Response.
- The API accepts POST /editor with a direct JSON command. Commands are `profile`, `create` with format and typographyPreset, `open` with documentId, and `save` with documentId, pageId, blocks, expectedUpdatedAt and optional timeZone. Replies have `{ data }` or `{ error, kind }`. Profile returns Profile, create returns `{ document, page }`, open returns `{ document, pages }`, and save returns Page. Authentication is 401, access denial 403, absent records 404, bad input 400, and stale saves 409.
- Data is in the manifest_editor schema with profiles (id), documents (id, owner_id, word_count, page_count), pages (id, document_id, content, updated_at), and writing_sessions (user_id, date, word_count). Store the existing shape for API records and maintain revision precision across processes.
- Use Firebase ID tokens from mobile and a short-lived signed web assertion minted only after verifying the Firebase session. Keep Postgres and assertion secrets server-side. Text authoring and one existing page are the preview scope. Disable metadata, publishing, sharing, image uploads and page structure writes in the preview. Keep the production editor on Firebase. Guard any Postgres integration test to loopback or an explicitly named disposable test branch and use only test data.

## Running the preview

- Set `MANIFEST_NEON_EDITOR_URL` and `MANIFEST_NEON_WEB_SECRET` on the web preview. Set `EXPO_PUBLIC_MANIFEST_NEON_EDITOR_URL` on the mobile preview. Keep the Firebase client configuration for sign-in.
- Apply `functions/neon/001-editor.sql` over the disposable branch's direct Postgres connection. Deploy `functions/neon/index.ts` with `FIREBASE_PROJECT_ID`, the same web signing secret, and a pooled `MANIFEST_NEON_RUNTIME_DATABASE_URL` using a role that can read, insert and update editor rows.
- The new acceptance suite requires PostgreSQL on loopback port 55417 with database `manifest_feat017_test` and the matching disposable test role and password `manifest_test`. The Firebase Auth emulator is started by the existing Vitest setup.

## Issues

## Paths
- functions/neon/editor.ts (planned)
- functions/neon/index.ts (planned)
- functions/neon/001-editor.sql (planned)
- functions/package.json
- functions/tsconfig.json
- pnpm-lock.yaml
- packages/db/src/neon-editor.ts (planned)
- packages/db/package.json
- apps/web/lib/server/neon-editor.ts (planned)
- apps/web/middleware.ts
- apps/web/app/(app)/layout.tsx
- apps/web/lib/actions/documents.ts
- apps/web/app/(editor)/editor/[id]/page.tsx
- apps/web/components/editor/EditorShell.tsx
- apps/web/components/editor/SaveIndicator.tsx
- apps/web/components/editor/canvas/Canvas.tsx
- apps/web/components/editor/sidebar/PageSidebar.tsx
- apps/mobile/lib/neon-editor.ts (planned)
- apps/mobile/lib/auth-context.tsx
- apps/mobile/app/_layout.tsx
- apps/mobile/app/(tabs)/create/index.tsx
- apps/mobile/app/editor/[id].tsx
- tests/acceptance/feat-017-neon-editor.test.ts (planned)

## Open questions
- none
