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

## Agreed interfaces

- `transitionDocument` still returns the draft token to the author on successful publication changes. Store new and migrated tokens in a server-only child record, since Firestore rules cannot hide fields on readable documents. An owner-only `readDraftToken(db, authorUid, documentId)` returns the existing token or null. Never serialize the token to collaborators or signed-out readers.
- `readDraftByToken(db, documentId, token)` in `functions/src/drafts.ts` returns `{ document, pages }` only while the document is a draft, with pages ordered by position. Invalid, missing, and out-of-state tokens fail with `DbError` kind `forbidden`. `readDocumentForReader(db, documentId, uid?)` supports ordinary access through public state, ownership, or a collaborator role. Both return a document without its token.
- `inviteCollaborator(db, authorUid, documentId, username, role)` and `revokeCollaborator(db, authorUid, documentId, collaboratorUid)` in `functions/src/collaborators.ts` require the author. Invite resolves the username reservation to a profile and returns `{ uid, username, role }`. Unknown usernames fail with `not-found`. The role is `viewer`, `commenter`, or `editor`.
- Invitation and revocation write the collaborator map and per-user library pointer in the same transaction. `listSharedDocuments(db, uid)` returns `{ document, role }[]` for current grants, independently of the author's existing document list. A pointer alone never authorizes document access.

## Paths
- functions/src/drafts.ts (planned)
- packages/db/src/collaborators.ts (planned)
- apps/web/app/(reader)/read/[id]/page.tsx
- apps/web/components/reader/ReaderShell.tsx
- apps/web/components/reader/ReaderToolbar.tsx
- apps/web/components/reader/ReaderCanvas.tsx
- apps/mobile/app/read/[id].tsx
- functions/src/collaborators.ts (planned)
- functions/src/publish.ts
- functions/src/index.ts
- packages/db/package.json
- firestore.rules
- apps/web/app/(editor)/editor/[id]/page.tsx
- apps/web/components/editor/EditorShell.tsx
- apps/web/lib/actions/collaborators.ts (planned)
- apps/web/components/editor/CollaboratorPanel.tsx (planned)
- apps/mobile/app/(tabs)/library/index.tsx
- apps/mobile/app/_layout.tsx
- apps/web/app/(app)/studio/page.tsx
- tests/acceptance/feat-008-sharing.test.ts (planned)

## Open questions
- Should invitations to people without an account (by email) be added later, as Manifest v1 planned?
