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

## Paths
- packages/db/src/storage.ts (planned)
- functions/src/avatars.ts (planned)
- apps/web/lib/actions/storage.ts
- apps/web/lib/validate-image.ts
- apps/web/components/editor/canvas/ImageZoneBlock.tsx
- apps/mobile/app/(tabs)/profile/edit.tsx
- tests/acceptance/feat-006-uploads.test.ts (planned)

## Open questions
- none
