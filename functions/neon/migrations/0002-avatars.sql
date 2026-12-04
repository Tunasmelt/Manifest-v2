-- FEAT-006 avatars in Neon Object Storage (ADR-008): the public URL of the avatar object.
alter table manifest.profiles add column avatar_url text null;
