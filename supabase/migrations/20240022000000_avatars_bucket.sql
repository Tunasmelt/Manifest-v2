-- ── Avatars storage bucket ────────────────────────────────────────────────────
--
-- Separate public bucket for profile avatars.
-- Keeps user-uploaded profile photos separate from document assets so:
--   1. Document images can remain gated (signed URL) in future without
--      affecting profile photos, which must always be publicly readable.
--   2. Avatars are tiny (< 5 MB) — separate bucket makes quota easier to track.

-- Create the bucket (public = no signed URL required to view)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  5242880,  -- 5 MB
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
  set
    public             = excluded.public,
    file_size_limit    = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- ── Row-level security ────────────────────────────────────────────────────────

-- Anyone can read avatars (bucket is public)
create policy "Avatars are publicly readable"
  on storage.objects for select
  using (bucket_id = 'avatars');

-- Authenticated users can upload/update their own avatar
-- Path convention: {user_id}/avatar.{ext}
create policy "Users can upload their own avatar"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Users can update their own avatar"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Users can delete their own avatar"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
