-- FEAT-012 anthologies and their entries on Postgres (ADR-008, Phase 8 step 13).
-- Needs migrations/0001-profiles.sql, 001-editor.sql and 005-publish.sql.
create table if not exists manifest_editor.anthologies (
  id uuid primary key,
  owner_id text not null references manifest.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  tagline text check (tagline is null or char_length(tagline) <= 300),
  cover_storage_path text,
  content_state text not null default 'private' check (content_state in ('private', 'draft', 'public')),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

create index if not exists editor_anthologies_owner_idx on manifest_editor.anthologies (owner_id);
create index if not exists editor_anthologies_cover_idx on manifest_editor.anthologies (cover_storage_path)
  where cover_storage_path is not null;

-- A document appears once per anthology. Deleting a document deletes its entries (EC-1); the remaining positions
-- are renumbered from 0 the next time the anthology changes, and reads number them in order.
create table if not exists manifest_editor.anthology_entries (
  anthology_id uuid not null references manifest_editor.anthologies (id) on delete cascade,
  document_id uuid not null references manifest_editor.documents (id) on delete cascade,
  position integer not null check (position >= 0),
  chapter_title text check (chapter_title is null or char_length(chapter_title) <= 120),
  chapter_note text check (chapter_note is null or char_length(chapter_note) <= 500),
  primary key (anthology_id, document_id),
  constraint anthology_entries_position_key unique (anthology_id, position) deferrable initially deferred
);

create index if not exists editor_anthology_entries_document_idx on manifest_editor.anthology_entries (document_id);
