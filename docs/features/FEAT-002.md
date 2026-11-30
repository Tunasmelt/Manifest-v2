# FEAT-002 — Firebase data layer

## Intent
Every app reads and writes Firestore through one package that throws clear errors instead of hiding failures.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-006 | Provide Firebase client factories for web browser, web server and mobile that honour emulator settings | COMP-03 |
| REQ-007 | Map every Firebase error to a `DbError` kind and retry only network errors | COMP-03 |
| REQ-008 | Validate every record read from or written to Firestore against its schema | COMP-02 |
| REQ-009 | Page through lists with a cursor rather than an offset | COMP-03 |

## Acceptance
- REQ-006.a: a client created with emulator settings writes and reads back a profile on the emulator
- REQ-007.a: permission-denied maps to forbidden, not-found to not-found, already-exists to conflict, unavailable to network
- REQ-007.b: the retry policy retries network errors and never retries forbidden or not-found
- REQ-008.a: writing a document with a missing required field is rejected before it reaches Firestore
- REQ-009.a: listing 25 documents in pages of 10 returns 10, 10, 5 with no duplicates and a null cursor at the end

## Edge cases
- EC-1: a stored record that fails its schema is reported as a DbError of kind invalid, not returned
- EC-2: listing with a cursor from a deleted document still returns the following items

## Issues

## Agreed interfaces

- `@manifest/db` exports `createFirebaseBrowserClient(options)`, `createFirebaseServerClient(options, settings?)` and `createFirebaseMobileClient(options)`. Each returns a Firestore client. Pass Firebase SDK config through `options.config`, optional `options.emulator = { host, port }` and an optional client app name for browser and mobile. Server settings use the Firebase SDK's server app settings.
- `readRecord(ref, schema)` returns the validated value or throws a `DbError`. `writeRecord(ref, schema, input)` validates the input before writing.
- `DbError.from(error)` classifies Firebase codes. `retryNetwork(operation, maxAttempts = 3)` retries only network failures and treats the limit as the total number of attempts.
- `pageRecords(source, schema, { pageSize, cursor? })` accepts a collection or filter-only query and returns `{ items, nextCursor }`. Documents are ordered by descending `createdAt` and descending document ID. The cursor contains both values and works after the cursor document is deleted.

## Paths
- packages/db/src/index.ts (planned)
- packages/db/src/client.ts
- packages/db/src/errors.ts (planned)
- packages/db/src/retry.ts (planned)
- packages/db/src/paginate.ts (planned)
- packages/db/package.json
- packages/types/src/index.ts
- packages/types/src/document.ts
- packages/types/src/profile.ts
- packages/types/src/highlight.ts
- tests/acceptance/feat-002-data-layer.test.ts (planned)

## Open questions
- none
