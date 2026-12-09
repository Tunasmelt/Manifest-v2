# FEAT-006 — Image and avatar upload

## Intent
Authors fill image zones and set avatars with images stored safely in Neon Object Storage (ADR-008).

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-024 | Upload an image for an image zone into the author's folder and record its URL, width and height on the block | COMP-03 |
| REQ-025 | Upload an avatar and set it on the profile; documents read the author's avatar from the profile | COMP-04 |
| REQ-026 | Check image type from the file bytes on the server, not the browser-supplied type | COMP-06 |

## Acceptance
- REQ-024.a: the editor's `POST /editor/images?documentId=&pageId=` with PNG bytes from the document's owner stores the object under `document-images/{uid}/{documentId}/{pageId}/` and returns `{ storagePath, imageWidth, imageHeight }`; a later `save` that places that `storagePath` on an image block keeps it with those dimensions; another user gets 403 and nothing is stored
- REQ-024.b: `GET /editor/images/{storagePath}` returns the stored bytes with their content type to the document's owner, 403 to another user, 401 signed out and 404 for an unknown path
- REQ-025.a: the profile API's `PUT /v1/me/avatar` with JPEG bytes stores the object under `avatars/{uid}/`, `GET /v1/me` then returns an `avatarUrl` that ends with that key, and a second upload deletes the first object
- REQ-026.a: on both upload routes, bytes that are not JPEG, PNG, GIF or WebP (text named `.png`, SVG), an empty body and a body over 10 MiB get 400 whatever the request's `Content-Type`, and nothing is stored
- REQ-026.b: placing, resizing and filling an image zone works in the web editor, and setting an avatar works on web and mobile [review]

## Edge cases
- EC-1: a `save` that removes an image block deletes its object and record; deleting the page or the document deletes all of its images
- EC-2: a `save` with an image block whose `storagePath` was not uploaded to that page gets 400 and changes nothing

## Issues
Test-only reopen (ISS-99). FEAT-025 removes the Firebase emulator test foundation. Re-record the carried behaviour checks against local Postgres and locally signed Neon sessions. No product requirement changes.
- ISS-1: ADR-008 moves uploads from Cloud Storage and Cloud Functions to Neon Object Storage and the Neon API, so the Firebase upload callables, Storage rules and author-summary copies no longer apply. Broken by the reopen: REQ-024, REQ-025, REQ-026. `functions/neon/storage.ts`, `functions/neon/editor.ts`, `functions/neon/api.ts`, `apps/web/lib/actions/storage.ts`, `apps/web/components/editor/canvas/ImageZoneBlock.tsx`, `apps/web/app/(app)/settings/profile/page.tsx` and `apps/mobile/app/(tabs)/profile/edit.tsx` import no `firebase`, `firebase-admin`, `@firebase/*`, `apps/web/lib/server/firebase.ts`, `apps/mobile/lib/firebase.ts` or `functions/src/**`.

