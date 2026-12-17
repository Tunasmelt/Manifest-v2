# Local quality checks and GitHub Actions draft

Use Node 22 and pnpm 9.15.0. Run from the repository root with no production credentials or application environment variables. Installation must preserve `pnpm-lock.yaml`.

```sh
corepack enable
corepack prepare pnpm@9.15.0 --activate
pnpm install --frozen-lockfile
```

Start a disposable Postgres 16 instance bound only to loopback. These are synthetic test credentials, used by the existing test setup. The bootstrap creates databases required by older suites; tests apply migrations and rebuild schemas. Never point them at application data.

```sh
docker run --name manifest-quality-postgres --detach \
  --publish 127.0.0.1:55417:5432 \
  --env POSTGRES_USER=manifest_test \
  --env POSTGRES_PASSWORD=manifest_test \
  --env POSTGRES_DB=postgres postgres:16
docker exec manifest-quality-postgres pg_isready -U manifest_test -d postgres
```

Wait for readiness before continuing. On the existing Windows review machine, `C:/Users/user/.manifest-postgres/start.ps1` starts the dedicated loopback instance instead; do not start two servers on the same port.

```sh
pnpm lint
pnpm typecheck
pnpm check:architecture
pnpm check:lockfile
pnpm install --frozen-lockfile
node scripts/setup-test-databases.mjs
pnpm test
pnpm build
EXPO_NO_DOTENV=1 pnpm --filter mobile exec expo export --platform android --output-dir "$PWD/dist/mobile"
node --max-old-space-size=256 scripts/audit-dependencies.mjs --output audit.json
```

Tests use ephemeral signing keys and loopback JWKS endpoints. The full suite already includes a web production build; the explicit build command also checks the Functions bundle. Android/iOS signed native builds and device/hosted identity reviews are separate release gates.

The audit reads every exact npm package/version in the pnpm v9 lockfile and queries [OSV's version-specific batch API](https://google.github.io/osv.dev/post-v1-querybatch/), including pagination. It does not rewrite dependencies or infer application reachability. It has a three-minute total deadline, sequential batches of 100, and response/request limits. Exit 0 means complete with no known findings, 1 means complete with findings, and 2 means incomplete; network/format failures never count as clean. Save the dated JSON, lockfile hash and finding disposition. Do not suppress exit 1 or 2 to make CI green.

## Installed workflow

The owner authorized installation on 2026-12-13. The active workflow is [.github/workflows/quality.yml](../../.github/workflows/quality.yml); [quality.yml](quality.yml) retains the reference copy. Every push runs it on that branch, with pull-request and manual triggers also declared. It has read-only repository permission and no deployment step or production secrets. See the [hosted CI follow-up](../reviews/feat-030/ci-follow-up.md) for actual run results and security remediation. Do not infer success from this document or a local test run.

Existing accepted harness states cannot be directly re-verified by this harness version. Preserve their historical baseline and report stale status; a stale content hash alone does not justify fabricating a new red case. The review records supported refreshes and the states still requiring owner-approved harness lifecycle work.
