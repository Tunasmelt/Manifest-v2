# FEAT-012 — Anthologies

## Intent
An author binds their documents into an ordered volume with chapter titles and publishes it.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-053 | Create, rename and delete an anthology | COMP-03 |
| REQ-054 | Add, remove and reorder documents in an anthology with chapter titles and notes | COMP-03 |
| REQ-055 | Move an anthology through content states like a document | COMP-03 |
| REQ-056 | The studio anthologies screen and public anthology page use the data layer | COMP-06 |

## Acceptance
- REQ-053.a: a new anthology is private and owned by its creator
- REQ-054.a: reordering entries keeps every document once, in the new order
- REQ-054.b: an author can only add their own documents
- REQ-055.a: a public anthology is readable signed out and lists only its public documents
- REQ-056.a: managing and reading anthologies works on web [review]

## Edge cases
- EC-1: deleting a document removes it from every anthology

## Issues

## Paths
- packages/db/src/anthologies.ts (planned)
- apps/web/lib/actions/anthology.ts
- apps/web/app/(app)/anthologies/[id]/page.tsx
- apps/web/app/(app)/studio/anthologies/page.tsx
- apps/web/components/anthology/AnthologyManager.tsx
- tests/acceptance/feat-012-anthologies.test.ts (planned)

## Open questions
- none
