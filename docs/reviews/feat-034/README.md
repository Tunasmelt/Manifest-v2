# FEAT-034 — Mobile publication controls

## Scope and environment

The native editor reuses the existing Neon publication, schedule and cancellation handlers. Pending text, title and typography changes must pass the existing save flow before a publication request is sent. Draft-link copying and collaborator management remain FEAT-035.

Automated acceptance uses only dedicated loopback Postgres `manifest_feat034_test`, the existing migrations/HTTP handler, signed local JWKS sessions and the shared HTTP client. Timezone cases exercise actual platform date conversion. No migration, dependency or production configuration change is required.

Device review uses a disposable synthetic identity on the existing isolated `review-feat-033` branch (`br-noisy-term-bewm6brw`) and a separately installed Android package, `com.manifest.app.publicationreview`, labelled Manifest Publication Review. The owner's existing Manifest Review app, sessions and documents are preserved. Review resources expire December 20, 2026 at approximately 14:52 Dubai; production and Firebase Spark remain unchanged.

## Implementation and automated coverage

Shared client types now expose the existing three publication commands and nullable publication results. The native sheet uses the existing design-system Button and core transition rules. Opening it refreshes publication metadata without replacing page/text buffers. Actions wait for an active save and flush remaining edits through `savePending`; synchronous locks prevent overlapping submissions. Failed saves or requests never apply a new publication result. Date/time inputs survive failures and closing the sheet.

Four new mapped cases failed on assertions against the original stubs, with working database/HTTP/authentication fixtures, then froze as `FEAT-034-b1`. All four pass after implementation, alongside two sequential unit slices.

| Case | Actual coverage |
| --- | --- |
| REQ-143.a | Flush-before-request, private/draft/public persistence, reopen, rollback and retained first publication through actual HTTP/Postgres |
| REQ-144.a | Real timezone conversion across UTC date boundaries, schedule/cancel persistence and local due delivery retaining publication history |
| EC-1 | Deferred/failed saves block requests; actual stale-revision canvas recovery and HTTP 503 preserve writing and reject false acknowledgement |
| EC-2 | Actual API rejects private-to-public and non-owner writes; invalid calendar/clock/equal/past/skipped-DST local times are rejected |

Repeated DST hours deliberately use the platform's earlier occurrence, disclosed beside the inputs. The preview names the device timezone. Timezone mutations in tests are restored. No API success is mocked and no UI source-string assertions substitute for device evidence.

## Physical Android review — December 13, 2026

Pixel 9 Pro XL, separate review package, real hosted review Auth/profile/editor APIs and synthetic writing only. No user password, reset code or personal document was used. Maestro performed UI interaction; API reads independently checked persistence.

| Journey | Observation |
| --- | --- |
| State controls | Typed writing, private → draft → public; draft-link availability follows acknowledged state. Private offers no direct public transition |
| Rollback/history | Returned to draft, killed/relaunched, reopened the document and retained writing. Scheduled/cancelled and republished; first publication remained `2026-12-13T12:02:08.798Z` |
| Local scheduling | Device Asia/Dubai `2026-12-14 09:15` persisted as `2026-12-14T05:15:00.000Z`, with the local schedule and timezone displayed. Cancellation retained draft and cleared the schedule |
| Invalid calendar | `2030-02-30 09:15` showed a validation error, kept both fields and left the draft unchanged; correcting the date allowed scheduling |
| Rejected mutation | A controlled second client moved the synthetic document to private while the open sheet still held its last acknowledged draft. Publish returned a real API rejection; no public success was shown, fields were retained, and closing/reopening refreshed private state |
| Failed save/recovery | A controlled second client changed the page revision. Local typing caused a real conflict; Make draft was blocked with the kept-draft message, server state stayed private and its newer writing was not overwritten. The local conflicting text survived process death/relaunch |
| Repeated taps | Two rapid taps on rollback and on a blocked publication action did not bypass the lock or change the expected result. Exact request ordering is asserted by the automated orchestration cases; device server-request counts were not instrumented |

The non-owner denial and delayed-save/HTTP-outage cases are actual local API tests, not claims of a second interactive physical-device session or a hosted outage. Due delivery in this slice uses the actual publisher with a controlled local clock; hosted due delivery was separately observed in FEAT-032. No new scheduler configuration or hosted backend deployment was needed.

## Artifacts and screenshots

The initial complete device journey used APK SHA-256 `625ac03becfb7ac9ad3b1c117b94a43e693942f633483ffeb5066c6ab2375419`, bundle `9a0ace39b947bdca56ae21c5f0b25c787206b420810b59b2230ff7caf50dacfb`. Subsequent lint review replaced the custom button render helper with the existing Button component and ordered the editor imports. The sheet/helper then reported zero scoped lint warnings.

- [Rollback and retained first publication](screenshots/rollback.png)
- [Acknowledged local schedule](screenshots/scheduled.png)
- [Rejected request and retained fields](screenshots/rejected-request.png)
- [Save conflict blocks publication](screenshots/blocked-save.png)

Those four screenshots record the initial complete device journey. The final installed APK is SHA-256 `ebe9c97d05044e8b45a7c8c6ab236b0a0adfc71e382aff3f4564291501d85855`; its packaged bundle exactly matches export `c27427d0cf94e9ad824cd8554e1570bb571d8d04a9aa39d831f0f20f86ea5026`. Artifact: `%TEMP%/manifest-feat034-review/manifest-feat034-review.apk`.

The final APK repeated typed save, rapid Make draft taps, publication, rollback, scheduling, cancellation, making private and the restored-conflict publication block. Its separate synthetic document retained writing and first publication `2026-12-13T12:17:39.807Z`; after cancellation/making private, the actual API showed private, no schedule and the same timestamp. Final screenshots: [Public](screenshots/final-public.png), [Schedule](screenshots/final-scheduled.png), [Blocked save after recovery](screenshots/final-blocked-save.png).

Native builds use the existing external cache; packaged bundle bytes were compared to the current export before each installation. Review APKs are debug-signed and contain only review endpoints. Temporary native application-ID/label edits were restored and checked byte-for-byte against their originals, without clearing the owner's original review app data.

Android displays a 16 KB page-size compatibility warning for cached native libraries, including Expo modules, Reanimated/worklets and Skia. Product checks continued through Android's compatibility mode. This is explicitly tracked under FEAT-044; the debug artifact is not a signed release or proof of 16 KB release compatibility. iOS remains FEAT-041/044.

## Verification and closeout

The first default full regression passed 425/426 cases; the existing frozen lint subprocess hit its 45-second launch timeout. A bounded `pnpm exec vitest run --maxWorkers=2` then passed **426 tests across 84 files**. No frozen timeout/test was changed. Workspace typechecks, lint, architecture, lockfile checks, web/Functions builds and Android export/build passed. Type review corrected an exact-optional-property mismatch before device review. New sheet lint warnings were removed through the existing Button rather than rule suppression.

Final lint reports zero errors, 17 existing mobile warnings and 38 existing web warnings; import ordering removes five prior warnings and no new warnings remain in the sheet/helper. No dependency or lockfile change was needed.

The disposable account was signed out on the Pixel, both owned synthetic documents were deleted through the authenticated API, and that account alone was deleted through Neon CLI with the explicit review project/branch IDs. Temporary session credentials were held in memory and cleared. The original owner review app/accounts/writing and production settings were preserved. The separate publication-review app remains installed at Welcome back.

HANDOFF records the final candidate's Solo Harness acceptance source and GitHub quality status. Historical initial runs do not establish freshness for the final candidate.
