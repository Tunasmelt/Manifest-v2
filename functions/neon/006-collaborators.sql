-- FEAT-008 collaborators on Postgres (ADR-008, Phase 8 step 9). Needs migrations/0001-profiles.sql.
-- A collaborator row is the grant and the library entry; there is no separate pointer.
create table if not exists manifest_editor.collaborators (
  document_id uuid not null references manifest_editor.documents (id) on delete cascade,
  user_id text not null references manifest.profiles (id) on delete cascade,
  role text not null check (role in ('viewer', 'commenter', 'editor')),
  created_at timestamptz(3) not null default now(),
  primary key (document_id, user_id)
);

create index if not exists editor_collaborators_user_idx on manifest_editor.collaborators (user_id);
