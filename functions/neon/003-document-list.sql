create index if not exists editor_documents_owner_updated_idx
  on manifest_editor.documents (owner_id, updated_at desc, id desc);
