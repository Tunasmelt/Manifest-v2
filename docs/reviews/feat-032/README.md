# FEAT-032 review environment

Status: local regression and hosted review passed. Final Solo Harness acceptance and GitHub state are recorded in [HANDOFF](../../HANDOFF.md).

## Isolation and inventory — December 13, 2026

| Resource | Observed state |
| --- | --- |
| Git branch | `feat/feat-032-hosted-review`, based on FEAT-031 `b7cc7f3` |
| Neon project | `manifest`, `cold-block-07615407`, AWS us-east-2, Postgres 18 |
| Existing live branch | `main`, `br-frosty-waterfall-bed9dtd4`; inspected read-only |
| Existing live services | Auth; public-read avatars; private document-images; only publish deployed, deployment 1, Node 24, December 4 |
| Review branch | `review-feat-032`, `br-soft-sound-bem2kn3m`; schema-only, no production rows copied |
| Review expiry | December 20, 2026, 16:00 Dubai / 12:00 UTC |
| Review compute | `ep-billowing-sea-be2w02uo`, fixed 0.25 CU; account-default suspend interval |
| Frontend host | Vercel Hobby, separate project `manifest-feat032-review`, `prj_ccWMlMyojvqHrNKSNx9YCVOkOj43` |

The first branch-create request attempted an explicit five-minute suspend interval and was rejected by the account. No branch was created by that request. Retrying with account defaults created the review branch; no billing upgrade was requested. Local `.neon` now points at the review branch. Checkout used `--no-env-pull`, preserving existing local environment files and credentials.

The final configuration plan explicitly targeted `br-soft-sound-bem2kn3m`, with no conflicts, and created separate Auth, storage, profile, editor, publish and schedule resources. Apply and checkout both used `--no-env-pull`; subsequent explicit env pulls wrote only to a temporary file outside the repository. No credential values are included here.

## Deployment and endpoint settings

