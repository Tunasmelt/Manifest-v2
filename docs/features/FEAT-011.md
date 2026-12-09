# FEAT-011 — Comments and polls

## Intent
Readers leave notes in the margin of public documents and vote in the author's polls.

## REQs
| ID | Requirement | COMP |
| --- | --- | --- |
| REQ-048 | Signed-in readers add comments of up to 500 characters to a block of a public document; authors of a comment can delete it | COMP-03 |
| REQ-049 | Keep a document's comment count current | COMP-04 |
| REQ-050 | An author adds a poll after a page; each signed-in user has one vote they can change | COMP-03 |
| REQ-051 | Poll tallies are correct after votes change | COMP-04 |
| REQ-052 | The reader shows comments and polls on web and mobile | COMP-06 |

## Acceptance
- REQ-048.a: a comment on a public document is listed with the commenter's username
- REQ-048.b: a comment over 500 characters or on a private document is rejected
- REQ-049.a: adding and deleting a comment moves the document's comment count up and down
- REQ-050.a: only the document's author can add a poll
- REQ-051.a: changing a vote moves one from the old option to the new one; tallies never double-count
- REQ-052.a: comments panel and polls work in the web reader and the mobile comments sheet [review]

## Edge cases
- EC-1: another user cannot delete someone else's comment

## Issues
Test-only reopen (ISS-99). FEAT-025 removes the Firebase emulator test foundation. Re-record the carried behaviour checks against local Postgres and locally signed Neon sessions. No product requirement changes.
- ISS-1: ADR-008 moves documents, pages, publication and profiles to Postgres (FEAT-004, FEAT-005, FEAT-007), but comments, polls and votes still live in `functions/src/counters.ts` on Firestore, and the web comment and poll routes, the web reader page and the mobile comments sheet and reader call Firebase, so a document written on Neon cannot be commented on or polled. Broken by the reopen: REQ-048, REQ-049, REQ-050, REQ-051, REQ-052. The Firebase tests in `tests/acceptance/feat-011-comments-polls.test.ts` stay as carried checks until FEAT-025.

## Agreed interfaces

- Trusted writes in `functions/src/counters.ts` use Firestore transactions. `addComment(db, uid, { documentId, pageId, blockId, body })` returns a comment with `id`, `blockId`, `body`, `createdAt`, `userId` and `author: { username, displayName, avatarUrl? }`. Only a signed-in reader with a profile can comment on an existing block of a public document. Trim the body and enforce a 500-character maximum. `listComments(db, documentId, pageId)` returns the page comments, oldest first. `deleteComment(db, uid, documentId, commentId)` removes only the caller's comment. The document's `commentCount` changes atomically with the comment.
- `createPoll(db, uid, { documentId, afterPageIndex, question, options })` returns a poll with `id`, `afterPageIndex`, `question`, `options: { id, label, votes }[]` and `myVotedOption`. The document author can add a poll after an existing page, even before publication. Store the page ID so a reorder keeps the poll attached. Require a question of up to 300 characters and two to six labeled options of up to 100 characters each.
- `listPolls(db, documentId, uid?)` shows public polls with tallies and only the viewer's selection. `setPollVote(db, uid, { documentId, pollId, optionId })` returns the updated poll. `optionId: null` retracts a vote. Votes on a public document use one record per user. Adding, reselecting, moving or retracting a vote and the tally update occur in the same transaction.
- Invalid input, private or unauthorized operations and missing records use `DbError` kinds `invalid`, `forbidden` and `not-found` respectively. Comments, polls and votes under a document are managed by the trusted service. Signed-out readers can list public comments and polls.

