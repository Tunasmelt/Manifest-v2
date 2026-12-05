-- FEAT-011 comments, polls and votes on Postgres (ADR-008, Phase 8 step 12).
-- Needs migrations/0001-profiles.sql, 001-editor.sql, 002-pages.sql and 005-publish.sql.
-- The comment count and poll tallies come from count(*), not stored counters, so they cannot drift.
create table if not exists manifest_editor.comments (
  id uuid primary key,
  document_id uuid not null references manifest_editor.documents (id) on delete cascade,
  page_id uuid not null references manifest_editor.pages (id) on delete cascade,
  block_id text not null,
  user_id text not null references manifest.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default clock_timestamp()
);

create index if not exists editor_comments_page_idx on manifest_editor.comments (document_id, page_id, created_at);

create table if not exists manifest_editor.polls (
  id uuid primary key,
  document_id uuid not null references manifest_editor.documents (id) on delete cascade,
  page_id uuid not null references manifest_editor.pages (id) on delete cascade,
  question text not null check (char_length(question) between 1 and 300),
  created_at timestamptz not null default clock_timestamp()
);

create index if not exists editor_polls_document_idx on manifest_editor.polls (document_id);

create table if not exists manifest_editor.poll_options (
  id uuid primary key,
  poll_id uuid not null references manifest_editor.polls (id) on delete cascade,
  position integer not null check (position >= 0),
  label text not null check (char_length(label) between 1 and 100),
  unique (poll_id, id),
  unique (poll_id, position)
);

-- One vote per user and poll; the option must belong to the vote's own poll.
create table if not exists manifest_editor.poll_votes (
  poll_id uuid not null references manifest_editor.polls (id) on delete cascade,
  user_id text not null references manifest.profiles (id) on delete cascade,
  option_id uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key (poll_id, user_id),
  foreign key (poll_id, option_id) references manifest_editor.poll_options (poll_id, id) on delete cascade
);

create index if not exists editor_poll_votes_option_idx on manifest_editor.poll_votes (poll_id, option_id);
