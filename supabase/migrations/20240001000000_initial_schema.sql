-- Enable required extensions
create extension if not exists "uuid-ossp";
create extension if not exists "pg_cron";

-- Enums
create type content_state as enum ('private', 'draft', 'public');
create type canvas_format as enum ('portrait', 'landscape', 'square');
create type typography_preset as enum ('novel', 'journal', 'magazine');
create type highlight_color as enum ('yellow', 'green', 'pink', 'blue');

-- Profiles (1:1 with auth.users)
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  display_name text not null,
  bio text,
  avatar_url text,
  created_at timestamptz not null default now()
);

-- Auto-create profile row on sign-up
create or replace function handle_new_user()
returns trigger language plpgsql security definer as $$
begin
  insert into profiles (id, username, display_name)
  values (
    new.id,
    -- Temporary username; user will update in onboarding
    'user_' || substr(new.id::text, 1, 8),
    coalesce(new.raw_user_meta_data->>'full_name', 'New User')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- Documents
create table documents (
  id uuid primary key default uuid_generate_v4(),
  owner_id uuid not null references profiles(id) on delete cascade,
  title text not null default 'Untitled',
  format canvas_format not null,
  typography_preset typography_preset not null default 'novel',
  content_state content_state not null default 'private',
  draft_token uuid,
  scheduled_publish_at timestamptz,
  word_count integer not null default 0,
  page_count integer not null default 1,
  cover_image_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Pages
create table pages (
  id uuid primary key default uuid_generate_v4(),
  document_id uuid not null references documents(id) on delete cascade,
  position integer not null default 0,
  content jsonb not null default '{"blocks": []}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Highlights
create table highlights (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references profiles(id) on delete cascade,
  document_id uuid not null references documents(id) on delete cascade,
  page_id uuid not null references pages(id) on delete cascade,
  start_offset integer not null,
  end_offset integer not null check (end_offset > start_offset),
  color highlight_color not null,
  created_at timestamptz not null default now()
);

-- Follows
create table follows (
  follower_id uuid not null references profiles(id) on delete cascade,
  following_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id != following_id)
);

-- Indexes
create index idx_documents_owner on documents(owner_id);
create index idx_documents_state on documents(content_state);
create index idx_documents_scheduled on documents(scheduled_publish_at) where scheduled_publish_at is not null;
create index idx_pages_document on pages(document_id, position);
create index idx_highlights_user_doc on highlights(user_id, document_id);
create index idx_follows_following on follows(following_id);

-- updated_at triggers
create or replace function set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger documents_updated_at before update on documents
  for each row execute function set_updated_at();

create trigger pages_updated_at before update on pages
  for each row execute function set_updated_at();

-- Row Level Security
alter table profiles enable row level security;
alter table documents enable row level security;
alter table pages enable row level security;
alter table highlights enable row level security;
alter table follows enable row level security;

-- Profiles RLS
create policy "Public profiles are viewable by anyone"
  on profiles for select using (true);

create policy "Users can update their own profile"
  on profiles for update using (auth.uid() = id);

-- Documents RLS
create policy "Public documents are viewable by anyone"
  on documents for select
  using (content_state = 'public');

create policy "Draft documents viewable via token or owner"
  on documents for select
  using (
    owner_id = auth.uid()
    or (content_state = 'draft')  -- token check done at query level via draft_token param
  );

create policy "Private documents viewable by owner only"
  on documents for select
  using (owner_id = auth.uid());

create policy "Owners can insert documents"
  on documents for insert with check (owner_id = auth.uid());

create policy "Owners can update documents"
  on documents for update using (owner_id = auth.uid());

create policy "Owners can delete documents"
  on documents for delete using (owner_id = auth.uid());

-- Pages RLS (inherit document visibility)
create policy "Pages visible to those who can see the document"
  on pages for select
  using (
    exists (
      select 1 from documents d
      where d.id = document_id
      and (
        d.content_state = 'public'
        or d.owner_id = auth.uid()
        or d.content_state = 'draft'
      )
    )
  );

create policy "Owners can manage pages"
  on pages for all
  using (
    exists (
      select 1 from documents d
      where d.id = document_id and d.owner_id = auth.uid()
    )
  );

-- Highlights RLS
create policy "Users can view their own highlights"
  on highlights for select using (user_id = auth.uid());

create policy "Users can manage their own highlights"
  on highlights for all using (user_id = auth.uid());

-- Follows RLS
create policy "Follows are public"
  on follows for select using (true);

create policy "Users manage their own follows"
  on follows for all using (follower_id = auth.uid());

-- Scheduled publish cron job (runs every minute)
select cron.schedule(
  'scheduled-publish',
  '* * * * *',
  $$
    update documents
    set content_state = 'public', scheduled_publish_at = null
    where scheduled_publish_at <= now()
      and content_state = 'draft';
  $$
);
