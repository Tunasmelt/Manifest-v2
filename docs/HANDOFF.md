# Handoff

The Stop hook rewrites the auto block below. Read it at session start; never @-import it.

## FEAT-004 review

- Solo Harness verified source commit `2a70c82` on `feat/feat-004` against frozen baseline `FEAT-004-b1`. The full local suite passed 56 tests. Web and mobile typechecks and the Functions build passed.
- Browser review exercised email signup and login, profile provisioning through the actual Auth trigger, username and interests onboarding, the HTTP-only cookie, protected redirects, password reset, and the Google popup against the Firebase emulators.
- The Android JavaScript bundle exported successfully for debug. Device sign-in and restart persistence remain open under REQ-018.a. Native Google sign-in needs configured OAuth clients and a development build.
- The Windows Android debug build reached native CMake, where Ninja failed to regenerate its build manifest. The build also reported an object path past CMake's Windows limit. The Android JavaScript bundle and native Java and Kotlin compilation had passed.
- Automatic execution review blocked launching the local Metro server and preparing the alternate embedded Android test build. The device review still needs a development build and configured Google OAuth clients.

## FEAT-005 review

- Solo Harness verified source commit `dae8831` on `feat/feat-005` against `FEAT-005-b1`. All eight frozen cases and 20 unit tests passed. The full 66-test run also passed before the mobile navigation guard was added.
- Browser review against the Firebase emulators covered document creation, autosave and reload, offline edits saving on reconnect, and a failed save showing an error and retaining the edit until the next successful save.
- The Functions emulator accepted an authenticated document creation and rejected a signed-out request. Both app typechecks, the Functions build, and the Android JavaScript debug export passed. The Functions emulator used host Node 26; the build targets Node 22.
- REQ-023.b still needs an on-device run of editing, Back with pending changes, and canvas preview. FEAT-005 remains verified. Its branch is based on `feat/feat-004`.
- Follow-up emulator review ran the mobile Firebase initialization and shared data layer against local Auth, Firestore, and Functions under `demo-manifest`. Signup fired `onAuthUserCreated` and created the profile and username reservation without seeding. The callable created a private document, saved text and counts, updated metadata, appended and reordered pages, and persisted page and document deletion. Signed-out, other-user, direct counter, stale, and invalid writes were rejected.
- The follow-up ran the mobile data layer in Node with the platform adapter stubbed. The Android screen and canvas preview review stays open. No live Firebase resources or billing settings changed.
