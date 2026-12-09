# FEAT-003 — Access control

## Intent
Firestore and Storage enforce who can read and write each record, replacing the old access policies and fixing their holes. Under ADR-008 the Neon API takes over: one access policy in `functions/neon/access.ts` decides every record and Object Storage upload, and the Security Rules stay in force only for data still on Firebase until FEAT-025.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-010 | Profiles are readable by everyone and writable only by their user; usernames are unique | COMP-05 |
| REQ-011 | Documents and pages are readable when public, by the author, or by a collaborator; writable by the author or an editor collaborator | COMP-05 |
| REQ-012 | Highlights, bookmarks, reading progress and writing sessions are readable and writable only by their user | COMP-05 |
| REQ-013 | Collections are read-only to every client | COMP-05 |
| REQ-014 | Storage allows uploads only into the caller's own folder, up to 10 MB, images only | COMP-05 |
| REQ-098 | The Neon API decides document, page and per-user record access through one access policy | COMP-04 |
| REQ-099 | Object Storage uploads are allowed only into the caller's own folder, up to 10 MiB, images only | COMP-04 |

## Acceptance
- REQ-010.a: a signed-out user reads a profile; another user cannot update it
- REQ-010.b: claiming a username that already exists is denied
- REQ-011.a: a signed-out user reads a public document and its pages but not a private or draft one
- REQ-011.b: a viewer collaborator reads a draft but cannot update it; an editor collaborator can update its pages
- REQ-011.c: a user cannot create a document whose author is someone else
- REQ-012.a: one user cannot read or write another user's highlights, bookmarks, reading progress or writing sessions
- REQ-012.b: a user can only increase their own writing-session word count
- REQ-013.a: any client write to a collection is denied
- REQ-014.a: uploading into another user's folder, a file over 10 MB, or a non-image is denied
- REQ-098.a: `documentAccess(document, uid)` gives a signed-out reader and any other user read only on a public document; the owner reads, writes and manages; a viewer reads; a commenter reads and comments; an editor reads and writes; no collaborator manages
- REQ-098.b: `documentChangeAllowed(before, after, uid)` denies any change of owner, lets only the owner change collaborators or content state, and denies private to public without draft
- REQ-098.c: `ownRecordAccess(recordUserId, uid)` allows only the record's own signed-in user, and `writingSessionChangeAllowed(previous, next)` allows only a nonnegative integer word count not below the previous one
- REQ-099.a: `storageUploadAllowed({ path, contentType, size }, uid)` accepts JPEG, PNG, GIF and WebP up to 10 MiB under `document-images/{uid}/` or `avatars/{uid}/`, and rejects a signed-out caller, another user's folder, any other folder, a path with `..` or an empty name, a larger or empty file, and any other content type

## Edge cases
- EC-1: only the author can change a document's author or collaborators map
- EC-2: a collaborator removed from the map loses read access to the draft immediately
- EC-3: a client cannot set a document to public directly from private

## Issues
Test-only reopen (ISS-99). FEAT-025 removes the Firebase emulator test foundation. Re-record the carried behaviour checks against local Postgres and locally signed Neon sessions. No product requirement changes.
- ISS-1: ADR-008 replaces Security Rules with authorisation in the Neon API, but the Neon editor decides access with its own inline owner check, so collaborator and public-read rules have no shared home for later Phase 8 steps. `functions/neon/editor.ts` imports `./access` and compares no `owner_id` with the caller inline.

## Rule contracts

- User profiles live at `users/{uid}`. A username reservation is `usernames/{username}` with `{ uid }`. A profile can adopt a username when its reservation points to that user. Clients can release their own unused reservation, including in the same transaction as a profile rename.
- Documents use `ownerId`, `contentState` and a `collaborators` map from user ID to `viewer`, `commenter` or `editor`. The owner ID is fixed. Only the owner manages collaborators and publishing. Pages inherit access from their parent document.
- Highlights under a document use `userId`. Bookmarks, progress and writing sessions are subcollections of `users/{uid}`. Writing sessions use a nonnegative integer `wordCount` that cannot decrease or be reset by a client delete.
- Storage accepts JPEG, PNG, GIF and WebP content types up to 10 MiB in the caller's `document-images/{uid}/` or `avatars/{uid}/` folder. Document image reads are owner-only in this slice. Avatar objects are publicly readable by path. FEAT-006 covers validation of the actual file bytes.

## Neon access contract (ADR-008)
- `functions/neon/access.ts` is pure (no database, no network) and exports `documentAccess`, `documentChangeAllowed`, `ownRecordAccess`, `writingSessionChangeAllowed` and `storageUploadAllowed`. Document input is `{ ownerId, contentState, collaborators }` with the `ContentState` and collaborator roles from `@manifest/types`; `uid` is the Neon Auth user ID or `null` when signed out. `documentAccess` returns `{ read, comment, write, manage }`; the change and upload checks return `{ ok: true }` or `{ ok: false, reason }`.
- Every Neon API route that reads or writes a document, page or per-user record decides through these functions. Until collaborators and content state move to Postgres (Phase 8 steps 8–9), the editor passes `contentState: "private"` and no collaborators, so only the owner reaches a document; it answers 403 to anyone else and 404 to an unknown document.
- No API route lets a client write collections (REQ-013). Highlights, bookmarks and reading progress use `ownRecordAccess` when they move (step 10).
- Object Storage: the API issues uploads only after `storageUploadAllowed` passes; avatars are publicly readable by path and document images are owner-only until draft links move (FEAT-006 and FEAT-008 steps). FEAT-006 still validates the file bytes.
- Security Rules tests (`tests/acceptance/feat-003-*-rules.test.ts`) stay as carried checks for data still on Firebase and are removed with the rules in FEAT-025.
- ISS-2 (Phase 8 step 15, FEAT-025): the two rules test files are rewritten in place as API authorisation tests (ADR-008), keeping each file and test name so they stay carried checks, against the Neon API on loopback Postgres with locally signed sessions; they import no Firebase package and read no rules file. REQ-010: `GET` a profile signed out succeeds and the profile API updates only the caller's own profile; a taken username is refused. REQ-011: the editor's `open` answers a signed-out reader only for a public document (through the reader route) and refuses private and draft ones; a viewer reads a draft and cannot `save`, an editor saves; `create` always sets the caller as owner. REQ-012: another user cannot read or change a user's highlights, bookmarks, reading progress or writing sessions; a session's word count only grows. REQ-013: no API command creates, updates or deletes a collection. REQ-014: an image upload into another user's folder, over 10 MiB, or not an image is refused. EC-1 to EC-3 through `invite`, `revoke` and `publication`. No REQ's behaviour is broken; ISS-2 is recorded here rather than under Issues because a listed issue needs a test that fails at red.

## Paths
- functions/neon/access.ts (planned)
- functions/neon/editor.ts
- tests/acceptance/feat-003-neon-access.test.ts (planned)
- tests/acceptance/feat-003-firestore-rules.test.ts
- tests/acceptance/feat-003-storage-rules.test.ts

## Open questions
- none
