# FEAT-003 — Security Rules

## Intent
Firestore and Storage enforce who can read and write each record, replacing the old access policies and fixing their holes.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-010 | Profiles are readable by everyone and writable only by their user; usernames are unique | COMP-05 |
| REQ-011 | Documents and pages are readable when public, by the author, or by a collaborator; writable by the author or an editor collaborator | COMP-05 |
| REQ-012 | Highlights, bookmarks, reading progress and writing sessions are readable and writable only by their user | COMP-05 |
| REQ-013 | Collections are read-only to every client | COMP-05 |
| REQ-014 | Storage allows uploads only into the caller's own folder, up to 10 MB, images only | COMP-05 |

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

## Edge cases
- EC-1: only the author can change a document's author or collaborators map
- EC-2: a collaborator removed from the map loses read access to the draft immediately
- EC-3: a client cannot set a document to public directly from private

## Issues

## Rule contracts

- User profiles live at `users/{uid}`. A username reservation is `usernames/{username}` with `{ uid }`. A profile can adopt a username when its reservation points to that user. Clients can release their own unused reservation, including in the same transaction as a profile rename.
- Documents use `ownerId`, `contentState` and a `collaborators` map from user ID to `viewer`, `commenter` or `editor`. The owner ID is fixed. Only the owner manages collaborators and publishing. Pages inherit access from their parent document.
- Highlights under a document use `userId`. Bookmarks, progress and writing sessions are subcollections of `users/{uid}`. Writing sessions use a nonnegative integer `wordCount` that cannot decrease or be reset by a client delete.
- Storage accepts JPEG, PNG, GIF and WebP content types up to 10 MiB in the caller's `document-images/{uid}/` or `avatars/{uid}/` folder. Document image reads are owner-only in this slice. Avatar objects are publicly readable by path. FEAT-006 covers validation of the actual file bytes.

## Paths
- firestore.rules (planned)
- storage.rules (planned)
- firestore.indexes.json (planned)
- tests/acceptance/feat-003-firestore-rules.test.ts (planned)
- tests/acceptance/feat-003-storage-rules.test.ts (planned)

## Open questions
- none
