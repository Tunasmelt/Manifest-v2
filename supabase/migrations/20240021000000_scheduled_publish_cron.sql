-- ── Scheduled Publish ────────────────────────────────────────────────────────
--
-- Creates a Postgres function that flips content_state → 'public' for any
-- draft document whose scheduled_publish_at is in the past, and registers a
-- pg_cron job to run it every 5 minutes.
--
-- Requires: pg_cron extension (enabled by default on Supabase Pro / Team plans).
-- On Free plans, enable it via Dashboard → Database → Extensions → pg_cron.

-- ── Extension ─────────────────────────────────────────────────────────────────

create extension if not exists pg_cron with schema extensions;
grant usage on schema cron to postgres;

-- ── Function ──────────────────────────────────────────────────────────────────

create or replace function publish_scheduled_documents()
returns integer
language plpgsql
security definer          -- runs as the function owner (postgres), bypasses RLS
set search_path = public  -- avoid search_path injection
as $$
declare
  published_count integer;
begin
  update documents
  set
    content_state        = 'public',
    scheduled_publish_at = null,
    updated_at           = now()
  where
    content_state        = 'draft'
    and scheduled_publish_at is not null
    and scheduled_publish_at <= now();

  get diagnostics published_count = row_count;
  return published_count;
end;
$$;

-- Revoke public execute; only postgres (superuser) should call this
revoke execute on function publish_scheduled_documents() from public;
grant  execute on function publish_scheduled_documents() to postgres;

-- ── Cron job — every 5 minutes ────────────────────────────────────────────────

-- Remove any previous version of this job before (re)creating it
select cron.unschedule('publish-scheduled-documents')
where  exists (
  select 1 from cron.job where jobname = 'publish-scheduled-documents'
);

select cron.schedule(
  'publish-scheduled-documents',   -- job name
  '*/5 * * * *',                   -- every 5 minutes
  $$select publish_scheduled_documents()$$
);
