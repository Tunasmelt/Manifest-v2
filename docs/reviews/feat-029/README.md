# FEAT-029 local web review — 2026-12-12

Run-checked in a browser against the production Next.js artifact (`fQjq8wqwZHrPA8C28x9qY`), dedicated local Postgres and actual Neon profile/editor handlers. The local Auth protocol fixture issues synthetic sessions through the existing Neon SDK and proxy; this establishes application flow, not hosted identity verification, Google consent or email delivery. No production resource, deployment, billing or configuration changed.

## Observed flows

| Scenario | Result |
| --- | --- |
| Signed-out Studio destination | `/studio?tab=drafts&order=recent` survived login/signup crosslinks and both onboarding steps. |
| New synthetic account | Browser signup reached username, claimed `route_writer29`, selected fiction and returned to the exact Studio destination. Reload retained the completed profile. |
| Document persistence | Created a Portrait document, renamed it, added nine words, returned to Studio, reopened and reloaded. The editor showed Saved and the persisted content. |
| Profile API unavailable | Protected editor showed a generic recoverable failure. Username onboarding showed Try again with its destination intact. Restoring the local service and retrying returned to Studio. Automated checks assert 503, no-store and Retry-After. |
| Returning account | Signed out, requested `/editor/850fb470-455b-45b2-9235-34ae78db7c14?mode=canvas&source=signin`, switched signup/login and signed in. The exact editor URL and saved content returned without onboarding. |
| Unsafe return destination | Signed-in `/login?next=%2Fonboarding%2Fusername` fell back to `/explore` without a loop. Automated tests also cover malformed, external and canonicalized auth/API destinations. |

[Postgres snapshot](postgres.json) independently confirms the claimed username, fiction interest, one document/page and nine saved words. All account and document data is synthetic. Browser origin was `http://localhost:3019`, API/Auth fixture `http://127.0.0.1:8799`, and Postgres `127.0.0.1:55417`, database `manifest_feat029_review`. No app environment file was changed.

## Checks

- Four new acceptance cases failed on assertions before implementation and were frozen as `FEAT-029-b1`; four acceptance and three focused unit cases then passed.
- Full regression: 394 tests across 72 files passed under Node 22, including the web production build and both app typechecks.
- Scoped ESLint on all five changed web files, architecture boundaries/no-mocks checks and lockfile checks passed.
- Final Solo Harness source commit, unit count and acceptance are recorded in [HANDOFF](../../HANDOFF.md). Existing workspace lint errors and dependency-audit completion remain FEAT-030 work; this review does not claim workspace lint is clean.

## Screenshots

| Username | Interests | Studio |
| --- | --- | --- |
| ![Username onboarding](username.png) | ![Interests selection](interests.png) | ![Restored Studio](studio.png) |

![Saved document after reopening](editor.png)

![Editor restored after existing-account sign-in](restored-editor.png)

![Protected route during profile failure](profile-unavailable.png)

![Onboarding retry retains its destination](onboarding-retry.png)
