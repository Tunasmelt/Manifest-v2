# FEAT-025 — Remove Firebase

## Intent
Nothing in the shipped code, configuration or tests depends on Firebase; the Neon backend (ADR-008) is the only backend.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-100 | Remove the Firebase backend: Cloud Functions source, Security Rules, indexes and Firebase project configuration | COMP-04 |
| REQ-101 | Remove the Firebase client code from `packages/db`, the web app and the mobile app, and the Firebase variables from their environment examples | COMP-03 |
| REQ-102 | No workspace package depends on a Firebase package | COMP-10 |
| REQ-103 | The dependency check rejects any Firebase import | COMP-10 |
| REQ-104 | The test suite runs without Firebase | COMP-10 |

## Acceptance
- REQ-100.a: `functions/src`, `firebase.json`, `.firebaserc`, `firestore.rules`, `storage.rules` and `firestore.indexes.json` do not exist, and no script in `functions/package.json` builds, serves or deploys `functions/src`
- REQ-101.a: no source file under `apps`, `packages` or `functions` imports `firebase`, `firebase-admin`, `firebase-functions` or an `@firebase/*` package, or a module under `apps/web/lib/server/firebase`, `apps/mobile/lib/firebase` or `functions/src`
- REQ-101.b: `packages/db` exports only modules that exist and import no Firebase package; the Firebase-only exports `./client`, `./documents`, `./pages`, `./profiles`, `./publish`, `./storage` and `./collaborators` are gone
- REQ-101.c: no `.env.example` under `apps` names a variable containing `FIREBASE` or `FIRESTORE`
- REQ-102.a: no `package.json` in the workspace lists `firebase`, `firebase-admin`, `firebase-functions`, `firebase-tools` or an `@firebase/*` package, and `pnpm-lock.yaml` resolves none of them
- REQ-103.a: `node scripts/check-dependencies.mjs <root>` exits nonzero and names the file when a web client file, a web server file, a mobile file, a `packages/*` file or a `functions/neon` file imports a Firebase package, and exits zero on the workspace
- REQ-104.a: no file under `tests/acceptance` or `tests/unit` imports a Firebase package or `functions/src`, and the Neon acceptance suites get sessions from a local signing key instead of the Firebase Auth emulator

## Edge cases
- EC-1: after removal, the web build, both app typechecks and `pnpm check:architecture` pass with no Firebase environment variable set and no reachable editor API; the sitemap does not call the editor API during the build
- EC-2: types and helpers still used after removal (the `Publication` type in the web editor components, `DbError`) come from a module that imports no Firebase package

## Issues

## Agreed checks
- Removal scope (REQ-100, REQ-101): `functions/src/**`, the compiled `functions/lib/**`, `firebase.json`, `firestore.rules`, `storage.rules`, `firestore.indexes.json`, `firebase-debug.log`, `firestore-debug.log`; in `packages/db/src` the modules `client`, `collaborators`, `documents`, `pages`, `paginate`, `profiles`, `publish` and `storage` and their exports; `apps/web/lib/server/firebase.ts`, `apps/web/app/api/check-username/route.ts` (no caller), `apps/web/lib/actions/writing.ts` (no caller); `apps/mobile/lib/firebase.ts` and `apps/mobile/lib/oauth.ts` (no caller); the Firebase emulator branch of `apps/mobile/lib/storage.ts`; the Firebase keys in `apps/web/.env.example` and `apps/mobile/.env.example`. `functions/neon` stays and `functions/package.json` keeps only what `functions/neon` needs.
- Dependencies (REQ-102): remove `firebase`, `firebase-admin`, `firebase-functions`, `firebase-tools` and `@firebase/rules-unit-testing` from every `package.json` and the lockfile with pnpm. No package is added.
- Architecture check (REQ-103): `scripts/check-dependencies.mjs` replaces its firebase-admin client boundary with a rule that rejects any Firebase package import anywhere in `apps`, `packages` and `functions`. The FEAT-014 test of the old boundary is ported in step 3 (FEAT-014 reopen).
- Tests (REQ-104): each feature that owns a Firebase-only acceptance file is reopened (`reopen-red`, test-only, no REQ broken) and the file is deleted and dropped from its Paths: FEAT-003 (`feat-003-firestore-rules`, `feat-003-storage-rules`), FEAT-007 (`feat-007-publish`), FEAT-008 (`feat-008-sharing`), FEAT-009 (`feat-009-reader`), FEAT-010 (`feat-010-explore`), FEAT-011 (`feat-011-comments-polls`), FEAT-012 (`feat-012-anthologies`), FEAT-013 (`feat-013-sessions-studio`). Each one's Neon suite already covers its REQs. The Neon suites of FEAT-007, FEAT-008 and FEAT-017 to FEAT-024 are rewritten in place (same file and test names, so they stay carried checks) to sign sessions with a local EdDSA key and JWKS server through `createTokenVerifier`, as FEAT-013 does. Unit tests under `tests/unit` that use Firebase are deleted or rewritten against Postgres.
- Test foundation: `tests/support/global-setup.ts` starts the Firebase emulators and `vitest.config.ts` and `.claude/harness.config.json` set Firebase variables. These are guarded; see Open questions.
- Docs: ARCHITECTURE.md COMP-03, COMP-04, COMP-05 and COMP-10 drop Firebase; SPEC.md and CLAUDE.md lose Firebase wording where it describes the current stack.

## Paths
- functions/src/** (planned)
- functions/lib/** (planned)
- functions/package.json
- functions/tsconfig.json
- firebase.json (planned)
- firestore.rules (planned)
- storage.rules (planned)
- firestore.indexes.json (planned)
- packages/db/** (planned)
- apps/web/** (planned)
- apps/mobile/** (planned)
- scripts/check-dependencies.mjs
- package.json
- pnpm-lock.yaml
- tests/acceptance/feat-025-remove-firebase.test.ts (planned)

## Open questions
- Test foundation: the emulator start in `tests/support/global-setup.ts`, the emulator wording in `vitest.config.ts` and the Firebase variables in `.claude/harness.config.json` are guarded, so the project owner edits them. Both files are in every feature's frozen set (`frozen_extra`), so editing them changes every baseline's frozen hash and the next `verify` of any feature marks it invalid. Choose: re-baseline every feature with a test-only reopen after the edit, change the harness so `frozen_extra` is checked separately, or keep `firebase-tools` as a dev dependency and the emulator start until a later step.
