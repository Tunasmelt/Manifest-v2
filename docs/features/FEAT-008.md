# FEAT-008 — Draft links and collaborators

## Intent
An author shares a draft with a secret link, or invites specific people with a role.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-031 | Generate a draft token the first time a document becomes a draft | COMP-04 |
| REQ-032 | Let anyone holding a valid draft link read that draft without signing in | COMP-04 |
| REQ-033 | Invite a collaborator by username with a viewer, commenter or editor role, and revoke them | COMP-03 |
| REQ-034 | Show shared documents in the collaborator's library | COMP-03 |

## Acceptance
- REQ-031.a: a document's first move to draft sets a draft token; later moves keep the same token
- REQ-032.a: opening a draft with the right token returns its pages; a wrong token returns forbidden
- REQ-032.b: a draft link opened in a signed-out browser shows the reader [review]
- REQ-033.a: inviting an existing username adds them to the collaborators map with the chosen role
- REQ-033.b: revoking a collaborator removes them from the map
- REQ-034.a: a collaborator's library lists documents shared with them, separately from their own

## Edge cases
- EC-1: a draft token stops working once the document is public or private again
- EC-2: inviting an unknown username fails with not-found

## Issues
Test-only reopen (ISS-99). FEAT-025 removes the Firebase emulator test foundation. Re-record the carried behaviour checks against local Postgres and locally signed Neon sessions. No product requirement changes.
- ISS-1: ADR-008 moves documents to Postgres (FEAT-007 stores content state and draft tokens there), but draft links and collaborators still live in `functions/src/drafts.ts` and `functions/src/collaborators.ts` on Firestore, and the Neon editor knows no collaborators. Broken by the reopen: REQ-032, REQ-033, REQ-034. REQ-031 already holds on Postgres (FEAT-007 issues the token on the first move to draft and keeps it). The Firebase tests in `tests/acceptance/feat-008-sharing.test.ts` stay as carried checks until FEAT-025.
- ISS-2: the frozen Neon EC-1 test moves a public document straight to private, which FEAT-007 REQ-027 forbids (public goes to draft first), so the editor answers 400 and the test cannot pass. EC-1 should roll back public to draft, then draft to private, and check the token is refused on private. Broken by the reopen: none (test defect).

## Agreed interfaces

- `transitionDocument` still returns the draft token to the author on successful publication changes. Store new and migrated tokens in a server-only child record, since Firestore rules cannot hide fields on readable documents. An owner-only `readDraftToken(db, authorUid, documentId)` returns the existing token or null. Never serialize the token to collaborators or signed-out readers.
- `readDraftByToken(db, documentId, token)` in `functions/src/drafts.ts` returns `{ document, pages }` only while the document is a draft, with pages ordered by position. Invalid, missing, and out-of-state tokens fail with `DbError` kind `forbidden`. `readDocumentForReader(db, documentId, uid?)` supports ordinary access through public state, ownership, or a collaborator role. Both return a document without its token.
- `inviteCollaborator(db, authorUid, documentId, username, role)` and `revokeCollaborator(db, authorUid, documentId, collaboratorUid)` in `functions/src/collaborators.ts` require the author. Invite resolves the username reservation to a profile and returns `{ uid, username, role }`. Unknown usernames fail with `not-found`. The role is `viewer`, `commenter`, or `editor`.
- Invitation and revocation write the collaborator map and per-user library pointer in the same transaction. `listSharedDocuments(db, uid)` returns `{ document, role }[]` for current grants, independently of the author's existing document list. A pointer alone never authorizes document access.

