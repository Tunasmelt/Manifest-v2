# FEAT-031 web polls and focus mode — 2026-12-13

Run-checked in a real browser against the production Next.js build `BKOlAEiHXNclkl_b4Mhkh`, actual local Neon handlers and dedicated Postgres. Final Solo Harness source revision and acceptance are recorded in HANDOFF.

## Environment and boundaries

Review uses the production Next.js build on `http://localhost:3031`, actual Neon profile/editor handlers on `http://127.0.0.1:8831`, and dedicated local Postgres `manifest_feat031_review` on port 55417. The Auth protocol fixture uses synthetic accounts and locally signed sessions through the existing Neon SDK/proxy. This is application-flow evidence, not hosted identity verification. Production resources, billing and deployment are unchanged.

Acceptance tests use separate `manifest_feat031_test`, real React 19/TipTap DOM with happy-dom, signed sessions and actual handlers/SQL. Only server transport boundaries are adapted. Four assertion-red cases were recorded and frozen as `FEAT-031-b1`; existing acceptance tests and guarded runner/support files are unchanged.

## Observed browser and HTTP results

| Flow | Status |
| --- | --- |
| Owner poll controls and active-page default | Created a two-page Journal document; Add poll defaulted to page two. The wrapped toolbar and form remained visible at the approximately 1100px viewport. |
| Poll failure retains inputs; retry persists | A targeted local 503 retained the question, both options and page two. Restoring the handler and retrying acknowledged one poll. |
| Public reader renders the reopened poll | Published only the synthetic loopback document. `/read/50b4814f-185e-47ec-b40b-dbbaa5df5502` displayed the question and both options after its page, including after reload. |
| Focus entry/Escape/button exit retain typed content, active page and preset | Typed before and during focus; page two and Journal remained selected, the timer/word count/save indicator worked, and both exits retained the text. |
| Keyboard focus returns to the Focus trigger | After Escape, the focused element was the Focus mode button; pressing Enter re-entered focus. End session also restored that trigger. |
| Failed save remains visible and is retried safely | A targeted save failure showed Save failed inside and outside focus, with the full draft retained. The unsaved navigation guard retained the page on an early reload attempt. After service recovery and a further edit, autosave acknowledged all text; a saved reload reopened the exact second-page content. |
| Actual Next poll route rejects stale page-ID/index and malformed IDs | Authenticated requests to `/api/polls` returned 409 for a stale pair, 400 for numeric and malformed IDs, and 401 signed out. No extra poll was inserted. |

The [synthetic Postgres snapshot](postgres.json) confirms two pages, Journal, 22 body words, one poll on the second page and two options. Before save recovery the database still held 14 words while the failed draft showed 20; after retry the complete 22-word document persisted. The additional words used to trigger retry are retained in the snapshot, not hidden from the result.

## Fixes found during browser review

- Literal typing initially failed after the first character: the DOM view used ProseMirror model 1.25.13 while the editor graph retained 1.25.4. The browser reported a Fragment conversion RangeError. A direct old-version Fragment control reproduced it; the dependency graph is now pinned to one compatible model, and a public Fragment interoperability unit case guards it. Real typing, save and reload then passed.
- The existing light canvas inherited light text. The paper surface now supplies dark ink, making both normal and focus editing readable while retaining block-specific styling.
- Focus uses the existing mounted canvas/autosave, shared word counts and actual save status. The previous imaginary sound/notification/streak claims are removed. Poll ID/index comparison runs inside the existing locked transaction; no migration or new endpoint.

## Checks

- Four assertion failures were recorded before implementation and frozen as `FEAT-031-b1`. All four plus the malformed-page-ID unit became green; the later model compatibility regression also passes.
- Final full regression: **412 tests across 78 files**, zero failures/errors, including the web production build and both app typechecks.
- Scoped web lint has zero errors; existing Canvas/Back-navigation warnings remain bounded quality follow-ups. Architecture checks, Functions typecheck/build and the lockfile gate are part of closeout verification.
- [Exact-version audit summary](audit-summary.json): complete coverage of **1,442 locked package versions, zero affected packages**. happy-dom is a test-only dependency; the model pin repairs the actual editor/view boundary. No application provider or production setting changed.
- Existing acceptance tests, runner config and support files were not edited. Older harness/device/hosted-identity obligations remain separate from this slice.

## Screenshots

![Editing in focus mode](focus-editing.png)

![Failed poll request retains the form and page two](poll-retry.png)

![Failed save remains visible in focus](failed-save-focus.png)

![Recovered content after saved reload](recovered-editor.png)

![Persisted poll in the public reader](reader-poll.png)
