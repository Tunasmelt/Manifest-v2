-- ── M17: Anthology ────────────────────────────────────────────────────────────
--
-- An anthology is a curated, ordered collection of a writer's own documents,
-- published as a single reading experience (like a short-story collection or
-- essay volume).
--
-- anthology_entries links documents to the anthology in reading order.
-- Each entry may carry an optional chapter_title (display-name override) and
-- chapter_note (editorial intro shown before the document begins).

-- ── Tables ───────────────────────────────────────────────────────────────────

create table anthologies (
  id              uuid        primary key default uuid_generate_v4(),
  owner_id        uuid        not null references profiles(id) on delete cascade,
  title           text        not null,
  tagline         text,
  cover_image_url text,
  content_state   text        not null default 'private'
                              check (content_state in ('private', 'draft', 'public')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table anthology_entries (
  id            uuid    primary key default uuid_generate_v4(),
  anthology_id  uuid    not null references anthologies(id) on delete cascade,
  document_id   uuid    not null references documents(id)   on delete cascade,
  position      integer not null default 0,
  chapter_title text,
  chapter_note  text,
  constraint anthology_entries_unique unique (anthology_id, document_id)
);

create index idx_anthologies_owner    on anthologies(owner_id);
create index idx_anthology_entries_pos on anthology_entries(anthology_id, position);

-- ── Row-level security ───────────────────────────────────────────────────────

alter table anthologies      enable row level security;
alter table anthology_entries enable row level security;

-- Public can read published anthologies; owner can read any of their own
create policy "Anthologies are readable"
  on anthologies for select
  using (content_state = 'public' or owner_id = auth.uid());

-- Owner manages their anthologies
create policy "Owners can insert anthologies"
  on anthologies for insert
  with check (owner_id = auth.uid());

create policy "Owners can update anthologies"
  on anthologies for update
  using (owner_id = auth.uid());

create policy "Owners can delete anthologies"
  on anthologies for delete
  using (owner_id = auth.uid());

-- Entries are readable if the anthology is readable
create policy "Anthology entries are readable"
  on anthology_entries for select
  using (
    exists (
      select 1 from anthologies a
      where a.id = anthology_id
        and (a.content_state = 'public' or a.owner_id = auth.uid())
    )
  );

-- Owner of the anthology manages entries
create policy "Anthology owners manage entries"
  on anthology_entries for all
  using (
    exists (
      select 1 from anthologies a
      where a.id = anthology_id and a.owner_id = auth.uid()
    )
  );
