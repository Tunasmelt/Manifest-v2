-- FEAT-007 publication on Postgres (ADR-008, Phase 8 step 8). Existing documents become private.
alter table manifest_editor.documents
  add column if not exists content_state text not null default 'private',
  add column if not exists draft_token uuid,
  add column if not exists scheduled_publish_at timestamptz(3),
  add column if not exists published_at timestamptz(3),
  add column if not exists mood text;

alter table manifest_editor.documents drop constraint if exists documents_content_state_check;
alter table manifest_editor.documents
  add constraint documents_content_state_check check (content_state in ('private', 'draft', 'public'));

-- Only drafts carry a scheduled publish time.
alter table manifest_editor.documents drop constraint if exists documents_schedule_draft_check;
alter table manifest_editor.documents
  add constraint documents_schedule_draft_check check (scheduled_publish_at is null or content_state = 'draft');

create index if not exists editor_documents_scheduled_idx on manifest_editor.documents (scheduled_publish_at)
  where content_state = 'draft' and scheduled_publish_at is not null;
