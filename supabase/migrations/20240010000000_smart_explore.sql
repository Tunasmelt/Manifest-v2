-- ── M10: Smart Explore ───────────────────────────────────────────────────────
-- Adds mood tagging on documents, editorially-curated collections, and
-- a full-text search index on document titles.

-- ── Mood enum ────────────────────────────────────────────────────────────────

create type mood_tag as enum (
  'melancholy', 'hopeful', 'funny', 'sharp', 'quiet', 'strange', 'tender'
);

-- nullable — existing documents have no mood; writers tag on publish
alter table documents add column mood mood_tag;

create index idx_documents_mood
  on documents(mood) where mood is not null;

-- ── Full-text search index on title ──────────────────────────────────────────
-- Enables Postgres tsvector search; used by the explore API route as an
-- upgrade path over ilike for multi-word queries.

create index idx_documents_title_fts
  on documents using gin(to_tsvector('english', coalesce(title, '')));

-- ── Collections ───────────────────────────────────────────────────────────────
-- Editorially curated sets of public documents. No writer self-tagging —
-- all curation is done by admins via service-role access.

create table collections (
  id          uuid        primary key default uuid_generate_v4(),
  slug        text        unique not null,
  title       text        not null,
  tagline     text,
  -- is_featured = true marks the "Editor's Letter" hero card on Explore
  is_featured boolean     not null default false,
  created_at  timestamptz not null default now()
);

create table collection_pieces (
  collection_id  uuid    not null references collections(id) on delete cascade,
  document_id    uuid    not null references documents(id)   on delete cascade,
  position       integer not null default 0,
  editorial_note text,                      -- curator's note shown on the feature card
  primary key (collection_id, document_id)
);

create index idx_collection_pieces_pos
  on collection_pieces(collection_id, position);

-- RLS — publicly readable; writes restricted to service role (admin CMS)
alter table collections       enable row level security;
alter table collection_pieces enable row level security;

create policy "Collections are publicly readable"
  on collections for select using (true);

create policy "Collection pieces are publicly readable"
  on collection_pieces for select using (true);
