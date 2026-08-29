-- Create the public document-images storage bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'document-images',
  'document-images',
  true,                          -- public-read (URLs need no signing)
  10485760,                      -- 10 MB per file
  array['image/jpeg','image/png','image/gif','image/webp','image/svg+xml']
)
on conflict (id) do nothing;

-- Storage RLS policies

-- Anyone can read public bucket objects (bucket is public-read)
create policy "Public read on document-images"
  on storage.objects for select
  using (bucket_id = 'document-images');

-- Authenticated users can upload into their own folder (user_id prefix)
create policy "Owners can upload document images"
  on storage.objects for insert
  with check (
    bucket_id = 'document-images'
    and auth.uid()::text = split_part(name, '/', 1)
  );

-- Owners can update (replace) their own images
create policy "Owners can update document images"
  on storage.objects for update
  using (
    bucket_id = 'document-images'
    and auth.uid()::text = split_part(name, '/', 1)
  );

-- Owners can delete their own images
create policy "Owners can delete document images"
  on storage.objects for delete
  using (
    bucket_id = 'document-images'
    and auth.uid()::text = split_part(name, '/', 1)
  );
