-- FEAT-045 photo tray: a document's photos that are not tied to one page. A tray photo has no page_id;
-- the editor API keeps at most five tray photos per document.
alter table manifest_editor.images
  alter column page_id drop not null,
  add column if not exists in_tray boolean not null default false;

create index if not exists editor_images_tray_idx
  on manifest_editor.images (document_id, created_at) where in_tray;
