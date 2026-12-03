create schema if not exists manifest_editor;

create table if not exists manifest_editor.profiles (
  id text primary key,
  username text not null unique,
  display_name text not null,
  created_at timestamptz(3) not null default now()
);

create table if not exists manifest_editor.documents (
  id uuid primary key,
  owner_id text not null references manifest_editor.profiles (id),
  title text not null,
  format text not null check (format in ('portrait', 'landscape', 'square')),
  typography_preset text not null check (typography_preset in ('novel', 'journal', 'magazine')),
  word_count integer not null default 0 check (word_count >= 0),
  page_count integer not null default 1 check (page_count = 1),
  read_time_minutes integer not null default 0 check (read_time_minutes >= 0),
  created_at timestamptz(3) not null,
  updated_at timestamptz(3) not null
);

create table if not exists manifest_editor.pages (
  id uuid primary key,
  document_id uuid not null unique references manifest_editor.documents (id) on delete cascade,
  content jsonb not null default '{"blocks": []}'::jsonb,
  created_at timestamptz(3) not null,
  updated_at timestamptz(3) not null
);

create table if not exists manifest_editor.writing_sessions (
  user_id text not null references manifest_editor.profiles (id),
  date date not null,
  word_count integer not null check (word_count >= 0),
  primary key (user_id, date)
);
