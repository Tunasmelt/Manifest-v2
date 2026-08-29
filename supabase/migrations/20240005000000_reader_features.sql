-- ─────────────────────────────────────────────────────────────────────────────
-- Milestone 5: Reader features — bookmarks + highlights enrichment
-- ─────────────────────────────────────────────────────────────────────────────

-- Add selected_text to highlights.
-- Storing the raw selected string makes client-side re-rendering simple and
-- accurate without needing a complex DOM-offset re-walk on every page load.
alter table highlights
  add column if not exists selected_text text not null default '';

-- ─────────────────────────────────────────────────────────────────────────────
-- Bookmarks: one row per (user, document) pair
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists bookmarks (
  id          uuid primary key default uuid_generate_v4(),
  user_id     uuid not null references profiles(id)  on delete cascade,
  document_id uuid not null references documents(id) on delete cascade,
  created_at  timestamptz not null default now(),
  constraint bookmarks_unique_user_doc unique (user_id, document_id)
);

alter table bookmarks enable row level security;

create policy "Users can view their own bookmarks"
  on bookmarks for select
  using (user_id = auth.uid());

create policy "Users can insert their own bookmarks"
  on bookmarks for insert
  with check (user_id = auth.uid());

create policy "Users can delete their own bookmarks"
  on bookmarks for delete
  using (user_id = auth.uid());

create index if not exists idx_bookmarks_user
  on bookmarks(user_id);

create index if not exists idx_bookmarks_user_doc
  on bookmarks(user_id, document_id);
