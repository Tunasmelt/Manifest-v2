alter table manifest_editor.pages
  add column if not exists position integer not null default 0 check (position >= 0),
  drop constraint if exists pages_document_id_key;

create unique index if not exists pages_document_position_key
  on manifest_editor.pages (document_id, position);

alter table manifest_editor.documents
  drop constraint if exists documents_page_count_check,
  add constraint documents_page_count_check check (page_count >= 1);