## Neon contract (ADR-008, Phase 8 step 12)
- `functions/neon/009-interactions.sql` creates in `manifest_editor`: `comments` (`id` uuid primary key, `document_id` uuid referencing `documents` on delete cascade, `page_id` uuid referencing `pages` on delete cascade, `block_id` text, `user_id` text referencing `manifest.profiles` on delete cascade, `body` text of 1 to 500 characters, `created_at`; index on document, page and `created_at`), `polls` (`id` uuid primary key, `document_id` and `page_id` as for comments, `question` text of 1 to 300 characters, `created_at`), `poll_options` (`id` uuid primary key, `poll_id` referencing `polls` on delete cascade, `position` integer, `label` text of 1 to 100 characters; unique `(poll_id, id)` and `(poll_id, position)`) and `poll_votes` (`poll_id`, `user_id` referencing `manifest.profiles` on delete cascade, `option_id`, `created_at`; primary key poll and user; `(poll_id, option_id)` references `poll_options (poll_id, id)` on delete cascade, so a vote can only name an option of its own poll). The comment count and tallies come from `count(*)`, not stored counters, so they cannot drift (REQ-049, REQ-051).
- `functions/neon/interactions.ts` exposes `addComment(pool, uid, { documentId, pageId, blockId, body })`, `listComments(pool, documentId, pageId)`, `deleteComment(pool, uid, documentId, commentId)`, `createPoll(pool, uid, { documentId, afterPageIndex, question, options })`, `listPolls(pool, documentId, uid?)`, `setPollVote(pool, uid, { documentId, pollId, optionId })` and `readInteractionCounts(pool, documentId)` returning `{ commentCount, pollVoteCount }`, with the `Comment` and `Poll` shapes, input checks and rules of the Firebase agreed interfaces above: the body is trimmed and must be 1 to 500 characters (`invalid`); comments, comment and poll lists, votes and counts need a public document (`forbidden` otherwise, `not-found` when missing); the block must be on the page's current blocks (`not-found`); comments list oldest first with `author` from `manifest.profiles`; only the comment's writer can delete it (`forbidden`, EC-1) and deleting a missing comment changes nothing; only the document's owner can add a poll, before or after publication, after an existing page position (`not-found` otherwise) with a question of up to 300 characters and two to six options of up to 100 characters; polls keep their page ID so a reorder moves them with the page and `afterPageIndex` is the page's current position; `listPolls` gives tallies and only the viewer's `myVotedOption` (null signed out); a user has one vote per poll, voting again for the same option changes nothing, another option moves the vote, `optionId: null` retracts it, and an option of another poll is `invalid`. A null or empty `uid` fails `forbidden` for writes.
- The Neon editor serves `POST /editor/interact` with body commands `{ kind: "comments", documentId, pageId }`, `{ kind: "addComment", documentId, pageId, blockId, body }`, `{ kind: "deleteComment", documentId, commentId }`, `{ kind: "polls", documentId }`, `{ kind: "createPoll", documentId, afterPageIndex, question, options }`, `{ kind: "vote", documentId, pollId, optionId }` and `{ kind: "counts", documentId }`, answering `{ data }` (`{ data: null }` for `deleteComment`). A session is optional for `comments`, `polls` and `counts` (an invalid one counts as signed out) and required for the others (401 without one).
- `packages/db/src/interactions.ts` keeps `Comment`, `Poll`, the input types, `commentRow` and `pollRow`, adds the `InteractionCommand` and `InteractionResults` types and an answer reader like `discoveryAnswer`, and imports no Firebase module (`sendReaderInteraction` is removed).
- Clients: the web comment and poll routes and the vote route, the web reader page's polls, and the mobile comments sheet and reader polls use `/editor/interact` through the web and mobile Neon editor clients and import no Firebase for these. The dashboard's comment and vote totals stay until step 14 (FEAT-013); the web reader page's anthology read stays until step 13 (FEAT-012).
- Run-checked 2026-12-06: three Neon Auth `main` users against the bundled editor (loopback Postgres) and the web app on Next dev. The author adds a poll on a private draft and a reader cannot; commenting on the private document is refused; once public a reader's comment is trimmed and listed with the username, a 501-character comment and an unknown block are refused; the comment count reads 2 signed out and the web comments route lists both oldest first; another user cannot delete the comment, its writer can and the count drops to 1; voting signed out is refused, the same vote twice counts once, changing it moves one, an unknown option is refused, retracting lowers the tally and vote count; the web polls route shows tallies with no selection signed out; after a page reorder the poll follows its page and the reader sees their vote; the web reader renders the poll signed out; once private, comments and votes are refused (18/18). Applied to Neon `main` 2026-12-06: `009-interactions.sql` (prerequisites present; `comments`, `polls`, `poll_options` and `poll_votes` created with their keys, foreign keys and indexes, checked after the transaction).

- ISS-2 (Phase 8 step 15, FEAT-025): `feat-011-comments-polls.test.ts` (Firebase) is deleted: `feat-011-neon-comments-polls.test.ts` covers every REQ and edge case. No REQ's behaviour is broken, so no test is new and none fails at red; the ISS is recorded here rather than under Issues because a listed issue needs a test that fails at red.

## Paths
- functions/neon/009-interactions.sql
- functions/neon/interactions.ts
- functions/neon/editor.ts
- apps/web/lib/server/neon-editor.ts
- apps/mobile/lib/neon-editor.ts
- tests/acceptance/feat-011-neon-comments-polls.test.ts
- packages/types/src/document.ts
- packages/db/src/interactions.ts
- packages/db/package.json
- apps/web/middleware.ts
- apps/web/app/api/comments/route.ts
- apps/web/app/api/polls/route.ts
- apps/web/app/api/polls/[pollId]/vote/route.ts
- apps/web/app/(reader)/read/[id]/page.tsx
- apps/web/components/reader/ReaderShell.tsx
- apps/web/components/reader/CommentsPanel.tsx
- apps/web/components/reader/ChapterPoll.tsx
- apps/web/components/editor/PollCreator.tsx
- apps/mobile/app/read/[id].tsx
- apps/mobile/components/reader/CommentsSheet.tsx

## Open questions
- none
