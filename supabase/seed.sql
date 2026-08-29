-- Seed data for local development

-- Create a test user (run after `supabase start`)
-- Password: testpassword123
insert into auth.users (id, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values (
  '00000000-0000-0000-0000-000000000001',
  'test@manifest.app',
  crypt('testpassword123', gen_salt('bf')),
  now(), now(), now()
) on conflict do nothing;

-- Profile for test user (trigger will create one, but we override with better data)
insert into profiles (id, username, display_name, bio)
values (
  '00000000-0000-0000-0000-000000000001',
  'testuser',
  'Test User',
  'A writer exploring the world of Manifest.'
) on conflict (id) do update set
  username = excluded.username,
  display_name = excluded.display_name,
  bio = excluded.bio;

-- Sample public document
insert into documents (id, owner_id, title, format, typography_preset, content_state, word_count, page_count)
values (
  '00000000-0000-0000-0000-000000000010',
  '00000000-0000-0000-0000-000000000001',
  'The First Page',
  'portrait',
  'novel',
  'public',
  120,
  1
) on conflict do nothing;

-- Sample page
insert into pages (id, document_id, position, content)
values (
  '00000000-0000-0000-0000-000000000100',
  '00000000-0000-0000-0000-000000000010',
  0,
  '{"blocks": [{"type": "text", "id": "block-1", "x": 5, "y": 5, "width": 90, "content": "{\"type\":\"doc\",\"content\":[{\"type\":\"paragraph\",\"content\":[{\"type\":\"text\",\"text\":\"The world begins on a blank page.\"}]}]}", "alignment": "left"}]}'
) on conflict do nothing;