## Neon contract (ADR-008, Phase 8 step 9)
- `functions/neon/006-collaborators.sql` creates `manifest_editor.collaborators` (`document_id` uuid referencing `manifest_editor.documents` on delete cascade, `user_id` text referencing `manifest.profiles` on delete cascade, `role` one of viewer, commenter, editor, `created_at`; primary key document and user; index on `user_id`). It needs `functions/neon/migrations/0001-profiles.sql`. A collaborator row is the grant and the library entry; there is no separate pointer.
- `functions/neon/sharing.ts` exposes `inviteCollaborator(pool, authorUid, documentId, username, role)` returning `{ uid, username, role }`, `revokeCollaborator(pool, authorUid, documentId, collaboratorUid)`, `listCollaborators(pool, authorUid, documentId)` returning `{ uid, username, role }[]`, `listSharedDocuments(pool, uid)` returning `{ document, role }[]` newest `updatedAt` first, and `readDocument(pool, documentId, { uid?, draftToken? })` returning `{ document, pages }` with pages by position. Errors are `DbError`. Invite and revoke and the collaborator list need the owner (`manage`). Invite resolves the trimmed, lowercased username in `manifest.profiles`; an unknown username is `not-found` (EC-2), inviting yourself is `invalid`, and inviting again updates the role.
- `readDocument` allows the owner, a collaborator with any role, anyone (signed in or not) when the document is public, and anyone presenting the stored draft token while the document is a draft (timing-safe comparison). Otherwise, and for a token on a private or public document, it fails `forbidden` (EC-1). No result from it, `listSharedDocuments` or a collaborator's `open` carries `draftToken`.
- The Neon editor's access check passes the document's collaborators to `documentAccess`, so an editor collaborator can open and save pages, a viewer or commenter can open but not save, and only the owner can delete, publish or manage collaborators. Its commands gain `{ kind: "invite", documentId, username, role }`, `{ kind: "revoke", documentId, collaboratorUid }`, `{ kind: "collaborators", documentId }` and `{ kind: "shared" }`, each answering `{ data }`. `list` stays the caller's own documents (REQ-034.a: shared documents come only from `shared`).
- `POST /editor/read` with body `{ documentId, draftToken? }` serves `readDocument` and accepts requests without a session; a Bearer session, when present and valid, supplies `uid`. An invalid Bearer token is treated as signed out.
- Clients: the web reader page loads the document through `/editor/read` (signed-in token when there is one, `?token=` as the draft token); the reader's highlights, polls, anthology and reader state stay on Firebase until steps 10 to 13 and must not stop the page rendering when they fail. Web collaborator actions and the studio's shared list and draft links go through `webNeonEditor`. The mobile reader opens through `/editor/read` and the mobile library lists own documents with `list` and shared ones with `shared` through `mobileNeonEditor`. None of these import Firebase for the document, collaborator or shared reads they now make. Images in a draft read by a signed-out reader stay unavailable until the reader moves in step 10.
- Run-checked 2026-12-05: two Neon Auth `main` users against the bundled editor (loopback Postgres with `manifest.profiles` rows) and the web app on Next dev. First draft issues a token; signed-out `/editor/read` with it returns the pages without the token, a wrong token gets 403; the web reader at `/read/{id}?token=` renders the draft's text signed out and hides it for a wrong token; invite by username (trimmed, any case), unknown username 404, shared list and own list kept apart, viewer cannot save, re-invite as editor can save, editor cannot publish, collaborator list, revoke ends the shared entry and access; the token is refused while public and private and works again on the next draft (18/18). Applied to Neon `main` 2026-12-05: `006-collaborators.sql` (columns, references to `manifest_editor.documents` and `manifest.profiles`, user index checked). The studio's own board still reads Firebase until step 14.

- ISS-3 (Phase 8 step 15, FEAT-025): `feat-008-sharing.test.ts` (Firebase) is deleted: `feat-008-neon-sharing.test.ts` covers every REQ and edge case. `feat-008-neon-sharing.test.ts` is rewritten in place to sign sessions with a local EdDSA key and JWKS server through `createTokenVerifier` instead of the Firebase Auth emulator, keeping each test's file and name so they stay carried checks; it imports no Firebase package. No REQ's behaviour is broken, so no test is new and none fails at red; the ISS is recorded here rather than under Issues because a listed issue needs a test that fails at red.

## Paths
- functions/neon/006-collaborators.sql
- functions/neon/sharing.ts
- functions/neon/editor.ts
- apps/web/lib/server/neon-editor.ts
- apps/mobile/lib/neon-editor.ts
- tests/acceptance/feat-008-neon-sharing.test.ts
- functions/src/drafts.ts (planned)
- packages/db/src/collaborators.ts (planned)
- apps/web/app/(reader)/read/[id]/page.tsx
- apps/web/components/reader/ReaderShell.tsx
- apps/web/components/reader/ReaderToolbar.tsx
- apps/web/components/reader/ReaderCanvas.tsx
- apps/mobile/app/read/[id].tsx
- functions/src/collaborators.ts (planned)
- packages/db/package.json
- apps/web/app/(editor)/editor/[id]/page.tsx
- apps/web/components/editor/EditorShell.tsx
- apps/web/lib/actions/collaborators.ts
- apps/web/components/editor/CollaboratorPanel.tsx
- apps/mobile/app/(tabs)/library/index.tsx
- apps/mobile/app/_layout.tsx
- apps/web/app/(app)/studio/page.tsx

## Open questions
- Should invitations to people without an account (by email) be added later, as Manifest v1 planned?
