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

## Paths
- supabase
- apps/web/lib/supabase
- apps/mobile/lib/supabase.ts
- packages/db/src/types.ts
- packages/db/src/queries
- apps/web/app/api/ai-assist/route.ts
- apps/web/components/editor/AIAssistPanel.tsx
- scripts/check-no-mocks.mjs (planned)
- .dependency-cruiser.cjs (planned)
- tests/acceptance/feat-014-cleanup.test.ts (planned)

## Open questions
- none
