# Manifest — spec

## Intent
Manifest is a platform for writing and sharing notes, stories, novels and designed pages, on web and mobile: Canva meets iA Writer meets Wattpad, with a best-in-class reading experience. A writer designs pages (portrait, landscape, square), moves each document through private → draft → public, and readers read it in an immersive reader. This codebase merges the two earlier Manifest codebases (the broad Supabase app in this repo and the stricter "Manifest v1" rewrite) into one app, keeping every feature of both. Its backend runs on Neon (ADR-008).

## Tech stack
- Monorepo: Turborepo + pnpm workspaces.
- Web: Next.js 16 (App Router, ADR-009), React 19, Tailwind CSS v4, TipTap editor.
- Mobile: Expo SDK 52, Expo Router v4, React Native 0.77, NativeWind v4, React Native Skia for the canvas.
- Backend: Neon Postgres, Neon Auth (email/password and Google), Object Storage and Neon Functions. Web and mobile use the authenticated HTTP API.
- Shared: `packages/core` (pure logic), `packages/types` (Zod schemas), `packages/db` (Postgres data access, API clients and Zustand stores), `packages/ui`, `packages/config`.
- State: TanStack Query for server state, Zustand for local state.
- Tests: Vitest against dedicated loopback Postgres databases. Local EdDSA sessions and a JWKS server exercise API authentication without a hosted auth service.
- Web runs Next 16 (ADR-009). The Expo 54 upgrade is out of this spec and needs an ADR.

## Terminology
One meaning per term. Code, tests, tickets and docs use these words and no synonyms. `harness analyze` fails if this table is empty.

| Term | Meaning | Not to be confused with |
| --- | --- | --- |
| document | A piece of writing a user owns: title, format, preset, content state, ordered pages | work, post, article, story (genre, not entity) |
| page | One fixed-format canvas inside a document, holding blocks | screen, route |
| block | One positioned element on a page: text, image zone, quote or highlight block | paragraph, slot |
| image zone | A block that holds an uploaded image and makes text reflow around it | image slot |
| flow content | A page's rich text that authors type directly, with float images; replaces blocks on converted pages | block, layout |
| float image | A photo placed in flow content at left, right or center that text wraps beside | image zone, inline image |
| photo tray | A document's set of up to five uploaded photos available to place on its pages | gallery, photo sack |
| page overflow | Flow content that does not fit a page and continues on the next page | pagination break |
| format | A document's fixed page shape: portrait, landscape or square | layout |
| typography preset | A document-level type style: novel, journal or magazine | font, theme |
| content state | A document's visibility: private, draft or public | status, visibility |
| scheduled publish | A draft with a future time at which it becomes public automatically | cron job |
| draft link | A secret URL carrying a document's draft token that lets a signed-out reader read a draft | share link |
| collaborator | A user given a role on someone else's document: viewer, commenter or editor | co-author, member |
| author | The user who owns a document | writer (role in UI copy only), owner |
| author summary | A copy of the author's username, display name and avatar stored on a document | profile |
| profile | A user's public record: username, display name, bio, avatar, interests | account |
| username | A user's unique public handle | display name |
| reader | The full-screen reading view of a document | viewer (collaborator role) |
| reader settings | A reader's chosen paper tone, typeface, size and line height | typography preset |
| paper tone | One of five reader background colours: cream, sepia, paper, night, truedark | theme |
| highlight | A reader's coloured mark on a text range, anchored by quote and offsets | highlight block |
| highlight block | A block an author places to emphasise text with a coloured background | highlight |
| bookmark | A reader's saved reference to a document | reading progress |
| reading progress | The last page a reader reached in a document | bookmark |
| read time | Estimated minutes to read a document, from word count and typography preset | reading progress |
| mood | One author-chosen tag from a fixed vocabulary describing a document's tone | genre, category |
| explore | The public discovery surface: recent public documents, filters, collections, following strip | feed |
| search token | A lowercase word stored on a public document so keyword search can find it | full-text index |
| follow | One user subscribing to another user's public documents | friend |
| collection | An editor-curated, ordered list of public documents with notes | anthology |
| anthology | An author-made, ordered volume of their documents with chapter titles | collection |
| comment | A reader's note anchored to a block of a public document | highlight |
| poll | An author's question with options placed after a page, one vote per user | survey |
| writing session | One user's words added on one local date | streak |
| streak | Consecutive local dates with a writing session | writing session |
| studio | The author's board of documents grouped by content state | dashboard |
| dashboard | The author's statistics page: streaks, reads, highlights, comments | studio |
| local database | Dedicated loopback Postgres used by integration tests | staging |

