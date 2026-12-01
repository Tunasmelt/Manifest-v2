# FEAT-006 — Image and avatar upload

## Intent
Authors fill image zones and set avatars with images stored safely in Cloud Storage.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-024 | Upload an image for an image zone into the author's folder and record its URL, width and height on the block | COMP-03 |
| REQ-025 | Upload an avatar and set it on the profile and on the author summary of the user's documents | COMP-04 |
| REQ-026 | Check image type from the file bytes on the server, not the browser-supplied type | COMP-06 |

## Acceptance
- REQ-024.a: an uploaded PNG lands under `document-images/{uid}/` and the block stores its URL, width and height
- REQ-025.a: after an avatar upload, the profile and every document's author summary show the new avatar
- REQ-026.a: a file named `.png` whose bytes are not an image is rejected
- REQ-026.b: placing, resizing and filling an image zone works in the web editor [review]

## Edge cases
- EC-1: removing an image zone deletes its stored image

## Issues

## Agreed interfaces

- Trusted `uploadZoneImage(db, bucket, uid, { documentId, pageId, bytes })` in `functions/src/uploads.ts` verifies the actor can edit the page and stores validated bytes under `document-images/{ownerUid}/{documentId}/{pageId}/`. It returns `{ storagePath, imageUrl, imageWidth, imageHeight }`. Intrinsic image dimensions are separate from the block's canvas geometry.
- Trusted `savePageWithImageCleanup(db, bucket, uid, documentId, pageId, blocks, expectedUpdatedAt?)` persists the blocks through the document service. It deletes an object only after a successful save removes its last reference from the page. File metadata comes from the trusted upload. Existing Supabase paths remain readable during migration.
- Trusted `uploadAvatar(db, bucket, uid, bytes)` in `functions/src/avatars.ts` uses the verified UID and returns `{ url }`. It updates `users/{uid}.avatarUrl` and `documents/{id}.authorSummary.avatarUrl` for authored documents. The author summary also stores the username and display name. Client-supplied names and MIME types do not select the stored content type.
- Firebase emulator runs use a demo bucket and the loopback endpoints. The live project stays on Spark.

## Paths
- storage.rules
- packages/db/src/storage.ts (planned)
- functions/src/avatars.ts (planned)
- apps/web/lib/actions/storage.ts
- apps/web/lib/validate-image.ts
- apps/web/components/editor/canvas/ImageZoneBlock.tsx
- apps/mobile/app/(tabs)/profile/edit.tsx
- packages/db/package.json
- packages/types/src/document.ts
- functions/src/uploads.ts (planned)
- functions/src/documents.ts
- functions/src/index.ts
- apps/web/lib/actions/documents.ts
- apps/web/lib/actions/profile.ts
- apps/web/app/(app)/settings/profile/page.tsx
- apps/web/components/settings/SettingsShell.tsx
- apps/web/lib/server/firebase.ts
- apps/web/next.config.ts
- apps/web/.env.example
- apps/mobile/lib/firebase.ts
- apps/mobile/lib/auth-context.tsx
- apps/mobile/.env.example
- apps/mobile/lib/storage.ts
- apps/mobile/components/editor/canvas/CanvasPreview.tsx
- apps/web/components/reader/ReaderCanvas.tsx
- tests/acceptance/feat-006-uploads.test.ts (planned)

## Open questions
- none
