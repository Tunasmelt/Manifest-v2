# FEAT-027 Android review — 2026-12-09–10

Run-checked on the Android emulator with a native development APK, dedicated loopback Postgres database `manifest_feat027_device`, and the application's actual profile/editor/Reader API handlers. The local OAuth page explicitly identifies itself as a protocol contract; it does not verify Google identities. Hosted Google consent and iOS remain separate checks.

| Area | Observed result |
| --- | --- |
| Auth | Login and signup expose Google sign-in. Closing the system browser returns to the form without an error. The local challenge/verifier flow opens onboarding for a new account and Home for an existing one. |
| Session and profile | Username and Fiction onboarding saved through the profile API. Cold restart restored the SecureStore session, profile, username and Home. Sign-out removed the session. |
| Editing | Created a portrait/Journal document, renamed it `Native review`, edited two pages and restarted. Library reopened both exact texts with 16 total words. |
| Library | All/Private show the owned document; Draft hides it. The shared list renders its empty state. |
| Explore | Title search found `River notebook`; the 6–15 minute filter excluded it, and resetting filters restored it. |
| Reader | Opened both pages, changed paper tone and text size, saved a bookmark, and reopened at page two with the bookmark intact. |
| Highlights | First long press selects `second`; yellow highlight saved at UTF-16 offsets 2–8 on `river-two`. Reopening restored it. Removal worked, then the highlight was recreated. Hardware Backspace left the controlled native text unchanged; the keyboard stayed hidden. |
| Comments | Existing comment loaded. New comments persisted after closing/reopening, then deleted successfully. The final close/delete targets measure 116×116 px at the emulator's 2.625 scale (44 dp). |
| Polls | Casting, switching and withdrawing a vote updated both options. Final vote count is zero. |

## Fixes from the review

- Lazy Metro hashing resolved the Windows startup stall across the shared pnpm store; `expo-asset` is an explicit dependency.
- Android Reader selection now uses a fixed controlled value with the keyboard suppressed, focuses on touch-down, and retains the selected range while the colour toolbar takes focus.
- Status-bar backgrounds follow the app and Reader paper surfaces. Comment actions and highlight removal controls have 44 dp targets.
- Opaque highlight fills and explicit ink colours come from shared tokens. All four pairs participate in the existing independent WCAG contrast tests.
- APK inspection caught an old debug-variant bundle in the temporary native build directory. Before installation, the packaged `assets/index.android.bundle` SHA-256 was checked against the current repository export.

Local review bundle SHA-256: `D02738099426D125F778D01D0FE14D0648F58FD4C09D4263C97778963E8F3608`.

When changing `EXPO_PUBLIC_*` settings for a native review, unset `CI` before `expo export:embed --reset-cache`: the installed Expo 52 CLI explicitly disables the requested reset in CI mode. Inspect the embedded Auth URL as well as the bundle digest before installing a different environment. This caught a cached local configuration while preparing the managed-Neon Google check.

## Evidence

[Postgres snapshot](postgres.json) records the synthetic profile, both page texts, bookmark, page-two progress, highlight offsets, remaining original comment and withdrawn vote.

[Login](login.png), [signup](signup.png), [local OAuth contract](local-oauth.png), [Home](home.png), [editor](editor.png), [Library](library.png), [Explore](explore.png), [comments](comments.png), [poll](reader-poll.png), [Night Reader and restored highlight](reader-page-two.png).

Final-source regression: 379 tests across 68 files passed under Node 22. Workspace typechecks and architecture checks passed. The contrast/auth acceptance rerun passed eight cases. See [HANDOFF](../../HANDOFF.md) for the refreshed Solo Harness gate and any subsequent hosted Google result.

## Remaining checks

- Complete a real Google account sign-in against managed Neon Auth. Local contract results do not establish Google identity verification or consent.
- iOS and a physical Pixel were not attached for this review.
- This review does not establish production deployment, scheduler delivery, or a live Object Storage upload.
