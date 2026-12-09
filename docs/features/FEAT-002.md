# FEAT-002 — Postgres data layer

## Intent
The API reads and writes Postgres through one package that validates rows, pages with cursors, applies migrations once, and throws clear errors instead of hiding failures (ADR-008).

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-006 | Create a bounded Postgres connection pool and run work in a transaction that commits on success and rolls back on error | COMP-03 |
| REQ-007 | Map every Postgres and connection error to a `DbError` kind and retry only network errors | COMP-03 |
| REQ-008 | Validate every row read from or written to Postgres against its schema | COMP-03 |
| REQ-009 | Page through lists with a keyset cursor rather than an offset | COMP-03 |
| REQ-096 | Apply ordered SQL migrations exactly once each and record them | COMP-03 |

## Acceptance
- REQ-006.a: a pool created from the test connection string runs a query and returns its rows
- REQ-006.b: a transaction whose callback throws leaves none of its writes; one that returns keeps all of them
- REQ-007.a: unique violation maps to conflict, foreign key and check violations to invalid, serialization failure and deadlock to conflict, insufficient privilege to forbidden, and a refused or dropped connection to network
- REQ-007.b: the retry policy retries network errors up to the attempt limit and never retries conflict, forbidden or invalid
- REQ-008.a: writing a row whose input fails its schema is rejected with kind invalid before any statement reaches Postgres
- REQ-008.b: reading a row that fails its schema throws a `DbError` of kind invalid instead of returning it
- REQ-009.a: listing 25 rows in pages of 10 returns 10, 10, 5 in descending creation order with no duplicates and a null cursor at the end
- REQ-096.a: applying the same migration directory twice runs each file once and records its name and checksum
- REQ-096.b: a recorded migration whose file content changed is refused with kind invalid and nothing else is applied

## Edge cases
- EC-1: a cursor taken from a row that was deleted still returns the rows after it
- EC-2: rows with the same creation time are ordered by ID and never repeated or skipped across pages
- EC-3: two runners applying migrations at once apply each file exactly once

## Issues
Test-only reopen (ISS-99). FEAT-025 removes the Firebase emulator test foundation. Re-record the carried behaviour checks against local Postgres and locally signed Neon sessions. No product requirement changes.
- ISS-1: ADR-008 replaces Firestore with Postgres. The Firebase client factories, Firestore record helpers and Firestore pagination are no longer this feature's contract; they stay in `packages/db` for the features still on Firebase until FEAT-025 removes them. So that FEAT-025 can delete them, no module under `packages/db/src/sql` imports `firebase`, `firebase-admin`, or a `packages/db` module outside `src/sql` other than `errors` and `retry`. Broken by the reopen: REQ-006, REQ-007, REQ-008, REQ-009.

## Agreed interfaces
- `@manifest/db/sql` exports the Postgres data layer. Only API code (`functions/neon`) imports it; web and mobile never connect to Postgres.
- `createPool(connectionString, options?)` returns a `pg` `Pool` with a bounded size (default 5) and a connection timeout (default 5 s). `withTransaction(pool, run)` runs `run(client)` between `begin` and `commit`, rolls back when `run` throws, and rethrows the original error as a `DbError`.
- `DbError.from(error)` classifies Postgres SQLSTATE codes (`23505`, `40001`, `40P01` → conflict; `23503`, `23514`, `22P02` → invalid; `42501` → forbidden; class `08` and `57P01` → network) and Node socket codes (`ECONNREFUSED`, `ECONNRESET`, `ETIMEDOUT` → network) in addition to the existing Firebase codes. `retryNetwork` is reused unchanged.
- `readRow(client, schema, text, values)` returns the validated first row or throws `not-found`; `readRows(client, schema, text, values)` validates every row. `writeRow(client, schema, input, statement)` validates `input` first, then runs `statement(data)` which returns `{ text, values }`, and returns the validated written row.
- `pageRows(client, schema, { text, values, pageSize, cursor })` wraps a trusted constant `select` that exposes `created_at` and `id` columns, orders by `created_at desc, id desc`, and returns `{ items, nextCursor }` where the cursor is `{ createdAt: ISO string, id }`.
- `applyMigrations(pool, directory)` applies `*.sql` files in file-name order inside one transaction each, under a Postgres advisory lock, recording `name` and SHA-256 `checksum` in `manifest_meta.migrations`. It returns the names it applied.
- Tests use the disposable loopback Postgres database `manifest_feat002_test` on port 55417 with the `manifest_test` role and password, and create their own tables and migration directories.

## Paths
- packages/db/src/sql/index.ts (planned)
- packages/db/src/sql/pool.ts (planned)
- packages/db/src/sql/rows.ts (planned)
- packages/db/src/sql/paginate.ts (planned)
- packages/db/src/sql/migrate.ts (planned)
- packages/db/src/errors.ts
- packages/db/src/retry.ts
- packages/db/package.json
- tests/acceptance/feat-002-data-layer.test.ts

## Open questions
- none
