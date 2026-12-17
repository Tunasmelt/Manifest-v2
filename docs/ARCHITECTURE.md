# Architecture

Stack and terminology are defined in SPEC.md. ADR-008 records the Neon backend decision.

Import direction is one-way from apps to data access, types and pure logic. Web and mobile never import each other. Database credentials stay in the Neon Functions runtime. Apps call the authenticated HTTP API. Client components can call Next.js server actions through their declared server boundary.

| ID | Component | Allowed imports |
| --- | --- | --- |
| COMP-01 | Pure logic in packages/core, including word count, read time, typography, content states, images, search and streaks | zod only |
| COMP-02 | Zod schemas and shared record types in packages/types | zod, COMP-01 |
| COMP-03 | Postgres helpers, API command types, DbError and Zustand stores in packages/db | pg in src/sql, zustand, COMP-01, COMP-02 |
| COMP-04 | Authenticated HTTP API, scheduled publication and migrations in functions/neon | pg, jose, COMP-03 sql, COMP-01, COMP-02 |
| COMP-05 | API authorisation and Object Storage bucket policies | COMP-01, COMP-02, COMP-03 sql |
| COMP-06 | Next.js web routes, server actions and components in apps/web | COMP-01, COMP-02, COMP-03, COMP-07, COMP-08, COMP-11, @neon/auth, jose |
| COMP-07 | Shared native UI primitives in packages/ui | react, react-native, COMP-08 |
| COMP-08 | Design tokens, Tailwind preset and TypeScript configuration in packages/config | none |
| COMP-09 | Expo mobile app, including auth, tabs, editor and reader | COMP-01, COMP-02, COMP-03, COMP-07, COMP-08 |
| COMP-10 | Vitest configuration, tests/support and root check scripts | vitest, pg, jose, all components |
| COMP-11 | Shared TipTap extensions and flow content rendering in packages/editor, used by the web editor and reader and by FEAT-047's mobile WebView bundle | @tiptap/core, @tiptap/pm, @tiptap/starter-kit, @tiptap/extension-text-align, @tiptap/extension-underline, COMP-01, COMP-02 |

## Data model

Postgres holds profiles and usernames in the manifest schema. The manifest_editor schema holds documents, ordered pages and blocks, writing sessions, collaborators, reading progress, bookmarks, highlights, comments, polls, votes, follows, collections and anthologies.

Migrations under functions/neon and functions/neon/migrations define constraints and indexes. Revision checks and document row locks serialize competing writes. Cascading foreign keys preserve dependent-row consistency.

Neon Object Storage holds document images, avatars and anthology covers. API access checks apply before issuing upload URLs or serving protected assets. Neon Auth sessions are verified against the configured issuer and JWKS endpoint.

## Errors

Data-access functions throw DbError with kind not-found, forbidden, conflict, network, invalid or unknown. SQLSTATE and transport errors map to these kinds. Only network failures are retried. Failed application reads surface an error rather than silently returning fallback data.

Run pnpm check:architecture from the repository root to check import boundaries, prohibited Firebase imports and fallback data.

## Local verification

Integration suites use dedicated loopback Postgres databases on port 55417. Tests requiring sessions generate an ephemeral EdDSA key and serve its public key from a loopback JWKS endpoint. No external auth account is required. Files run sequentially where they rebuild shared schemas.
