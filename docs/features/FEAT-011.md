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

## Paths
- packages/db/src/comments.ts (planned)
- packages/db/src/polls.ts (planned)
- functions/src/counters.ts (planned)
- apps/web/app/api/comments/route.ts
- apps/web/app/api/polls/route.ts
- apps/web/app/api/polls/[pollId]/vote/route.ts
- apps/web/components/reader/CommentsPanel.tsx
- apps/web/components/reader/ChapterPoll.tsx
- apps/web/components/editor/PollCreator.tsx
- apps/mobile/components/reader/CommentsSheet.tsx
- tests/acceptance/feat-011-comments-polls.test.ts (planned)

## Open questions
- none
