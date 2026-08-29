-- ── Scheduled Publish — tighten interval to meet the 60s SLA ───────────────────
--
-- SCOPE.md acceptance criterion for 1.3 requires scheduled publish to fire
-- within 60 s of the target time. The original cron job
-- (20240021000000_scheduled_publish_cron.sql) ran every 5 minutes, which
-- could leave a document sitting in "draft" up to ~5 minutes past its
-- scheduled time. Rescheduling to run every minute — the finest standard
-- cron grain — brings worst-case delay to just under 60 s.

select cron.unschedule('publish-scheduled-documents')
where  exists (
  select 1 from cron.job where jobname = 'publish-scheduled-documents'
);

select cron.schedule(
  'publish-scheduled-documents',   -- job name
  '* * * * *',                     -- every minute (was: */5 * * * *)
  $$select publish_scheduled_documents()$$
);
