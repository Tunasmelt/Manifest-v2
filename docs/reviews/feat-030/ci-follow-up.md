# Hosted CI installation and repairs — 2026-12-13

The owner explicitly authorized installing the guarded workflow, pushing it and fixing failures. [.github/workflows/quality.yml](../../../.github/workflows/quality.yml) is installed on `feat/feat-030-quality-gates`. Its GitHub token has contents-read permission; it has no deployment step or production credentials. Production is unchanged.

## Observed hosted runs

| Run | Result and repair |
| --- | --- |
| [49035925173](https://github.com/Tunasmelt/Manifest-v2/actions/runs/49035925173) | Install, lint, typechecks and architecture passed. Tests exposed missing databases on clean Postgres. Added a fixed-loopback bootstrap for the ten databases expected by older suites; migrations/data remain test-owned. |
| [49036203744](https://github.com/Tunasmelt/Manifest-v2/actions/runs/49036203744) | Bootstrap, full tests, web/Functions builds and Android export passed. The unmodified audit correctly failed on the historical 151 advisory IDs. |
| [49037649081](https://github.com/Tunasmelt/Manifest-v2/actions/runs/49037649081) | **Success**, source `c75a0d7`: frozen installation, lint, typechecks, architecture, lockfile gate, bootstrap, **406 tests across 75 files**, builds, Android export, strict audit and artifact upload all passed. |

The two failed runs are retained as evidence of what was fixed. The successful run uses actual GitHub-hosted Linux and disposable Postgres, not an inferred local result. Later documentation-only closeout does not change the tested source or lockfile.

## Dependency repair

Reviewed OSV affected ranges and registry version metadata before updating. Most fixes stay within their existing major; the remaining upgrades are limited to the vulnerable library/tool boundaries. Expo SDK, React Native, React, Next, Neon Auth and the production deployment are unchanged.

- Pinned scoped overrides for the affected locked versions instead of applying an unreviewed blanket latest upgrade. Updated Turbo and the three direct Zod declarations. Zod 4 requires an explicit string key schema for the existing collaborators record; role/value behavior is retained.
- The upgraded inventory scan completed with zero known findings. The final dated report and lockfile SHA-256 are retained beside this review. The audit remains strict: findings exit 1, incomplete coverage exit 2; no ignore list, severity threshold, `continue-on-error` or suppressed audit result was added.
- Patch files and the lockfile use LF across platforms so their recorded hashes remain reproducible. Existing frozen test/runner formats are unchanged.

| Small pnpm patch | Compatibility retained | Regression evidence |
| --- | --- | --- |
| Metro 0.81.5 | Uses image-size 2's named buffer API and async file API; zipped buffers retain the buffer branch. | Non-square PNG buffer dimensions and actual file-backed asset metadata. |
| query-string 7.1.3 | Uses the patched ESM URI decoder's default export. | Expo linking decodes escaped spaces and slashes. |
| rimraf 2.6.3 | Bridges the modern glob promise to the existing callback; retains synchronous globbing and Windows path handling. | Real callback and synchronous cleanup in a confined temporary directory; unmatched file retained. |
| rimraf 3.0.2 | Same compatibility bridge for its callers. | Same behavior through the actual installed dependency chain. |

The five compatibility cases were introduced against the incompatible upgrades and driven green. The additional file-backed Metro case reproduced a real Android export failure before the patch was completed. These patches should be removed when upstream parents accept the secure dependency APIs; do not silently drop them while the current Expo/RN versions remain.

The downloaded hosted [audit artifact](audit-ci.json) confirms **complete coverage of 1,437 locked versions, zero affected versions and zero advisory IDs**. Its lockfile SHA-256, `26eb586a1bf88dbbd903a66aba2aa04dfe19f0386f919204e6f91b9fb5bf1405`, matches the local result. The original FEAT-030-S1/S2 affected versions have been replaced; the dated OSV gate is now green. This is an advisory scan, not a guarantee against unknown vulnerabilities.

## Local checks

Workspace typechecks, lint and architecture passed after dependency updates. The complete regression passed 405 tests across 75 files before the additional Metro file-backed case; all five compatibility cases then passed. The final hosted run repeats the entire suite, frozen installation, builds, export and exact-version audit on Linux.

The older mixed-ending Solo Harness baselines and FEAT-026/device evidence discussed in the [original review](README.md) are separate obligations. Installing CI does not manufacture fresh harness evidence or close hosted identity/device checks.
