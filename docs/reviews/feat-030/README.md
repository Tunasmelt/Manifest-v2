# FEAT-030 quality review — 2026-12-13

This is the initial slice's historical evidence. The owner subsequently authorized CI installation and dependency remediation; see the [hosted CI follow-up](ci-follow-up.md) and [upgraded lockfile scan](audit-ci.json) for current results. The original advisory inventory below is preserved for comparison.

All execution uses Node 22, dedicated loopback Postgres on port 55417 and synthetic sessions. No production resources, credentials, dependencies or lockfile are changed. GitHub push is a source update, not a deployment.

## Lint and warning disposition

The initial workspace run reproduced two mobile errors: captured string mutation in the Reader's range mapping and the unescaped canvas sheet apostrophe. Four new acceptance cases were written before implementation; each failed on an assertion. The existing lint configuration and rules are retained.

The full warning inventory is [warnings.json](warnings.json): 39 web and 22 mobile warnings, each with its file, line, rule and first message line. These remain visible; a zero-error lint run is not a zero-warning claim. The bounded follow-ups below cover every recorded rule, including unused-disable messages whose rule is null.

| Warning group | Follow-up and completion check |
| --- | --- |
| set-state-in-effect | FEAT-030-W1: review each inventory location, derive state during render or subscribe to the external source where appropriate; preserve loading/error/reload behavior. Re-run lint and affected screen recovery tests. |
| exhaustive-deps | FEAT-030-W2: review actual dependencies and stale closures in Explore and web Canvas; add dependencies or restructure callbacks, then test selection/filter/drag changes. Do not silence the rule. |
| refs, purity, preserve-manual-memoization, immutability | FEAT-030-W3: review Reader/editor render computations, clocks and ref access; move side effects to handlers and retain selection offsets, save ordering and keyboard behavior. Lint and Reader/editor device review must pass. |
| no-unused-vars, import/first, import/no-anonymous-default-export, unused disables (null rule) | FEAT-030-W4: remove dead bindings/disables and reorder imports/use named config exports in the listed files; confirm lint warning count falls and app typechecks pass. |
| no-require-imports | FEAT-030-W5: review the listed native OAuth/platform and Tailwind boundaries before changing require; preserve Metro's platform resolution and Android callback/cold-start behavior. A TypeScript-only pass is insufficient. |
| no-page-custom-font, no-img-element | FEAT-041 review: preserve fonts and image access while moving to the supported loading components; validate layout, private images, alt text and loading behavior before closing these exact inventory rows. |
| no-location-assign-relative-destination | FEAT-031 for EditorShell and FEAT-041 for SearchPalette: replace the listed assignments with the supported internal navigation API; review keyboard entry/exit, query restoration and pending saves. |

FEAT-030-W1–W5 are explicit remaining quality work before a release candidate. They are not accepted waivers or claims of repaired warnings.

## Dependency scan

