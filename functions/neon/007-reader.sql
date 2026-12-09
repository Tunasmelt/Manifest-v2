-- FEAT-009 highlights, bookmarks and reading progress on Postgres (ADR-008, Phase 8 step 10).
-- Needs migrations/0001-profiles.sql and 001-editor.sql. Counts come from count(*), not stored counters.
create table if not exists manifest_editor.highlights (
  id uuid primary key,
  user_id text not null references manifest.profiles (id) on delete cascade,
  document_id uuid not null references manifest_editor.documents (id) on delete cascade,
  page_id uuid not null references manifest_editor.pages (id) on delete cascade,
  block_id text not null check (char_length(block_id) between 1 and 256),
  quote text not null check (quote <> ''),
  start_offset integer not null check (start_offset >= 0),
  end_offset integer not null check (end_offset >= 0),
  color text not null check (color in ('yellow', 'green', 'pink', 'blue')),
  created_at timestamptz(3) not null default now(),
  -- Offsets are UTF-16 (FEAT-009): char_length plus one more unit per character outside the BMP.
  check (end_offset - start_offset =
    char_length(quote) + char_length(regexp_replace(quote, '[^\U00010000-\U0010FFFF]', '', 'g')))
);

create index if not exists editor_highlights_document_user_idx on manifest_editor.highlights (document_id, user_id);

create table if not exists manifest_editor.bookmarks (
  user_id text not null references manifest.profiles (id) on delete cascade,
  document_id uuid not null references manifest_editor.documents (id) on delete cascade,
  created_at timestamptz(3) not null default now(),
  primary key (user_id, document_id)
);

create index if not exists editor_bookmarks_document_idx on manifest_editor.bookmarks (document_id);

create table if not exists manifest_editor.reading_progress (
  user_id text not null references manifest.profiles (id) on delete cascade,
  document_id uuid not null references manifest_editor.documents (id) on delete cascade,
  page_number integer not null check (page_number >= 1),
  updated_at timestamptz(3) not null default now(),
  primary key (user_id, document_id)
);
