# FEAT-035 — Mobile draft links and collaborators

## Scope and boundaries

Native author sharing controls reuse the existing draft-link, invite, revoke, collaborator-list and shared-list APIs. Invited editors enter the existing text/canvas save and recovery flows; publication and sharing management stay author-only. Server policy, SQL migrations, production and Firebase Spark remain unchanged.

Comments retain SPEC and FEAT-011's public-only behavior: draft collaborator grants do not enable draft comments. Signed-in public comments are independent of grant roles. This slice does not introduce private commenting or real-time collaboration.

## Current progress

- Five new acceptance cases failed on assertions against the initial mobile helper/controller stubs, with actual loopback Postgres, HTTP handler and local JWKS fixtures working. The earlier connection-refused attempt was infrastructure failure, not valid red.
- Solo Harness recorded and froze `FEAT-035-b1`; existing runner/support bytes and previous acceptance tests were preserved.
- Native clipboard support adds only Expo SDK 52's `expo-clipboard ~7.0.1`. Unrelated peer-resolution and metadata churn from pnpm was removed; the lockfile contains only the new module/importer/snapshot entries and passes a frozen lockfile-only check.
- The implementation includes shared command types, fresh save-before-link preparation, acknowledgement-only copy, serialized grant management, author-only SharingSheet and current invited-editor text/canvas access. Existing save/recovery handling and server authorization remain in use.
- The targeted worker run passes the five frozen real HTTP/Postgres cases plus three sequential unit slices. Final candidate verification remains a separate parent gate.
- Dependency audit completed across 1,443 locked versions with zero findings. Lockfile SHA-256: `47ac1c9b06b31fba2ee835a96912dc3a29811ea04cb658f7448278a3789405c2`.
- Workspace typechecks, lint and architecture checks pass. Lint reports the existing 17 mobile/38 web warnings and no new sharing warnings. Type review corrected the React Native URL constructor's string-base typing; unknown invite targets now name the username/document lookup in the retry message.

## Android artifact prepared for deferred review

- Package `com.manifest.app.sharingreview`, label **Manifest Sharing Review**. Debug-signed APK: `%TEMP%/manifest-feat035-review/manifest-feat035-review.apk`.
- APK SHA-256: `79df4c62d21c4145eee17a38876310db1f54d4d784aeb0f2aca1ef192fb35cf0`.
- Packaged bundle SHA-256 exactly matches the current export: `2297280e613bff5a31235e8fccd2319fbb36c7b860911b7beb757bd26ade1b3b`.
- The native build compiled Expo Clipboard 7.0.1. Its generated Expo registry and the APK's DEX contain `expo.modules.clipboard.ClipboardModule`. This proves build inclusion, not clipboard runtime behavior. No APK installation or device data change was performed.
- Only FEAT-034's isolated review Auth/profile/editor endpoints and HTTPS reader origin are embedded. Their last recorded backend expiry is December 20, 2026 at approximately 14:52 Dubai; recheck/renew that review environment before a later installation. No production configuration was used or changed.
- External native cache application ID, label, dependency manifest and lockfile were restored byte-for-byte after packaging. A temporary `C:/m18/apps/mobile/node_modules/expo-clipboard` junction to this repo's installed clipboard module remains: automatic approval review blocked its removal with only “blocked by policy.” The junction was left intact.
- Native-cache 16 KB compatibility and reproducible signed release review remain FEAT-044, as previously recorded under FEAT-034. This compiled debug APK does not close either requirement.

## Full regression and final gate

Full local regression passed **434 tests across 86 files**. The first run passed 433/434: the existing frozen FEAT-030 lint subprocess hit its 45-second startup timeout; an initial isolated retry also timed out. A fresh `pnpm install --frozen-lockfile --offline` preserved the lockfile (only 16 clipboard lines added). With Node 22's compilation cache enabled, the exact standalone lint command passed with zero errors in 10.94 seconds, the unchanged isolated quality suite passed all four cases, and a fresh full run passed all 434 cases in 181.88 seconds. No frozen test, rule or timeout was changed.

The successful full-run environment used `NODE_COMPILE_CACHE` set to `%TEMP%/manifest-node22-compile-cache` and `pnpm exec vitest run --maxWorkers=1`. The cache stores compiled JavaScript, not lint results or test outcomes. Warm the exact lint command first if the Windows child-process launch is slow after installation.

HANDOFF records web/Functions build results and the final candidate's automated Solo Harness gate/source revision. Passing the automated gate does not answer the open physical review lines or mark the feature accepted.

## Deferred physical review

The Pixel was not connected. The owner explicitly chose **“Continue local work; review device later”** on December 14, 2026. REQ-145.b, REQ-146.b and REQ-147.b remain open. Automated clipboard adapters, API permissions and a compiled APK do not establish system-clipboard behavior or a completed native review. No review answers or acceptance will be manufactured for those lines.

When a device is available, install the separately named Manifest Sharing Review artifact with only isolated review endpoints. Use disposable author/collaborator identities and writing; preserve the owner's existing Manifest Review app, accounts and documents. Confirm clipboard copy, signed-out valid/wrong/stale links, invite/role change/confirmed revoke, failure retention, Shared with me role routing, invited-editor text/canvas save/reopen, hidden management controls, and retained forbidden drafts after downgrade/revocation. Record exact artifact hashes and clean up only the disposable test identities/documents.