| Component | Revision / origin |
| --- | --- |
| Web preview | [Open review site](https://manifest-feat032-review-hi0s6vx98-wades-projects-a38ed0c8.vercel.app), deployment `dpl_8AcpS6qgqeZK98cGSDEt772XC9UG`, Preview environment, READY |
| Web source | Git archive of `b7cc7f3` (FEAT-031); FEAT-032 changes no web source. Uploaded from a clean temporary archive, excluding local credentials and untracked files |
| Web runtime | Node 22; `apps/web`, Next.js; frozen pnpm install |
| Profile API | `https://br-soft-sound-bem2kn3m-profile.compute.c-9.us-east-2.aws.neon.tech`, deployment 1, Node 24 |
| Editor API | `https://br-soft-sound-bem2kn3m-editor.compute.c-9.us-east-2.aws.neon.tech`, deployment 1, Node 24 |
| Publication API | `https://br-soft-sound-bem2kn3m-publish.compute.c-9.us-east-2.aws.neon.tech`, deployment 1, Node 24 |
| Auth base | `https://ep-billowing-sea-be2w02uo.neonauth.c-9.us-east-2.aws.neon.tech/neondb/auth` |
| Auth JWKS | Auth base plus `/.well-known/jwks.json` |
| Storage | `https://br-soft-sound-bem2kn3m.storage.c-9.us-east-2.aws.neon.tech`, us-east-2; avatars public-read, document-images private |
| Trusted Auth origin | Exact web preview origin above; no wildcard and no production allowlist edit |
| Schedule | `trigger-87a55e63-30f4-4186-97e9-534e5563cb48`, publish `/`, every minute, enabled |

Vercel rejected a Preview as the first deployment of an empty project. The new, separate review project was bootstrapped in its provider-labelled Production slot (`dpl_FdAx3Hdu27xAV54pSHcVMby9suEK`) **without backend credentials**. The configured application above is the subsequent Preview deployment. The bootstrap domain is not the review entry point and is not a production Manifest deployment. No existing hosting project was modified or connected for automatic Git deployments.

Set these only in the review app's environment:

| Consumer | Variable | Value |
| --- | --- | --- |
| Web server | `MANIFEST_API_URL` | Profile API origin above |
| Web server | `MANIFEST_NEON_EDITOR_URL` | Editor API origin above |
| Web server | `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL` | Review Auth values above |
| Web server | `NEON_AUTH_COOKIE_SECRET` | Independently generated secret, stored encrypted in Vercel Preview only |
| Mobile review build | `EXPO_PUBLIC_MANIFEST_API_URL` | Profile API origin above |
| Mobile review build | `EXPO_PUBLIC_MANIFEST_NEON_EDITOR_URL` | Editor API origin above |
| Mobile review build | `EXPO_PUBLIC_NEON_AUTH_URL` | Review Auth base above |
| Mobile review build | `EXPO_PUBLIC_AUTH_ORIGIN` | Exact web preview origin above |

Database/Auth/AWS runtime settings for the APIs are injected by Neon on the review branch. No production runtime database override was uploaded. Mobile endpoint settings are documented; this slice does not replace an installed mobile artifact or claim Google/device consent evidence.

## Build and migration evidence

- `pnpm --filter @manifest/functions build` typechecks and builds three self-contained Node 24 ESM directories. `neon.ts` ships those exact directories with `bundler: none`. CommonJS dependencies use a createRequire banner. Profile SQL assets are included byte-for-byte; startup no longer runs DDL.
- SHA-256 profile archive entry: `d8a5fd95568b67972c89e54c272b54fd6de1b89258fbca4232238f5241c4dd4c`.
- SHA-256 editor archive entry: `89840e41c85e7297196f43b4c9745639a62d9556429865dd6aed5e18d6dc7743`.
- SHA-256 publish archive entry: `9da05c1446e0117fd59c4e9c9a18e659a48daef35238fb4d61f46773f6c7245d`.
- A schema-only clone held 20 empty application/metadata tables and an empty migration ledger. After checking the exact branch ID and zero rows in every table, only its empty application/metadata schemas were recreated. Existing migration SQL and production history were not modified.
- The guarded runner reused the existing advisory lock/checksum implementation and applied `0001-profiles.sql`, `0002-avatars.sql`, then `001-editor.sql` through `010-anthologies.sql`. Repeat returned `[]`. The same twelve migrations/checksums were tested against dedicated loopback `manifest_feat032_test`; altered checksums and unsafe branch metadata were rejected.
- Three mapped acceptance cases failed on assertions, then froze as `FEAT-032-b1`. All three plus the unit passed under Node 22 and separately under Node 24. Full regression: **416 tests / 80 files**. Workspace types, Functions build, architecture and lockfile checks passed. Lint passed with the existing warning backlog; no rule was disabled.

For a redeploy, inspect `.neon` and live branch metadata first, build the Functions artifacts, then run `neon config plan --branch br-soft-sound-bem2kn3m`. Apply only the reviewed plan with `neon config apply --branch br-soft-sound-bem2kn3m --no-env-pull`. For explicit migration, import `migrateReview` from `scripts/migrate-neon-review.mjs`, pass a pg pool using the review **unpooled** URL and verified `{ id, name, isDefault: false }` metadata, and close the pool afterward. Never substitute the production database URL; the helper's metadata boundary is not a substitute for checking the actual pool target.

## Observed hosted checks

| Check | Observed result |
| --- | --- |
| Managed identity and profiles | Three synthetic `example.invalid` identities used real review Auth. Profile GET created rows; username and interests writes persisted. No verification email was required or sent by the configured sign-up flow |
| Unauthorized calls | Signed-out profile/editor writes returned 401. Another authenticated account's rename returned 403 without changing the document |
| API document flow | Create, save, reopen and exact text comparison passed |
| Avatar | Actual S3-backed upload and anonymous byte-for-byte download passed |
| Private image | Actual S3-backed upload and authenticated byte-for-byte read passed; signed-out API returned 401 and direct anonymous bucket access was denied |
| HTTPS onboarding | Browser sign-in reached username, claimed `feat032_browser`, saved Personal essays and reached Explore with the correct profile |
| HTTPS editing | Created `888b5d09-61f1-4695-a581-3755b49edf71`, renamed it, added a text block and typed literally. Saved state, title, text and session survived reload |
| Callback relay | `/auth/mobile` returned 400 for missing state and 303 to the fixed `manifest://auth/google` target for a synthetic valid-shaped state/verifier; no-store and no-referrer headers present. Actual Google consent belongs to FEAT-033 |
| Actual scheduled delivery | Document `26f8e7ca-023a-4d2a-be5f-817b66680d9b` scheduled for `2026-12-13T10:39:00Z`, observed public at `10:39:01.305Z` (14:39:01 Dubai), with schedule cleared. The publication endpoint was never manually invoked |
| Public Reader | Scheduled document appeared in Explore. After browser sign-out, its Reader showed the stored text and image, with sign-in-required bookmark control. Image loaded at its actual 2×3 dimensions; anonymous API document/image reads both returned 200 |
| Production comparison | Main still lists only publish deployment 1 from December 4, Node 24, with its original Auth/storage configuration; no profile/editor functions were added there |

One initial author JWT request returned 401 during newly provisioned Auth/JWKS startup; the other account and the unchanged author token subsequently returned 200. The full browser onboarding/session flow then passed. This transient is recorded, not hidden as a guaranteed cold-start success. Real-account Google, password-reset delivery, iOS and release-device testing remain FEAT-033/041/044 work.

The browser-only test identity was deleted from review Auth after sign-out; its fixed test password no longer authenticates. Remaining review data is synthetic. The branch expires December 20; the web preview will then lose its backend unless a replacement is deliberately provisioned. Temporary local credentials stayed outside Git and existing local environment files were preserved. The installed Neon Functions skill was updated in the existing ignored agent-skill directory; no new dependency, MCP server or configuration replacement was needed.

Production remains on its existing configuration. No Firebase billing or service settings were changed.