## Agreed interfaces
- `neon.ts` declares buckets `document-images` (`private`) and `avatars` (`public_read`). Credentials come from the branch's `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3` and `AWS_REGION` (`neon env pull`); clients use path-style addressing. Only `functions/neon` holds them.
- `functions/neon/storage.ts` exports the `ObjectStore` interface `{ put(bucket, key, bytes, contentType), get(bucket, key) → { bytes, contentType } | null, delete(bucket, key) }`, `createS3ObjectStore(env)` over `@aws-sdk/client-s3`, and `sniffImage(bytes)` → `{ contentType, width, height } | null` for JPEG, PNG, GIF and WebP from the bytes (JPEG, PNG and WebP dimensions through `parseImageDimensions` from `@manifest/core`). A `storagePath` is `{bucket}/{key}`.
- Every upload passes `storageUploadAllowed` from `functions/neon/access.ts` (FEAT-003) with the sniffed content type, never the request's.
- Editor: `createNeonEditorHandler(pool, verify, options?)` takes `options.store: ObjectStore`; without a store the image routes answer 503. `POST /editor/images?documentId=&pageId=` takes the raw bytes as the body and needs write access; the key is `{ownerId}/{documentId}/{pageId}/{random}.{ext}`. Migration `functions/neon/004-images.sql` adds `manifest_editor.images` (storage_path primary key, document_id, page_id, content_type, width, height, created_at) with cascades from pages and documents. `save` accepts image blocks whose `storagePath` is in `images` for that page and sets `imageWidth` and `imageHeight` from the record; a client-sent `imageUrl` is dropped. After a committed save, page delete or document delete, the editor deletes the objects that lost their record. `GET /editor/images/{storagePath}` streams the object to readers allowed by `documentAccess` (owner-only until steps 8–9).
- Profile API: `createApiHandler({ pool, verify, store?, avatarBaseUrl? })`. `PUT /v1/me/avatar` takes raw bytes up to 10 MiB, stores `avatars/{uid}/{random}.{ext}`, sets `manifest.profiles.avatar_url` (migration `functions/neon/migrations/0002-avatars.sql`) to `{avatarBaseUrl}/{key}`, deletes the previous avatar object, and returns `{ data: Profile }` with `avatarUrl`. `avatarBaseUrl` is the public path-style URL of the `avatars` bucket.
- Web: `apps/web/app/api/images/[...path]/route.ts` forwards image reads to the editor with the session's access token, so `<img>` uses same-origin URLs built from `storagePath`. Image zone uploads go through a server action that forwards the bytes to the editor; avatar uploads forward to the profile API. Next's server action body limit (11 MB) stays.
- Mobile: avatar upload calls `PUT /v1/me/avatar` with the access token; the canvas preview loads document images from `EXPO_PUBLIC_MANIFEST_NEON_EDITOR_URL` `/images/{storagePath}` with an `Authorization` header.
- Tests use an in-memory `ObjectStore`, the loopback Postgres on port 55417 (`manifest_feat017_test` for the editor, `manifest_feat004_test` for the profile API) and a local JWKS, as FEAT-004 and FEAT-017. A run against the real Neon bucket is done by hand and recorded here.
- Run-checked 2026-12-05 on Neon `main` after `neon deploy` created both buckets, with credentials injected by `neon-env run`: `document-images` put, get and delete work and an anonymous read gets 403; `PUT /v1/me/avatar` through the profile API stores a publicly readable avatar, a second upload deletes the first (old URL 404), `GET /v1/me` returns the new URL, and text sent as `image/png` gets 400. The profile API applied `0002-avatars.sql` to `main`. On 2026-12-05 the editor image routes ran against the real `document-images` bucket through the web app: upload, read through `/api/images/...` (401 signed out), save with server dimensions, and removal of the block making the image unreadable (404).

## Paths
- neon.ts
- package.json
- pnpm-lock.yaml
- functions/package.json
- functions/neon/storage.ts (planned)
- functions/neon/editor.ts
- functions/neon/index.ts
- functions/neon/004-images.sql (planned)
- functions/neon/api.ts
- functions/neon/api-entry.ts
- functions/neon/profiles.ts
- functions/neon/migrations/0002-avatars.sql (planned)
- packages/db/src/neon-editor.ts
- packages/types/src/document.ts
- packages/types/src/profile.ts
- apps/web/app/api/images/[...path]/route.ts (planned)
- apps/web/lib/actions/storage.ts
- apps/web/lib/actions/documents.ts
- apps/web/lib/actions/profile.ts
- apps/web/lib/server/neon-editor.ts
- apps/web/components/editor/canvas/ImageZoneBlock.tsx
- apps/web/components/editor/canvas/Canvas.tsx
- apps/web/components/editor/EditorShell.tsx
- apps/web/app/(app)/settings/profile/page.tsx
- apps/web/components/settings/SettingsShell.tsx
- apps/web/components/reader/ReaderCanvas.tsx
- apps/web/next.config.ts
- apps/mobile/app/(tabs)/profile/edit.tsx
- apps/mobile/lib/auth-context.tsx
- apps/mobile/lib/storage.ts
- apps/mobile/components/editor/canvas/CanvasPreview.tsx

- tests/acceptance/feat-006-neon-uploads.test.ts (planned)

## Open questions
- none
