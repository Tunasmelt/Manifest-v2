# FEAT-030 — Quality gates and harness reconciliation

## Intent
Repair the two mobile lint errors, finish a bounded lockfile vulnerability scan, and make local verification and remaining CI/harness limitations reproducible without production credentials.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-134 | Restore mobile lint without weakening rules or changing Reader offsets | COMP-09 |
| REQ-135 | Audit every locked npm package/version with bounded resources and explicit failures | COMP-10 |
| REQ-136 | Reconcile design-system evidence and document reproducible quality gates | COMP-10 |

## Acceptance
- REQ-134.a: the Reader and canvas block sheet lint with zero errors under their existing configuration; text block separation and highlight offsets retain their existing meaning
- REQ-135.a: a pnpm v9 package inventory is scanned by exact npm name/version, including scoped packages and multiple versions; paginated OSV results are combined per package and reported without changing manifests or lockfile
- REQ-136.a: workspace lint, tests, typechecks, architecture, lockfile and builds are run locally; every lint warning is resolved or assigned a bounded follow-up, findings have a disposition, and existing feature gate freshness plus FEAT-026 evidence are recorded honestly [review]
- REQ-136.b: a clean-checkout command sequence and a concrete GitHub Actions workflow draft use dedicated local Postgres and synthetic sessions; guarded workflow installation and a real hosted run stay explicitly open until performed by the repository owner [review]

## Edge cases
- EC-1: timeout, HTTP failure or malformed/incomplete vulnerability responses produce an incomplete result, never a clean audit
- EC-2: empty, unsupported or unrecognized lockfile package entries fail closed instead of silently reducing audit coverage

## Agreed interfaces
- Keep the Reader's existing text-block order, two-newline separators and offsets. Use a straightforward local loop instead of mutating a captured string in a map callback. Escape the canvas sheet apostrophe; do not disable lint rules.
- scripts/audit-dependencies.mjs exports async auditLockfile(lockText, { baseURL, timeoutMs } = {}). It returns { status: 'complete' | 'incomplete', packages: [{ name, version, vulnerabilities: string[] }], error? }. Default baseURL is https://api.osv.dev/v1/ and total timeout is 180000 ms. Tests use a real loopback HTTP protocol fixture; no production account or network is required.
- Support only the current pnpm lockfileVersion '9.0', extracting the packages section (not snapshots/importers), rejecting any unrecognized package key. Deduplicate exact npm package/version pairs, query at most 100 per request sequentially, follow pagination, and fail if response cardinality or vulnerability IDs are malformed. Limit response sizes and total requests as well as elapsed time; report incomplete if limits are exceeded.
- CLI: node --max-old-space-size=256 scripts/audit-dependencies.mjs [--output path]. Read pnpm-lock.yaml without rewriting it. Emit JSON containing the report and lockfile SHA-256. Exit 0 for complete/no findings, 1 for complete/findings, 2 for incomplete. OSV is a dated advisory source, not proof that an application is secure.
- Audit all locked npm entries including development and optional/platform packages; do not claim a production-only reachability analysis. Preserve dependencies in this slice and assign identified upgrades to a concrete follow-up.
- Use existing harness CLI transitions only. Existing accepted states cannot be re-verified by this CLI without a red reopen; document the limitation rather than inventing failing tests or changing state. FEAT-026's already-green frozen tests are regression evidence, not a newly recorded red baseline. Refresh states that support verify on the stable candidate.
- No worker may edit .github, harness/config/hooks, frozen tests or tests/support. Prepare docs/ci/quality.yml for owner installation; a draft and local run do not establish hosted CI success.
- Pin the current runner/support CRLF bytes in .gitattributes (acceptance remains LF) so fresh checkouts preserve FEAT-027+ hashes. Older mixed-ending baselines are incompatible: preflight them, report stale, and do not rewrite guarded content or rebaseline without the required lifecycle confirmation.

## Paths
- .gitattributes
- apps/mobile/app/read/[id].tsx
- apps/mobile/components/editor/canvas/CanvasBlockSheet.tsx
- scripts/audit-dependencies.mjs
- tests/acceptance/feat-030-quality-gates.test.ts
- docs/reviews/feat-030/README.md
- docs/ci/README.md
- docs/ci/quality.yml

## Open questions
- none
