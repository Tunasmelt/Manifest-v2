# FEAT-032 — Hosted Neon APIs and HTTPS review environment

## Intent
Ship the existing APIs as reproducible deployment artifacts and review them with the web app in an isolated, named HTTPS environment. Production stays unchanged.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-139 | Build and migrate all existing Neon APIs for isolated hosted review | COMP-04 |
| REQ-140 | Review the web app and APIs together over HTTPS | COMP-06 |

## Acceptance
- REQ-139.a: a clean Functions build produces independently importable profile, editor and publication handlers, includes profile migration assets, and signed-out profile/editor writes return 401 without connecting to a database
- REQ-139.b: the review migration runner applies all thirteen existing SQL migrations to dedicated local Postgres, records checksums, supports an unchanged repeat with no new migrations, and leaves profile, document, image, poll and anthology tables usable
- REQ-139.c: inventory and review deployment record branch IDs, origins, revisions, runtime, storage configuration and an actually delivered due publication; default Neon resources and Firebase Spark remain unchanged [review]
- REQ-140.a: a named non-production HTTPS frontend serves /auth/mobile and uses the isolated Auth, profile and editor endpoints with the exact trusted origin configured [review]
- REQ-140.b: hosted authenticated profile creation, document create/save/reopen, denied unauthorized writes, avatar and private image write/read and public Reader access are observed against the review branch [review]

## Edge cases
- EC-1: review migration rejects a default branch, an absent branch ID or a name outside review-feat-032 before acquiring a database connection

## Agreed interfaces
- scripts/build-neon-functions.mjs exports async buildFunctions(outputDirectory), building the existing three entry points into profile/index.mjs, editor/index.mjs and publish/index.mjs. Bundle dependencies for Linux Node 24 ESM with a createRequire banner for CommonJS libraries; copy the two existing profile migrations alongside profile/index.mjs. Build through the installed Functions esbuild, without a new dependency. The Functions build command typechecks then invokes this script. Keep the root/web/mobile Node 22 toolchain; explicitly exercise these deployment artifacts under Node 24 as well.
- scripts/migrate-neon-review.mjs exports async migrateReview(pool, branch), with branch {id:string,name:string,isDefault:boolean}. Require a nonempty ID, isDefault strictly false and name exactly review-feat-032. Before any connection validate that boundary. Reuse packages/db's existing applyMigrations through a small esbuild bundle or existing package exports; collect the thirteen existing SQL files in a temporary directory, preserve their exact names/bytes, apply under the existing advisory lock/checksum protocol, and clean up the temporary directory. Return the applied filename list. No SQL migration edits or invented replacement schema.
- neon.ts declares profile, editor and publish with prebuilt directories and bundler none; deployment instructions build first. Branch settings select nodejs24. Injected DATABASE_URL, Auth and AWS variables remain Neon-managed. Never copy production env overrides into review Functions. Preserve bucket visibility, trigger and existing default branch settings.
- Remove profile API startup DDL; migration is an explicit pre-deploy step using the review migration runner, not every cold start. Keep existing token verification and route handlers. All three pools retain bounded size and sanitized idle-error handling.
- Automated tests use dedicated loopback manifest_feat032_test and real generated artifacts; no remote credentials, source-string assertions or fabricated success responses. Tests may bundle the migration helper using installed esbuild to load workspace SQL helpers. A default branch rejection must be observable before any pool.connect call.
- Hosted setup is orchestrator work after local code review: isolated review-feat-032 branch, no production mutation, no paid upgrades. Record actual deployment and browser evidence separately; local fixtures never close hosted review lines. Frontend hosting choice is pending owner response. Do not mark accepted until all review lines have observed evidence.

## Paths
- neon.ts
- functions/package.json
- functions/neon/api-entry.ts
- scripts/build-neon-functions.mjs
- scripts/migrate-neon-review.mjs
- tests/acceptance/feat-032-hosted-review.test.ts (planned)
- tests/unit/feat-032-build.test.ts (planned)
- docs/reviews/feat-032/README.md (planned)

## Open questions
- none
