# FEAT-014 — Remove Supabase and AI assist

## Intent
Nothing in the shipped code depends on Supabase or the dropped AI assistant.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-062 | Remove every Supabase client, dependency, migration and generated type | COMP-10 |
| REQ-063 | Remove the AI assist route and panel | COMP-06 |
| REQ-064 | Enforce import direction, the firebase-admin boundary and the no-mock-fallback rule with scripts | COMP-10 |

## Acceptance
- REQ-062.a: no file under apps, packages or functions mentions supabase
- REQ-062.b: no package.json lists a Supabase dependency
- REQ-063.a: the ai-assist route and AIAssistPanel no longer exist and nothing imports them
- REQ-064.a: the dependency check fails when a package imports upward or a client file imports firebase-admin
- REQ-064.b: the no-mocks check fails on a catch block that returns fallback data

## Edge cases
- EC-1: the web build and both typechecks still pass after removal

## Issues
Test-only reopen (ISS-99). FEAT-025 removes the Firebase emulator test foundation. Re-record the carried behaviour checks against local Postgres and locally signed Neon sessions. No product requirement changes.

## Agreed checks

- Scan shipped repository-controlled source and configuration, excluding generated build output and dependencies. Remove the legacy provider clients, generated types, package dependencies, migration directory and AI assist route, component and entry points. Preserve the migrated Firebase workflows.
- `node scripts/check-dependencies.mjs [root]` checks the workspace import graph, including package subpaths and relative imports. It rejects upward imports, cross-app imports and client access to Firebase Admin or trusted modules. Server actions are callable from client modules through the Next.js server-action boundary. It reports source paths and uses a nonzero exit status for violations.
- `node scripts/check-no-mocks.mjs [root]` rejects catch blocks that hide data-layer failures by returning fabricated records, empty arrays or objects, and mock variables. A typed not-found result, a surfaced error, and a fallback used only for display formatting are valid.
- The cleanup acceptance test proves the builds run with Firebase demo environment variables and no legacy credentials. It checks removal of the runtime dependency before attempting the web build and both app typechecks.

## Paths
- apps/** (planned)
- packages/** (planned)
- functions/** (planned)
- supabase/** (planned)
- package.json
- pnpm-lock.yaml
- scripts/check-dependencies.mjs (planned)
- scripts/check-no-mocks.mjs (planned)
- .dependency-cruiser.cjs (planned)
- tests/acceptance/feat-014-cleanup.test.ts (planned)

## Open questions
- none
