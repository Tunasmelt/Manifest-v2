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

## Agreed interfaces

- Trusted writes in `functions/src/counters.ts` use Firestore transactions. `addComment(db, uid, { documentId, pageId, blockId, body })` returns a comment with `id`, `blockId`, `body`, `createdAt`, `userId` and `author: { username, displayName, avatarUrl? }`. Only a signed-in reader with a profile can comment on an existing block of a public document. Trim the body and enforce a 500-character maximum. `listComments(db, documentId, pageId)` returns the page comments, oldest first. `deleteComment(db, uid, documentId, commentId)` removes only the caller's comment. The document's `commentCount` changes atomically with the comment.
- `createPoll(db, uid, { documentId, afterPageIndex, question, options })` returns a poll with `id`, `afterPageIndex`, `question`, `options: { id, label, votes }[]` and `myVotedOption`. The document author can add a poll after an existing page, even before publication. Store the page ID so a reorder keeps the poll attached. Require a question of up to 300 characters and two to six labeled options of up to 100 characters each.
- `listPolls(db, documentId, uid?)` shows public polls with tallies and only the viewer's selection. `setPollVote(db, uid, { documentId, pollId, optionId })` returns the updated poll. `optionId: null` retracts a vote. Votes on a public document use one record per user. Adding, reselecting, moving or retracting a vote and the tally update occur in the same transaction.
- Invalid input, private or unauthorized operations and missing records use `DbError` kinds `invalid`, `forbidden` and `not-found` respectively. Comments, polls and votes under a document are managed by the trusted service. Signed-out readers can list public comments and polls.

## Paths
- functions/src/counters.ts (planned)
- functions/src/index.ts
- firestore.rules
- packages/types/src/document.ts
- packages/db/src/interactions.ts (planned)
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
- tests/acceptance/feat-011-comments-polls.test.ts (planned)

## Open questions
- none
