# FEAT-035 — Mobile draft links and collaborators

## Intent
Expose the existing draft-link and collaborator pipeline on mobile, including usable invited-editor access and retained failed edits.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-145 | Authors copy and open valid draft links | COMP-09 |
| REQ-146 | Authors invite, change roles and revoke collaborators | COMP-09 |
| REQ-147 | Mobile shared documents respect current reader/editor permissions | COMP-09 |

## Acceptance
- REQ-145.a: draft-link preparation flushes pending writing, refreshes the owner's actual document and returns an encoded HTTPS reader URL only for a current draft with a token; the resulting link reads through the actual signed-out API without exposing the token in returned documents, while wrong or out-of-state tokens fail
- REQ-145.b: physical-device review copies an actual draft link to the clipboard, opens the signed-out reader, rejects a wrong or stale link, and shows truthful copy/open errors without losing writing [review]
- REQ-146.a: the mobile sharing controller loads real collaborator grants, invites by normalized username, changes roles by re-invitation and revokes; actual shared lists, reading and editing reflect each role and revocation without exposing owner draft tokens, while comments retain SPEC/FEAT-011's public-only policy
- REQ-146.b: physical-device review covers owner invite, role selection/change, confirmed revoke, unknown username and retained failed inputs/list; loading and duplicate actions never report a fabricated empty or successful result [review]
- REQ-147.a: mobile text/canvas opening accepts the author or a currently invited editor through existing open/shared APIs, rejects viewer/commenter and revoked grants for editing, and real page writes/recovery preserve conflicting or newly forbidden local work
- REQ-147.b: physical-device review opens Shared with me as viewer/commenter/editor, permits invited-editor text/canvas save/reopen, hides author publication/sharing controls, and denies further writes after downgrade/revocation while retaining the local draft [review]

## Edge cases
- EC-1: failed collaborator reads/mutations retain prior acknowledged grants and exact retry input; a pending action blocks duplicate mutations; unknown usernames and non-owner management fail against actual APIs
- EC-2: failed or pending writing flush prevents copying, invalid reader origins are rejected, clipboard failure never reports copied, and a revoked editor's failed save retains recoverable local text rather than acknowledging a write

## Agreed interfaces
- Reuse existing invite/revoke/collaborators/shared and POST /editor/read commands; no new server policy, SQL migration or production deployment. Move the existing sharing command/result types into packages/db/src/neon-editor.ts and re-export from the mobile transport for compatibility. Never infer owner management permission from draft-token possession.
- Comments remain anchored to public documents under SPEC and FEAT-011: a draft grant of any role does not enable draft comments, and a signed-in reader may comment on a public document independently of collaborator grants. Do not introduce private/draft commenting in this slice.
- apps/mobile/lib/sharing.ts is native-runtime independent. mobileDraftLink(documentId,uid,origin,{flush,open}) awaits flush():Promise<boolean>, then open():Promise<{document,pages}>; require matching owner, draft state and a nonempty token. Validate a bare HTTPS origin with no credentials/path/query/hash (HTTP only for explicit loopback local review), build /read/{encodedId}?token= using URL APIs and return the URL. copyMobileDraftLink takes those options plus copy(url):Promise<boolean>; reject false/throw, return only after clipboard acknowledgement. Native UI uses the same helper for copy and opening through Linking.
- openMobileEditing(documentId,uid,{open,shared}) awaits the actual authenticated open, then accepts its owner or a current shared-list editor grant for that same document. Return {document,pages,canManage:boolean}; reject viewer/commenter/missing grants for editing and propagate read failures. This composes existing endpoints rather than introducing a capability cache or server endpoint. The server remains authoritative on every write, including grants revoked after open.
- createMobileSharingController(documentId,send) owns snapshot {status:loading|ready|error,collaborators,username,role,busy,error?,notice?}; snapshot(), setUsername(), setRole(), load(), invite(), revoke(uid). send uses existing shared command types and actual transport. Synchronous busy lock blocks concurrent actions; acknowledgement alone updates/removes a grant. Normalize username by trimming/lowercasing; retain input and previous grants on failure, including failed list reads. Return boolean outcomes and retain errors in snapshot. UI mirrors snapshots before/after asynchronous actions. No artificial successful API responses in tests.
- SharingSheet uses existing native design-system primitives, accessible fields/buttons, owner-only access, role selection, explicit revoke confirmation, safe copy/open and loading/error/retry states. Reuse existing editor savePending for link preparation; preserve title/text/page buffers and local recovery. Do not display, log or persist draft URLs/tokens beyond the explicitly requested system clipboard or opening the reader.
- Integrate openMobileEditing into both native editor entry paths and text-editor refresh after returning from canvas. Shared editor grants can use existing text/canvas saves and page controls permitted by backend policy, but publication/sharing controls stay owner-only. Library continues routing viewer/commenter to Reader and editor to Editor. Existing API denial after downgrade/revoke blocks saves without deleting recovery data. No real-time collaboration.
- Add only Expo SDK 52's supported expo-clipboard ~7.0.1 dependency for native clipboard support; preserve all unrelated dependency resolutions. Parent owns installation/native cache preparation and build/device evidence, so package/lockfile edits are outside worker paths.
- Acceptance uses dedicated loopback manifest_feat035_test with actual profile/editor/collaborator/interaction migrations, local signed JWKS sessions, actual HTTP handler and shared client transport. Each new mapped test must fail on assertions against initial stubs. Physical review uses disposable synthetic identities/writing and a separate review APK against isolated review resources; preserve the owner's original app, sessions and production. Keep Firebase Spark unchanged.

## Paths
- packages/db/src/neon-editor.ts
- apps/mobile/lib/neon-editor.ts
- apps/mobile/lib/sharing.ts
- apps/mobile/components/editor/SharingSheet.tsx
- apps/mobile/app/editor/[id].tsx
- apps/mobile/app/canvas-preview/[id].tsx
- tests/acceptance/feat-035-mobile-sharing.test.ts
- tests/unit/feat-035-sharing.test.ts
- docs/reviews/feat-035/README.md

## Open questions
- none
