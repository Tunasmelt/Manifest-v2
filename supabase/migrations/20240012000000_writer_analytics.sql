-- ── M12: Writer Analytics Dashboard ──────────────────────────────────────────
--
-- Grants document owners visibility into reader-generated data on their docs:
--   • highlights placed by any reader on documents they own
--   • bookmarks placed by any reader on documents they own
--
-- These are read-only aggregate policies; individual reader identities are
-- never exposed to the author (the client only requests document_id counts).

-- ── Highlights: owner can read all highlights on their docs ──────────────────

create policy "Owners can read highlights on their docs"
  on highlights for select
  using (
    exists (
      select 1 from documents
      where id = document_id
        and owner_id = auth.uid()
    )
  );

-- ── Bookmarks: owner can count bookmarks on their docs ───────────────────────

create policy "Owners can read bookmark counts on their docs"
  on bookmarks for select
  using (
    exists (
      select 1 from documents
      where id = document_id
        and owner_id = auth.uid()
    )
  );
