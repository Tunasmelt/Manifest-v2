-- ── M11: Reader-Writer Interaction Layer ──────────────────────────────────────

-- ── Paragraph (block-anchored) comments ──────────────────────────────────────
-- block_id references the CanvasBlock.id within a page's content JSON.
-- user_id is nullable so comments survive soft-deleted accounts.

create table paragraph_comments (
  id          uuid        primary key default uuid_generate_v4(),
  document_id uuid        not null references documents(id) on delete cascade,
  page_id     uuid        not null references pages(id)     on delete cascade,
  block_id    text        not null,
  user_id     uuid        references auth.users(id) on delete set null,
  body        text        not null,
  created_at  timestamptz not null default now(),
  constraint paragraph_comments_body_length check (char_length(body) between 1 and 500)
);

create index idx_paragraph_comments_document on paragraph_comments(document_id);
create index idx_paragraph_comments_block    on paragraph_comments(page_id, block_id);

alter table paragraph_comments enable row level security;

-- Readers can see comments on public documents
create policy "Comments on public docs are readable"
  on paragraph_comments for select
  using (
    exists (
      select 1 from documents
      where id = document_id and content_state = 'public'
    )
  );

-- Document owners can always read comments on their docs
create policy "Owners can read all comments on their docs"
  on paragraph_comments for select
  using (
    exists (
      select 1 from documents
      where id = document_id and owner_id = auth.uid()
    )
  );

-- Authenticated users can post comments on public docs
create policy "Authenticated users can comment on public docs"
  on paragraph_comments for insert
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from documents
      where id = document_id and content_state = 'public'
    )
  );

-- Users can delete their own comments
create policy "Users can delete own comments"
  on paragraph_comments for delete
  using (auth.uid() = user_id);


-- ── Chapter polls ─────────────────────────────────────────────────────────────
-- Polls are created by document owners; readers vote once per poll.
-- `after_page_index` = 0-based index of the page after which the poll appears.

create table chapter_polls (
  id               uuid        primary key default uuid_generate_v4(),
  document_id      uuid        not null references documents(id) on delete cascade,
  question         text        not null,
  after_page_index integer     not null default 0,
  created_at       timestamptz not null default now(),
  created_by       uuid        not null references auth.users(id) on delete cascade,
  constraint chapter_polls_question_length check (char_length(question) between 1 and 300)
);

create index idx_chapter_polls_document on chapter_polls(document_id);

create table poll_options (
  id       uuid    primary key default uuid_generate_v4(),
  poll_id  uuid    not null references chapter_polls(id) on delete cascade,
  label    text    not null,
  position integer not null default 0,
  constraint poll_options_label_length check (char_length(label) between 1 and 100)
);

create table poll_votes (
  poll_id   uuid not null references chapter_polls(id)  on delete cascade,
  option_id uuid not null references poll_options(id)   on delete cascade,
  user_id   uuid not null references auth.users(id)      on delete cascade,
  primary key (poll_id, user_id)   -- one vote per user per poll
);

alter table chapter_polls  enable row level security;
alter table poll_options    enable row level security;
alter table poll_votes      enable row level security;

-- Public polls are readable by everyone
create policy "Polls on public docs are readable"
  on chapter_polls for select
  using (
    exists (
      select 1 from documents
      where id = document_id and content_state = 'public'
    )
  );

-- Owners can read their own polls regardless of content_state
create policy "Owners can read their own polls"
  on chapter_polls for select
  using (auth.uid() = created_by);

-- Only document owners can create polls on their documents
create policy "Owners can create polls"
  on chapter_polls for insert
  with check (
    auth.uid() = created_by
    and exists (
      select 1 from documents
      where id = document_id and owner_id = auth.uid()
    )
  );

-- Owners can delete their polls
create policy "Owners can delete polls"
  on chapter_polls for delete
  using (auth.uid() = created_by);

-- Options always readable
create policy "Poll options are readable"
  on poll_options for select
  using (true);

-- Options insertable only by the poll owner
create policy "Poll owners can insert options"
  on poll_options for insert
  with check (
    exists (
      select 1 from chapter_polls
      where id = poll_id and created_by = auth.uid()
    )
  );

-- Votes are readable by all (for showing aggregates)
create policy "Votes are readable"
  on poll_votes for select
  using (true);

-- Authenticated users can cast one vote per poll
create policy "Users can vote"
  on poll_votes for insert
  with check (auth.uid() = user_id);

-- Users can change their vote (delete first, then re-insert)
create policy "Users can retract their vote"
  on poll_votes for delete
  using (auth.uid() = user_id);