## Features
- FEAT-001 Test foundation and core logic (see docs/features/FEAT-001.md)
- FEAT-002 Postgres data layer (see docs/features/FEAT-002.md)
- FEAT-003 Security Rules (see docs/features/FEAT-003.md)
- FEAT-004 Auth and profiles (see docs/features/FEAT-004.md)
- FEAT-005 Documents and pages (see docs/features/FEAT-005.md)
- FEAT-006 Image and avatar upload (see docs/features/FEAT-006.md)
- FEAT-007 Publish pipeline (see docs/features/FEAT-007.md)
- FEAT-008 Draft links and collaborators (see docs/features/FEAT-008.md)
- FEAT-009 Reader, highlights, bookmarks (see docs/features/FEAT-009.md)
- FEAT-010 Explore, search, follows, collections (see docs/features/FEAT-010.md)
- FEAT-011 Comments and polls (see docs/features/FEAT-011.md)
- FEAT-012 Anthologies (see docs/features/FEAT-012.md)
- FEAT-013 Writing sessions, streaks, studio and dashboard (see docs/features/FEAT-013.md)
- FEAT-014 Remove Supabase and AI assist (see docs/features/FEAT-014.md)
- FEAT-015 Same-tab page recovery (see docs/features/FEAT-015.md)
- FEAT-016 Mobile page text recovery (see docs/features/FEAT-016.md)
- FEAT-017 Neon text editor preview (see docs/features/FEAT-017.md)
- FEAT-018 Multiple preview pages (see docs/features/FEAT-018.md)
- FEAT-019 Private preview document list (see docs/features/FEAT-019.md)
- FEAT-020 Preview document titles (see docs/features/FEAT-020.md)
- FEAT-021 Preview page reordering (see docs/features/FEAT-021.md)
- FEAT-022 Preview page deletion (see docs/features/FEAT-022.md)
- FEAT-023 Preview document deletion (see docs/features/FEAT-023.md)
- FEAT-024 Preview typography (see docs/features/FEAT-024.md)
- FEAT-025 Remove Firebase (see docs/features/FEAT-025.md)
- FEAT-026 Design system and mobile restyle (see docs/features/FEAT-026.md)
- FEAT-027 Native Neon Google sign-in (see docs/features/FEAT-027.md)
- FEAT-028 Mobile canvas editing (see docs/features/FEAT-028.md)
<<<<<<< HEAD
- FEAT-029 Web onboarding and route restoration — implemented and locally reviewed; final gate recorded in HANDOFF (see docs/features/FEAT-029.md)
- FEAT-030 Quality gates and harness reconciliation — hosted CI and dependency remediation verified; historical harness and warning follow-ups tracked in HANDOFF (see docs/features/FEAT-030.md)
- FEAT-031 Web poll creation and focus mode — implemented and locally reviewed; final gate in HANDOFF (see docs/features/FEAT-031.md)

## Planned continuation

The post-FEAT-028 review is tracked in [ROADMAP.md](ROADMAP.md) and [PHASES.md](PHASES.md). FEAT-032–044 are reserved slices for hosted verification, mobile feature parity, accessibility, public documentation, operational recovery and signed releases. Their feature specs and Solo Harness baselines are created when each slice starts; a roadmap entry is not evidence of implementation or acceptance.
=======
- FEAT-045 Flowing page content, photo tray and page overflow (see docs/features/FEAT-045.md)
- FEAT-046 Web flowing page editor — draft (see docs/features/FEAT-046.md)
- FEAT-047 Mobile flowing page editor — draft (see docs/features/FEAT-047.md)
>>>>>>> 54458dd (docs(FEAT-045..047): spec flowing page content, web and mobile flow editors)

## Non-goals
- AI-generated content or AI writing assistance of any kind.
- Algorithmic feeds or recommendations; explore is recency-sorted or editor-curated.
- Real-time collaborative editing, presence indicators.
- Video or audio content types; monetisation and paywalls.
- Native desktop apps.
- Third-party search engines (Algolia, Typesense) and third-party analytics.
- Outside the original migration merge: full offline navigation, notifications, ePub export, soundscapes, discover-similar and framework upgrades. Native canvas continuation is now planned explicitly in FEAT-039/040; it remains unimplemented until those slices pass their checks.
