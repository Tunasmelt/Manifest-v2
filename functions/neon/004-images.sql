-- FEAT-006 image zone uploads in Neon Object Storage (ADR-008). storage_path is {bucket}/{key}.
create table if not exists manifest_editor.images (
  storage_path text primary key,
  document_id uuid not null references manifest_editor.documents (id) on delete cascade,
  page_id uuid not null references manifest_editor.pages (id) on delete cascade,
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/gif', 'image/webp')),
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  created_at timestamptz(3) not null default now()
);

create index if not exists editor_images_page_idx on manifest_editor.images (page_id);
create index if not exists editor_images_document_idx on manifest_editor.images (document_id);
