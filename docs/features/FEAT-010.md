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

## Agreed interfaces

- `functions/src/discovery.ts` exposes `listExplore(db, { pageSize, cursor?, mood?, readTime?, ownerId? })` and `searchExplore(db, query, { pageSize, cursor?, mood?, readTime?, ownerId? })`, returning `{ items, nextCursor }`. The cursor carries `publishedAt` and document `id`, descending. Results include only public, non-deleting documents and omit draft tokens and collaborator grants. Short reads take up to five minutes, medium reads take six through fifteen, and long reads take more than fifteen. Keyword search uses core tokenization and treats an empty or unmatched token set as no results.
- Publishing and updating a public title write search tokens from title, excerpt and author username. A trusted profile-write handler updates author summaries and tokens when username, display name or avatar changes. Unpublishing removes search tokens. Use the existing publisher and document service entry points.
- `setFollow(db, actorUid, targetUid, following)` in `functions/src/follows.ts` updates both edges and counts atomically and returns `{ following, followingCount, followerCount }`. Counts refer to the actor's following and the target's followers. Self-follow throws `DbError` kind `invalid`. `listFollowingFeed(db, uid, pageSize)` returns the recent public documents by followed authors.
- `getCollection(db, slug)` returns `{ slug, title, tagline?, entries }`. The collection stores embedded entries with `documentId`, `position` and optional `note`. Returned entries have `{ document, position, note? }` and omit nonpublic or missing documents. The web and mobile discovery flows use local emulators for review while the live project stays on Spark.

## Paths
- packages/db/src/explore.ts (planned)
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
- functions/src/documents.ts
- functions/src/publish.ts
- functions/src/index.ts
- packages/db/package.json
- packages/types/src/document.ts
- packages/types/src/profile.ts
- firestore.indexes.json
- firestore.rules
- apps/web/middleware.ts
- apps/web/lib/actions/profile.ts
- apps/web/components/profile/ProfileHeader.tsx
- apps/web/components/explore/DocumentCard.tsx
- apps/web/app/api/explore/feed/route.ts (planned)
- tests/acceptance/feat-010-explore.test.ts (planned)

## Open questions
- none
