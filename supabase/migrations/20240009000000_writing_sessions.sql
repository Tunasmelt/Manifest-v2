-- ── Writing sessions ────────────────────────────────────────────────────────
-- Tracks words added per user per calendar day.
-- Used for streak calculation and the 21-day bar chart on the home screen.

create table writing_sessions (
  id           uuid        primary key default uuid_generate_v4(),
  user_id      uuid        not null references profiles(id) on delete cascade,
  session_date date        not null,
  words_added  integer     not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),

  constraint writing_sessions_user_date_unique unique (user_id, session_date)
);

create index writing_sessions_user_date_idx
  on writing_sessions (user_id, session_date desc);

-- Row-level security
alter table writing_sessions enable row level security;

create policy "Users can select own sessions"
  on writing_sessions for select
  using (auth.uid() = user_id);

create policy "Users can insert own sessions"
  on writing_sessions for insert
  with check (auth.uid() = user_id);

create policy "Users can update own sessions"
  on writing_sessions for update
  using (auth.uid() = user_id);

-- ── upsert_writing_session ───────────────────────────────────────────────────
-- Increments (not replaces) the words_added counter for a given user+date.
-- Called from the mobile editor whenever a page auto-save fires with a
-- positive word-count delta.

create or replace function upsert_writing_session(
  p_user_id uuid,
  p_date    date,
  p_words   integer
) returns void language plpgsql security definer as $$
begin
  insert into writing_sessions (user_id, session_date, words_added)
  values (p_user_id, p_date, p_words)
  on conflict (user_id, session_date)
  do update set
    words_added = writing_sessions.words_added + excluded.words_added,
    updated_at  = now();
end;
$$;
