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

## Paths
- functions/src/drafts.ts (planned)
- packages/db/src/collaborators.ts (planned)
- apps/web/app/(reader)/read/[id]/page.tsx
- apps/mobile/app/read/[id].tsx
- tests/acceptance/feat-008-sharing.test.ts (planned)

## Open questions
- Should invitations to people without an account (by email) be added later, as Manifest v1 planned?
