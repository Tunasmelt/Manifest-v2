# FEAT-010 — Explore, search, follows, collections

## Intent
Anyone can discover public documents by recency, mood, read time, keyword, people they follow, and editor-curated collections.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-041 | List public documents newest first with a cursor, filtered by mood and read-time bucket | COMP-03 |
| REQ-042 | Keep search tokens and the author summary current on every public document | COMP-04 |
| REQ-043 | Search public documents by keyword | COMP-03 |
| REQ-044 | Follow and unfollow a user, with follower and following counts kept current | COMP-04 |
| REQ-045 | List recent public documents from the people a user follows | COMP-03 |
| REQ-046 | Show collections and their ordered documents with editor notes | COMP-03 |
| REQ-047 | Web explore, profile, collection and search screens and mobile explore use the data layer | COMP-06 |

## Acceptance
- REQ-041.a: explore lists only public documents, newest published first, and the 500th document is reachable by paging
- REQ-041.b: filtering by a mood or read-time bucket returns only matching documents
- REQ-042.a: publishing a document writes its search tokens; changing its title updates them
- REQ-043.a: searching a word from a public document's title finds it; private documents are never returned
- REQ-044.a: following raises both counts by one; unfollowing lowers them; following twice changes nothing
- REQ-045.a: the following list contains only public documents by followed users
- REQ-046.a: a collection returns its documents in order with their notes, skipping documents no longer public
- REQ-047.a: explore filters, search palette, profile pages and collections work on web and mobile [review]

## Edge cases
- EC-1: a user cannot follow themselves
- EC-2: a search with no matching words returns an empty list, not an error

## Issues
Test-only reopen (ISS-99). FEAT-025 removes the Firebase emulator test foundation. Re-record the carried behaviour checks against local Postgres and locally signed Neon sessions. No product requirement changes.
- ISS-1: ADR-008 moves documents, publication and profiles to Postgres (FEAT-004, FEAT-005, FEAT-007), and ADR-008 replaces stored search tokens with Postgres full-text search. Explore, search, follows and collections still read Firestore through `functions/src/discovery.ts`, `functions/src/follows.ts` and `functions/src/search.ts`, so nothing published on Neon is discoverable. Broken by the reopen: REQ-041, REQ-042, REQ-043, REQ-044, REQ-045, REQ-046, REQ-047. The Firebase tests in `tests/acceptance/feat-010-explore.test.ts` stay as carried checks until FEAT-025.

## Agreed interfaces

- `functions/src/discovery.ts` exposes `listExplore(db, { pageSize, cursor?, mood?, readTime?, ownerId? })` and `searchExplore(db, query, { pageSize, cursor?, mood?, readTime?, ownerId? })`, returning `{ items, nextCursor }`. The cursor carries `publishedAt` and document `id`, descending. Results include only public, non-deleting documents and omit draft tokens and collaborator grants. Short reads take up to five minutes, medium reads take six through fifteen, and long reads take more than fifteen. Keyword search uses core tokenization and treats an empty or unmatched token set as no results.
- Publishing and updating a public title write search tokens from title, excerpt and author username. A trusted profile-write handler updates author summaries and tokens when username, display name or avatar changes. Unpublishing removes search tokens. Use the existing publisher and document service entry points.
- `setFollow(db, actorUid, targetUid, following)` in `functions/src/follows.ts` updates both edges and counts atomically and returns `{ following, followingCount, followerCount }`. Counts refer to the actor's following and the target's followers. Self-follow throws `DbError` kind `invalid`. `listFollowingFeed(db, uid, pageSize)` returns the recent public documents by followed authors.
- `getCollection(db, slug)` returns `{ slug, title, tagline?, entries }`. The collection stores embedded entries with `documentId`, `position` and optional `note`. Returned entries have `{ document, position, note? }` and omit nonpublic or missing documents. The web and mobile discovery flows use local emulators for review while the live project stays on Spark.