The standard pnpm audit was stopped after failing to produce a report in a bounded review window. It is not evidence of clean dependencies. The replacement scans exact lockfile npm versions through [OSV querybatch](https://google.github.io/osv.dev/post-v1-querybatch/), following pagination. It uses no additional dependency and does not traverse the potentially explosive peer-dependency graph.

The [dated scan](audit.json) completed in about nine seconds with a 256 MiB Node heap ceiling: 1,452 exact package versions, 43 affected package versions, 151 unique advisory IDs. Exit code **1** correctly indicates complete coverage with findings. Lockfile SHA-256: `b98ed7964fe70774c2548acfc94fe9f353ef5f45f802ed9df54bfc75e8a47a18`.

[Advisory metadata and per-ID dispositions](advisories.json) were retrieved separately from OSV: 3 critical, 93 high, 39 moderate and 16 low IDs according to the source's severity field. These are advisory counts, not unique exploit paths. Development/optional packages are included; application reachability has not been established. None is waived, and the security gate remains red.

The three critical IDs affect `tar@6.2.1` (unbounded decompression/parse), `cross-spawn@6.0.6` and `7.0.6` (Windows batch command injection), and `shell-quote@1.8.3` (newline escaping). Toolchain execution can matter even when a package is absent from the deployed app. The source links, affected ranges and exact locked versions are retained in metadata; this slice does not infer exploitability or apply blind overrides.

| Open follow-up | Bounded work and closing evidence |
| --- | --- |
| FEAT-030-S1 — application-facing candidates | Trace affected editor/schema/network packages (`@tiptap/core`, `prosemirror-view`, `zod`, `markdown-it`, `linkify-it`, `undici`, `ws`, `compression`) from workspace importers. Upgrade compatible parent dependencies or document supported reachability evidence per ID. Validate input handling, editor/Reader persistence, web/mobile typechecks, local Postgres integration and rebuild. Re-run exact-version audit; do not equate a passing test suite with remediation. |
| FEAT-030-S2 — remaining packages/toolchain | Start with the three critical IDs above, then other high-severity findings. Identify the importer/parent path for every remaining package listed in audit.json, review patched versions and apply scoped manifest plus lockfile changes. Verify clean frozen installation, Windows spawn/build behavior, Metro/Android export and web/Functions builds. Re-scan and record each ID closed or still open. No release candidate is security-cleared while these findings remain undisposed as open. |

Every finding is explicitly **open for remediation/reachability review**, assigned through its affected package to S1 or S2 above. The complete machine-readable package/ID mapping is retained; no finding is silently dropped because it appears to be development-only. Dependency upgrades are a separate reviewed change; this slice preserves manifests and lockfile.

## Local results

- Full regression: **401 tests across 74 files**, zero failures/errors; FEAT-026's three existing token/contrast cases passed.
- Workspace lint: zero errors, with the same 39 web and 22 mobile warnings recorded above. No lint configuration/rule changes.
- Workspace typechecks, architecture/no-fallback checks and staged lockfile gate passed.
- Android JavaScript export succeeded without loading application dotenv files. This is build evidence, not a new device, iOS or signed-release review.
- Reader source comparison covered six empty, multi-block and UTF-16 examples. Text remained the exact two-newline join; every start/end offset matched the prior implementation and independent string-length expectations. The loop changes no highlight filtering or rendering behavior.
- Web and Functions production builds passed. Web build ID: `UTdyP8ak8Lx5AITbfmyOA`. Android exported Hermes bundle SHA-256: `CA2E42A23A2AAF067903DBF316DB52C73751DDC527F2E4B62747B1C619C6D224`.
- Frozen installation and harness source revision are recorded in HANDOFF after execution. Gate refresh results are closeout evidence, distinct from the immutable acceptance tests.

## Harness and design reconciliation

Compatible existing verified states are refreshed on the final committed candidate through `harness verify`; final results are recorded in HANDOFF. This harness only accepts `frozen|verified` for verify. Accepted FEAT-025, FEAT-028 and FEAT-029 cannot be refreshed directly, so their historical evidence is retained and stale status reported. Reopening red solely to refresh a hash would not supply a new behavior failure. No state, hook, config or frozen test is edited directly.

The first historical refresh correctly rejected FEAT-001: its three shared runner/support snapshots contain mixed LF/CRLF bytes, whereas the current files use CRLF throughout. Their normalized text is identical. This is frozen-byte incompatibility, not a failing behavior assertion. FEAT-001–025 retain the historical mixed-ending runner baseline; FEAT-027 onward use current bytes. The root .gitattributes now pins runner/support files to CRLF on all platforms, matching current freezes, while acceptance files remain LF. A fresh checkout probe checks exact hashes. This prevents further checkout drift; it does not retroactively repair old baselines.

The diagnostic invalid state is recovered using the supported restore commands: restore FEAT-001's historical snapshot, let FEAT-030 detect the displaced shared bytes, then restore FEAT-030's current snapshot. The final worktree must exactly match the current candidate again. No test content is weakened and no old gate is claimed fresh. Subsequent refreshes preflight every frozen hash and skip incompatible baselines instead of invalidating more features. Closing their historical mismatch needs an owner-approved lifecycle/harness reconciliation; it remains open.

FEAT-026 has three existing frozen token/contrast tests, inherited from the merged design branch, but no local recorded baseline. Their regression results are evidence of behavior, not a fabricated red/freeze cycle. Prior Android screen evidence is linked in [FEAT-027](../feat-027/README.md) and [FEAT-028](../feat-028/README.md). It does not establish all eleven primitive touch targets or iOS: REQ-122.a and REQ-123.a remain subject to the explicit FEAT-041 device/accessibility review. The historical emulator note in FEAT-026's running instructions predates the Neon migration; the current global setup checks local Postgres.

## CI boundary

[Clean-checkout commands](../../ci/README.md) and [workflow draft](../../ci/quality.yml) use Node 22, pnpm 9.15.0, disposable Postgres and no hosted credentials. Guarded `.github/**` installation is an owner action. No hosted GitHub Actions success is claimed; installation and a real run remain open. The audit step deliberately fails for findings or incomplete coverage.
