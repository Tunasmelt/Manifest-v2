-- FEAT-004 profiles (ADR-008). id is the Neon Auth user ID.
create schema if not exists manifest;

create table manifest.profiles (
  id text primary key,
  username text not null,
  display_name text not null,
  interests text[] null,
  created_at timestamptz(3) not null default now(),
  constraint profiles_username_key unique (username),
  constraint profiles_username_rules check (
    username ~ '^user_[0-9a-f]{24}$'
    or (
      username ~ '^[a-z0-9_]{3,30}$'
      and username !~ '^user_'
      and username <> all (array[
        'admin', 'manifest', 'support', 'help', 'api', 'www', 'static', 'explore', 'create', 'read', 'editor'
      ]::text[])
    )
  )
);
