-- Tighten draft document RLS:
-- The initial migration's "Draft documents viewable via token or owner" policy
-- allowed ALL draft documents to be selected by anyone. Replace it with a
-- policy that only permits selection by the owner OR when the caller passes
-- the draft_token value as the `app.draft_token` Postgres setting (set by the
-- server-side reader action).

drop policy if exists "Draft documents viewable via token or owner" on documents;

-- The server sets `set_config('app.draft_token', <token>, true)` before the
-- query when a ?token= param is present. If not set, the function returns ''.
create policy "Draft documents viewable via token or owner"
  on documents for select
  using (
    owner_id = auth.uid()
    or (
      content_state = 'draft'
      and draft_token is not null
      and draft_token::text = current_setting('app.draft_token', true)
    )
  );

-- Ensure service role can always read (for server-side rendering)
-- (Service role bypasses RLS by default — no extra policy needed.)

-- RPC helper: set the draft_token session variable so the policy can read it.
-- Any authenticated or anon caller can invoke this (it only sets a session var).
create or replace function set_draft_token(token_value text)
returns void
language plpgsql security definer as $$
begin
  perform set_config('app.draft_token', token_value, true);
end;
$$;

grant execute on function set_draft_token(text) to anon, authenticated;