## Neon contract (ADR-008, Phase 8 step 11)
- `functions/neon/008-discovery.sql` creates in `manifest_editor`: `follows` (`follower_id` and `followee_id` text referencing `manifest.profiles` on delete cascade, `created_at`; primary key follower and followee; a check that they differ; index on `followee_id`), `collections` (`slug` text primary key matching `^[a-z0-9-]+# FEAT-010 — Explore, search, follows, collections

## Intent
Anyone can discover public documents by recency, mood, read time, keyword, people they follow, and editor-curated collections.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-041 | List public documents newest first with a cursor, filtered by mood and read-time bucket | COMP-03 |
| REQ-042 | Keep search tokens and the author summary current on every public document | COMP-04 |
| REQ-043 | Search public documents by keyword | COMP-03 |
| REQ-044 | Follow and unfollow a user, with follower and following counts kept current | COMP-04 |
| REQ-045 | List recent public documents from the people a user follows | COMP-03 |
| REQ-046 | Show collections and their ordered documents with editor notes | COMP-03 |
| REQ-047 | Web explore, profile, collection and search screens and mobile explore use the data layer | COMP-06 |

## Acceptance
- REQ-041.a: explore lists only public documents, newest published first, and the 500th document is reachable by paging
- REQ-041.b: filtering by a mood or read-time bucket returns only matching documents
- REQ-042.a: publishing a document writes its search tokens; changing its title updates them
- REQ-043.a: searching a word from a public document's title finds it; private documents are never returned
- REQ-044.a: following raises both counts by one; unfollowing lowers them; following twice changes nothing
- REQ-045.a: the following list contains only public documents by followed users
- REQ-046.a: a collection returns its documents in order with their notes, skipping documents no longer public
- REQ-047.a: explore filters, search palette, profile pages and collections work on web and mobile [review]

## Edge cases
- EC-1: a user cannot follow themselves
- EC-2: a search with no matching words returns an empty list, not an error

## Issues
- ISS-1: ADR-008 moves documents, publication and profiles to Postgres (FEAT-004, FEAT-005, FEAT-007), and ADR-008 replaces stored search tokens with Postgres full-text search. Explore, search, follows and collections still read Firestore through `functions/src/discovery.ts`, `functions/src/follows.ts` and `functions/src/search.ts`, so nothing published on Neon is discoverable. Broken by the reopen: REQ-041, REQ-042, REQ-043, REQ-044, REQ-045, REQ-046, REQ-047. The Firebase tests in `tests/acceptance/feat-010-explore.test.ts` stay as carried checks until FEAT-025.

## Agreed interfaces

- `functions/src/discovery.ts` exposes `listExplore(db, { pageSize, cursor?, mood?, readTime?, ownerId? })` and `searchExplore(db, query, { pageSize, cursor?, mood?, readTime?, ownerId? })`, returning `{ items, nextCursor }`. The cursor carries `publishedAt` and document `id`, descending. Results include only public, non-deleting documents and omit draft tokens and collaborator grants. Short reads take up to five minutes, medium reads take six through fifteen, and long reads take more than fifteen. Keyword search uses core tokenization and treats an empty or unmatched token set as no results.
- Publishing and updating a public title write search tokens from title, excerpt and author username. A trusted profile-write handler updates author summaries and tokens when username, display name or avatar changes. Unpublishing removes search tokens. Use the existing publisher and document service entry points.
- `setFollow(db, actorUid, targetUid, following)` in `functions/src/follows.ts` updates both edges and counts atomically and returns `{ following, followingCount, followerCount }`. Counts refer to the actor's following and the target's followers. Self-follow throws `DbError` kind `invalid`. `listFollowingFeed(db, uid, pageSize)` returns the recent public documents by followed authors.
- `getCollection(db, slug)` returns `{ slug, title, tagline?, entries }`. The collection stores embedded entries with `documentId`, `position` and optional `note`. Returned entries have `{ document, position, note? }` and omit nonpublic or missing documents. The web and mobile discovery flows use local emulators for review while the live project stays on Spark.

, `title` text, `tagline` text null, `created_at`) and `collection_entries` (`collection_slug` referencing `collections` on delete cascade, `document_id` referencing `documents` on delete cascade, `position` integer, `note` text null; primary key slug and document). It adds a partial index on `documents (published_at desc, id desc)` for public documents and a GIN index for title search. Collections are curated in SQL; there is no editing screen. Counts come from `count(*)`, not stored counters.
- `functions/neon/discovery.ts` exposes `listExplore(pool, options)` and `searchExplore(pool, query, options)` with the Firebase options and `{ items, nextCursor }` result above (`pageSize` clamped to 1..100, default 24; cursor `{ publishedAt, id }` descending; filters `mood`, `readTime` buckets by `read_time_minutes`, `ownerId`, `format`, `publishedAfter`). Items are public documents only, with `publishedAt` and `authorSummary` (`username`, `displayName`, `avatarUrl` when set, from `manifest.profiles`) and never `draftToken` or collaborators. Search matches whole words of the title and the author's username and display name with `to_tsvector('simple', ...)` and `plainto_tsquery('simple', ...)` computed from the current rows, so a published title change or a username change is found at once and an unpublished document is never returned (REQ-042, REQ-043); a query with no words returns no items, not an error (EC-2).
- `setFollow(pool, actorUid, targetUid, following)` returns `{ following, followingCount, followerCount }` (the actor's following and the target's followers); following twice changes nothing; self-follow is `invalid` (EC-1); an unknown target is `not-found`; no session is `forbidden`. `listFollowingFeed(pool, uid, pageSize)` returns the newest public documents by followed authors. `getCollection(pool, slug)` returns `{ slug, title, tagline?, entries }` with entries `{ document, position, note? }` in position order, skipping documents that are not public; an unknown or malformed slug is `not-found`. `readProfile(pool, username, viewerUid?)` returns `{ profile: { id, username, displayName, avatarUrl? }, followerCount, followingCount, following }` (`following` null without a viewer); unknown is `not-found`.
- The Neon editor serves `POST /editor/discover` with body commands `{ kind: "explore", ...options }`, `{ kind: "search", query, ...options }`, `{ kind: "collection", slug }`, `{ kind: "profile", username }`, `{ kind: "follow", targetUid, following }` and `{ kind: "followingFeed", pageSize? }`, answering `{ data }`. A session is optional for the first four (an invalid one counts as signed out) and required for `follow` and `followingFeed` (401 without one).
- Clients: the web explore page, search and feed routes, collection page, profile page, follow action and sitemap, and the mobile explore tab and the mobile home following feed, use `/editor/discover` through the web and mobile Neon editor clients and import no Firebase for these reads. Other mobile home and profile content (writing sessions, studio) stays until step 14.
- Run-checked 2026-12-05: two Neon Auth `main` users against the bundled editor (loopback Postgres) and the web app on Next dev. Signed-out explore lists public documents only, newest first, without draft tokens; mood and read-time filters and cursor paging hold; web search finds a public title word and never a private one, finds a renamed title at once and drops the old word, matches the author username, and answers a query with no words with an empty list; following twice keeps counts at one, self-follow and signed-out follow are refused, the following feed holds only followed public documents, the web feed route is 401 signed out, profile counts and `following` (null signed out) are right, unfollow lowers counts; a collection returns entries in order with notes and skips a private document, a malformed slug is not found; the web collection, profile and explore pages and the sitemap render from Neon; an unpublished document leaves search (21/21). Applied to Neon `main` 2026-12-05: `008-discovery.sql` (follows, collections and collection entries with their columns and references checked; public and title-search indexes present).

- ISS-2 (Phase 8 step 15, FEAT-025): `feat-010-explore.test.ts` (Firebase) is deleted: `feat-010-neon-explore.test.ts` covers every REQ and edge case. No REQ's behaviour is broken, so no test is new and none fails at red; the ISS is recorded here rather than under Issues because a listed issue needs a test that fails at red.

## Paths
- functions/neon/008-discovery.sql
- functions/neon/discovery.ts
- functions/neon/editor.ts
- apps/web/lib/server/neon-editor.ts
- apps/mobile/lib/neon-editor.ts
- apps/mobile/app/(tabs)/home/index.tsx
- packages/db/src/explore.ts
- tests/acceptance/feat-010-neon-explore.test.ts
- packages/db/src/follows.ts (planned)
- packages/db/src/collections.ts (planned)
- functions/src/search.ts (planned)
- functions/src/follows.ts (planned)
- apps/web/app/(app)/explore/page.tsx
- apps/web/app/api/explore/search/route.ts
- apps/web/app/(app)/profile/[username]/page.tsx
- apps/web/app/(app)/collections/[slug]/page.tsx
- apps/web/components/explore/ExploreClient.tsx
- apps/web/components/search/SearchPalette.tsx
- apps/web/app/sitemap.ts
- apps/mobile/app/(tabs)/explore/index.tsx
- functions/src/discovery.ts (planned)
- packages/db/package.json
- packages/types/src/document.ts
- packages/types/src/profile.ts
- apps/web/middleware.ts
- apps/web/lib/actions/profile.ts
- apps/web/components/profile/ProfileHeader.tsx
- apps/web/components/explore/DocumentCard.tsx
- apps/web/app/api/explore/feed/route.ts

## Open questions
- none
