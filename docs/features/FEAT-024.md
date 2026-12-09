# FEAT-024 — Change typography in the Neon editor preview

## Intent
An author can change the typography preset of an existing private Neon preview document on web and mobile.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-093 | Allow a signed-in owner to change the typography preset | COMP-04 |
| REQ-094 | Persist typography and refresh estimated read time without changing page content | COMP-04 |
| REQ-095 | Offer existing typography controls in the web and mobile editor previews | COMP-06 |

## Acceptance
- REQ-093.a: the owner can switch the preset and receives the updated document while signed-out requests and other accounts are denied
- REQ-094.a: reopening shows the new preset and recalculated read time with unchanged page content, positions, page revisions, word count and writing history
- REQ-095.a: web and mobile apply a new preset and reopen with that preset selected [review]

## Edge cases
- EC-1: choosing the same preset leaves the document revision unchanged, and an invalid preset is rejected without changing the document

## Agreed interfaces
- Send `{ kind: "typography", documentId: string, typographyPreset: "novel" | "journal" | "magazine" }` to POST /editor. Return `{ data: Document }` on 200. Use the existing Firebase identity and editor error envelope.
- Use the existing document row lock to serialize with all editor writes. Recompute read time using the current word count and the chosen preset. Advance the document revision only when changing the preset. Reuse migrations 001 through 003.
- Reuse the typography controls in the editors. Surface save failures, keep page edits and title edits independent, and ensure successive choices persist in the order submitted. Since FEAT-017 ISS-1 the Neon editor is the only editor, authenticated by Neon Auth.

## Running acceptance tests
- Use disposable loopback Postgres database `manifest_feat024_test` on port 55417 with the `manifest_test` role and password. Vitest uses the Firebase Auth emulator.

## Issues
Test-only reopen (ISS-99). FEAT-025 removes the Firebase emulator test foundation. Re-record the carried behaviour checks against local Postgres and locally signed Neon sessions. No product requirement changes.

## Neon (ADR-008, Phase 8 step 15)
- ISS-1 (Phase 8 step 15, FEAT-025): `feat-024-neon-typography.test.ts` is rewritten in place to sign sessions with a local EdDSA key and JWKS server through `createTokenVerifier` instead of the Firebase Auth emulator, keeping each test's file and name so they stay carried checks; it imports no Firebase package. No REQ's behaviour is broken, so no test is new and none fails at red; the ISS is recorded here rather than under Issues because a listed issue needs a test that fails at red.

## Paths
- functions/neon/editor.ts
- packages/db/src/neon-editor.ts
- apps/web/lib/actions/documents.ts
- apps/web/components/editor/EditorShell.tsx
- apps/web/components/editor/TypographyToggle.tsx
- apps/mobile/app/editor/[id].tsx
- tests/acceptance/feat-024-neon-typography.test.ts (planned)

## Open questions
- none
