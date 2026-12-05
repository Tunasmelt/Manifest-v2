-- FEAT-010 explore, search, follows and collections on Postgres (ADR-008, Phase 8 step 11).
-- Needs migrations/0001-profiles.sql, 001-editor.sql and 005-publish.sql. Counts come from count(*), not stored counters.
create table if not exists manifest_editor.follows (
  follower_id text not null references manifest.profiles (id) on delete cascade,
  followee_id text not null references manifest.profiles (id) on delete cascade,
  created_at timestamptz(3) not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);

create index if not exists editor_follows_followee_idx on manifest_editor.follows (followee_id);

-- Collections are curated in SQL; there is no editing screen.
create table if not exists manifest_editor.collections (
  slug text primary key check (slug ~ '^[a-z0-9-]+$'),
  title text not null,
  tagline text null,
  created_at timestamptz(3) not null default now()
);

create table if not exists manifest_editor.collection_entries (
  collection_slug text not null references manifest_editor.collections (slug) on delete cascade,
  document_id uuid not null references manifest_editor.documents (id) on delete cascade,
  position integer not null,
  note text null,
  primary key (collection_slug, document_id)
);

create index if not exists editor_documents_public_idx on manifest_editor.documents (published_at desc, id desc)
  where content_state = 'public';

create index if not exists editor_documents_title_search_idx on manifest_editor.documents
  using gin (to_tsvector('simple', title)) where content_state = 'public';
