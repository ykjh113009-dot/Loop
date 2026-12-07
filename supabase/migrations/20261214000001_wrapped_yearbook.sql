-- Stages 4 and 5: Wrapped helper and the Yearbook. ADDITIVE ONLY. Rollback block at the bottom.

-- The school year runs September to August; it is named by the year it starts in.
create function public.school_year_of(p_day date) returns int
language sql immutable set search_path = '' as $$
  select case when extract(month from p_day) >= 9 then extract(year from p_day)::int else extract(year from p_day)::int - 1 end
$$;
create function public.current_school_year() returns int
language sql stable security definer set search_path = '' as $$
  select public.school_year_of((now() at time zone coalesce((select timezone from public.school_settings where school_id = public.my_school_id()), 'Asia/Hebron'))::date)
$$;

-- Wrapped: my own most-reacted Looped post in a period (reaction counts are otherwise hidden from everyone).
create function public.looped_my_top(p_from date, p_to date)
returns table (post_id uuid, thumb_path text, day date, reactions bigint, photo_kept boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.thumb_path, p.day, count(r.user_id), p.image_deleted_at is null
  from public.looped_posts p
  left join public.looped_reactions r on r.post_id = p.id
  where p.user_id = auth.uid() and p.status <> 'removed' and p.day between p_from and p_to
  group by p.id
  order by count(r.user_id) desc, p.day desc
  limit 1
$$;

-- ---------- Yearbook ----------
create table public.yearbook_pages (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  school_year int not null,
  quote text not null default '' check (char_length(quote) <= 160),
  bio text not null default '' check (char_length(bio) <= 400),
  favorite_memory text not null default '' check (char_length(favorite_memory) <= 300),
  link text not null default '' check (char_length(link) <= 200),
  status text not null default 'draft' check (status in ('draft', 'pending', 'approved', 'rejected')),
  review_note text,
  updated_at timestamptz not null default now(),
  unique (user_id, school_year)
);
create table public.yearbook_notes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  page_id uuid not null references public.yearbook_pages (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 2 and 240),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'held')),
  created_at timestamptz not null default now()
);
create index yearbook_notes_page on public.yearbook_notes (page_id, status);
-- The owner chose to show this Looped photo in their yearbook page. Removing the row removes it again.
create table public.yearbook_highlights (
  page_id uuid not null references public.yearbook_pages (id) on delete cascade,
  post_id uuid not null references public.looped_posts (id) on delete cascade,
  school_id uuid not null references public.schools (id) on delete cascade,
  consented_at timestamptz not null default now(),
  primary key (page_id, post_id)
);
create table public.yearbook_categories (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  school_year int not null,
  name text not null check (char_length(btrim(name)) between 3 and 60),
  revealed boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.yearbook_votes (
  category_id uuid not null references public.yearbook_categories (id) on delete cascade,
  voter_id uuid not null references public.profiles (id) on delete cascade,
  nominee_id uuid not null references public.profiles (id) on delete cascade,
  school_id uuid not null references public.schools (id) on delete cascade,
  primary key (category_id, voter_id)
);

alter table public.yearbook_pages enable row level security;
alter table public.yearbook_notes enable row level security;
alter table public.yearbook_highlights enable row level security;
alter table public.yearbook_categories enable row level security;
alter table public.yearbook_votes enable row level security;

create policy "read pages" on public.yearbook_pages for select to authenticated
  using (school_id = public.my_school_id() and public.is_reader() and (status = 'approved' or user_id = auth.uid() or public.is_staff()));
create policy "read notes" on public.yearbook_notes for select to authenticated
  using (school_id = public.my_school_id() and (
    (status = 'approved' and public.is_reader()) or author_id = auth.uid() or public.is_staff()
    or exists (select 1 from public.yearbook_pages p where p.id = page_id and p.user_id = auth.uid())));
create policy "read highlights" on public.yearbook_highlights for select to authenticated
  using (school_id = public.my_school_id() and exists (
    select 1 from public.yearbook_pages p where p.id = page_id and (p.status = 'approved' or p.user_id = auth.uid() or public.is_staff())));
create policy "read categories" on public.yearbook_categories for select to authenticated
  using (school_id = public.my_school_id() and public.is_reader());
create policy "own votes" on public.yearbook_votes for select to authenticated using (voter_id = auth.uid());
revoke all on table public.yearbook_pages, public.yearbook_notes, public.yearbook_highlights, public.yearbook_categories, public.yearbook_votes from anon, authenticated;
grant select on table public.yearbook_pages, public.yearbook_notes, public.yearbook_highlights, public.yearbook_categories, public.yearbook_votes to authenticated;

-- A Looped photo used in the yearbook stays visible to the school while its page is approved and it is highlighted.
create or replace function public.looped_can_see_file(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.looped_posts p
    where (p.image_path = p_name or p.thumb_path = p_name)
      and p.school_id = public.my_school_id()
      and (
        p.user_id = auth.uid() or public.is_staff()
        or (p.status = 'visible' and p.created_at > now() - interval '24 hours' and public.looped_posted_today())
        or (p.status = 'visible' and exists (
              select 1 from public.yearbook_highlights h join public.yearbook_pages y on y.id = h.page_id
              where h.post_id = p.id and y.status = 'approved'))
      )
  )
$$;

-- The owner writes their own page for the current school year and sends it for approval.
create function public.save_yearbook_page(p_quote text, p_bio text, p_memory text, p_link text, p_submit boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  p public.profiles;
  v_year int := public.current_school_year();
  v_id uuid;
  v_all text := coalesce(p_quote, '') || ' ' || coalesce(p_bio, '') || ' ' || coalesce(p_memory, '') || ' ' || coalesce(p_link, '');
begin
  select * into p from public.profiles where id = v_me and deactivated_at is null and onboarded_at is not null;
  if p.id is null or not public.is_current_student(v_me) then raise exception 'Only students have a yearbook page.'; end if;
  if not exists (select 1 from public.school_settings s where s.school_id = p.school_id and s.yearbook_enabled) then raise exception 'The yearbook is not open at your school yet.'; end if;
  if public.contains_blocked_word(p.school_id, v_all) then raise exception 'Please remove words that are not allowed.'; end if;
  if coalesce(p_link, '') <> '' and p_link !~* '^https://' then raise exception 'A link must start with https://'; end if;
  insert into public.yearbook_pages (school_id, user_id, school_year, quote, bio, favorite_memory, link, status)
  values (p.school_id, v_me, v_year, left(coalesce(p_quote, ''), 160), left(coalesce(p_bio, ''), 400), left(coalesce(p_memory, ''), 300), left(coalesce(p_link, ''), 200),
          case when p_submit then 'pending' else 'draft' end)
  on conflict (user_id, school_year) do update
    set quote = excluded.quote, bio = excluded.bio, favorite_memory = excluded.favorite_memory, link = excluded.link,
        status = case when p_submit then 'pending' else case when public.yearbook_pages.status = 'approved' then 'pending' else 'draft' end end,
        review_note = null, updated_at = now()
  returning id into v_id;
  if p_submit then
    insert into public.notifications (school_id, recipient_id, kind, title, body, link)
    select p.school_id, e.id, 'yearbook', 'Yearbook page to review', p.full_name, '/yearbook/review'
    from public.profiles e where e.school_id = p.school_id and e.deactivated_at is null and e.role in ('moderator', 'admin', 'super_admin');
  end if;
  return v_id;
end $$;

create function public.review_yearbook_page(p_page uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  y public.yearbook_pages;
begin
  if not public.is_admin() then raise exception 'Only admins approve yearbook pages.'; end if;
  select * into y from public.yearbook_pages where id = p_page and school_id = public.my_school_id();
  if y.id is null then raise exception 'Page not found.'; end if;
  if not p_approve and char_length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Write a short note for the student.'; end if;
  update public.yearbook_pages set status = case when p_approve then 'approved' else 'rejected' end, review_note = nullif(btrim(coalesce(p_note, '')), '') where id = p_page;
  perform public.notify(y.user_id, 'yearbook', case when p_approve then 'Your yearbook page is live' else 'Your yearbook page needs changes' end,
    coalesce(nullif(btrim(coalesce(p_note, '')), ''), 'Open your page to see it.'), '/yearbook/me');
  perform public.log_action(y.school_id, 'review_yearbook_page', 'yearbook_page', y.id, case when p_approve then 'approve' else 'reject' end);
end $$;

-- Highlights: only your own Looped photos, only by choice. Choosing one also keeps the photo past the 30-day clean-up.
create function public.set_yearbook_highlight(p_post uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_page uuid;
begin
  select id into v_page from public.yearbook_pages where user_id = v_me and school_year = public.current_school_year();
  if v_page is null then raise exception 'Save your page first.'; end if;
  if p_on then
    if not exists (select 1 from public.looped_posts where id = p_post and user_id = v_me and status = 'visible' and image_deleted_at is null) then
      raise exception 'That photo cannot be used.';
    end if;
    insert into public.yearbook_highlights (page_id, post_id, school_id) select v_page, p_post, school_id from public.looped_posts where id = p_post on conflict do nothing;
    update public.looped_posts set preserved = true where id = p_post;
  else
    delete from public.yearbook_highlights where page_id = v_page and post_id = p_post;
  end if;
end $$;

-- Sign my yearbook: a short note that only appears after the page owner approves it.
create function public.leave_yearbook_note(p_page uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  y public.yearbook_pages;
begin
  select * into y from public.yearbook_pages where id = p_page and school_id = public.my_school_id() and status = 'approved';
  if y.id is null then raise exception 'That page is not available.'; end if;
  if y.user_id = v_me then raise exception 'You cannot sign your own yearbook.'; end if;
  if not public.is_current_student(v_me) or not public.is_active() then raise exception 'Only students can leave notes.'; end if;
  if public.contains_blocked_word(y.school_id, p_body) then raise exception 'Please remove words that are not allowed.'; end if;
  if (select count(*) from public.yearbook_notes where page_id = p_page and author_id = v_me) >= 2 then raise exception 'You already left notes on this page.'; end if;
  insert into public.yearbook_notes (school_id, page_id, author_id, body) values (y.school_id, p_page, v_me, btrim(p_body));
  perform public.notify(y.user_id, 'yearbook', 'A classmate signed your yearbook', 'Approve it to show it on your page.', '/yearbook/me');
end $$;

-- The page owner approves or declines each note.
create function public.decide_yearbook_note(p_note uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.yearbook_notes n set status = case when p_approve then 'approved' else 'rejected' end
  where n.id = p_note and n.status in ('pending', 'approved') and exists (select 1 from public.yearbook_pages y where y.id = n.page_id and y.user_id = auth.uid());
  if not found then raise exception 'Note not found.'; end if;
end $$;

-- Anyone who can read the page can report a note: it is hidden at once and moderators decide.
create function public.report_yearbook_note(p_note uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.yearbook_notes n set status = 'held'
  where n.id = p_note and n.school_id = public.my_school_id() and n.status = 'approved' and public.is_reader();
  if not found then raise exception 'Note not found.'; end if;
  insert into public.notifications (school_id, recipient_id, kind, title, body, link)
  select public.my_school_id(), e.id, 'yearbook', 'A yearbook note was reported', 'Please review it.', '/yearbook/review'
  from public.profiles e where e.school_id = public.my_school_id() and e.deactivated_at is null and e.role in ('moderator', 'admin', 'super_admin');
end $$;
create function public.decide_held_note(p_note uuid, p_restore boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'Only moderators can do this.'; end if;
  update public.yearbook_notes set status = case when p_restore then 'approved' else 'rejected' end
  where id = p_note and school_id = public.my_school_id() and status = 'held';
  if not found then raise exception 'Note not found.'; end if;
end $$;

-- Superlatives: admins make the categories; everyone votes once per category; results show only after the reveal.
create function public.add_yearbook_category(p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Only admins can add categories.'; end if;
  insert into public.yearbook_categories (school_id, school_year, name) values (public.my_school_id(), public.current_school_year(), btrim(p_name));
end $$;
create function public.reveal_yearbook_category(p_category uuid, p_revealed boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Only admins can reveal results.'; end if;
  update public.yearbook_categories set revealed = p_revealed where id = p_category and school_id = public.my_school_id();
end $$;
create function public.vote_yearbook(p_category uuid, p_nominee uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
begin
  if not public.is_current_student(v_me) or not public.is_active() then raise exception 'Only students can vote.'; end if;
  if not exists (select 1 from public.yearbook_categories where id = p_category and school_id = public.my_school_id() and not revealed and school_year = public.current_school_year()) then raise exception 'Voting is closed.'; end if;
  if not exists (select 1 from public.profiles where id = p_nominee and school_id = public.my_school_id() and deactivated_at is null and alumni_year is null) then raise exception 'Choose a classmate.'; end if;
  insert into public.yearbook_votes (category_id, voter_id, nominee_id, school_id) values (p_category, v_me, p_nominee, public.my_school_id())
  on conflict (category_id, voter_id) do update set nominee_id = excluded.nominee_id;
end $$;
-- Top three per revealed category. Only called results, never who voted for whom.
create function public.yearbook_results(p_year int) returns table (category_id uuid, name text, nominee_id uuid, full_name text, avatar text, votes bigint, place int)
language sql stable security definer set search_path = '' as $$
  select x.category_id, x.name, x.nominee_id, x.full_name, x.avatar, x.votes, x.place from (
    select c.id as category_id, c.name, v.nominee_id, p.full_name, p.avatar, count(*) as votes,
           row_number() over (partition by c.id order by count(*) desc, p.full_name)::int as place
    from public.yearbook_categories c
    join public.yearbook_votes v on v.category_id = c.id
    join public.profiles p on p.id = v.nominee_id
    where c.school_id = public.my_school_id() and c.school_year = p_year and c.revealed and public.is_reader()
    group by c.id, c.name, v.nominee_id, p.full_name, p.avatar
  ) x where x.place <= 3
$$;

grant execute on function public.school_year_of(date), public.current_school_year(), public.looped_my_top(date, date),
  public.save_yearbook_page(text, text, text, text, boolean), public.review_yearbook_page(uuid, boolean, text),
  public.set_yearbook_highlight(uuid, boolean), public.leave_yearbook_note(uuid, text), public.decide_yearbook_note(uuid, boolean),
  public.report_yearbook_note(uuid), public.decide_held_note(uuid, boolean), public.add_yearbook_category(text),
  public.reveal_yearbook_category(uuid, boolean), public.vote_yearbook(uuid, uuid), public.yearbook_results(int) to authenticated;
revoke execute on function public.school_year_of(date), public.current_school_year(), public.looped_my_top(date, date),
  public.save_yearbook_page(text, text, text, text, boolean), public.review_yearbook_page(uuid, boolean, text),
  public.set_yearbook_highlight(uuid, boolean), public.leave_yearbook_note(uuid, text), public.decide_yearbook_note(uuid, boolean),
  public.report_yearbook_note(uuid), public.decide_held_note(uuid, boolean), public.add_yearbook_category(text),
  public.reveal_yearbook_category(uuid, boolean), public.vote_yearbook(uuid, uuid), public.yearbook_results(int) from anon, public;

/* ROLLBACK (yearbook content is deleted; restore looped_can_see_file from migration 20261212000001):
   drop function public.yearbook_results(int), public.vote_yearbook(uuid, uuid), public.reveal_yearbook_category(uuid, boolean), public.add_yearbook_category(text),
     public.decide_held_note(uuid, boolean), public.report_yearbook_note(uuid), public.decide_yearbook_note(uuid, boolean), public.leave_yearbook_note(uuid, text),
     public.set_yearbook_highlight(uuid, boolean), public.review_yearbook_page(uuid, boolean, text), public.save_yearbook_page(text, text, text, text, boolean),
     public.looped_my_top(date, date), public.current_school_year(), public.school_year_of(date);
   drop table public.yearbook_votes, public.yearbook_categories, public.yearbook_highlights, public.yearbook_notes, public.yearbook_pages;
*/
