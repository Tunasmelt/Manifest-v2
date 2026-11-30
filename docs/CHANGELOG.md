# Changelog

Append-only, newest last, with IDs.

## 2026-11-30 — kickoff: spec + harness
- Installed Solo Harness v3 (`.claude/`, `docs/`, `CLAUDE.md`); config adapted for pnpm, Windows and the Firebase emulators.
- Spec for merging this repo with the "Manifest v1" rewrite onto Firebase: SPEC (35 terms), ARCHITECTURE (COMP-01..10), ADR-001..006, PHASES, FEAT-001..014.
- Test foundation: root Vitest, `tests/support/global-setup.ts` starts auth, Firestore and Storage emulators (project `demo-manifest`); `firebase.json`; deny-all placeholder rules until FEAT-003.
- No app code changed; Supabase code still in place until FEAT-014.
