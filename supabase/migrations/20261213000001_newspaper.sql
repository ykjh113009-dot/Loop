-- Stage 3: Loop Times, the student newspaper. ADDITIVE ONLY. Rollback block at the bottom.

create table public.newspaper_issues (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 3 and 100),
  publish_date date not null default current_date,
  cover_path text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.newspaper_articles (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  section text not null check (section in ('news', 'recaps', 'spotlight', 'opinion', 'sports', 'creative')),
  title_en text not null default '' check (char_length(title_en) <= 140),
  title_ar text not null default '' check (char_length(title_ar) <= 140),
  body_en text not null default '' check (char_length(body_en) <= 8000),
  body_ar text not null default '' check (char_length(body_ar) <= 8000),
  cover_path text,
  status text not null default 'draft' check (status in ('draft', 'submitted', 'in_review', 'changes_requested', 'approved', 'published')),
  editor_note text,
  issue_id uuid references public.newspaper_issues (id) on delete set null,
  published_at timestamptz,
  read_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (char_length(btrim(title_en)) > 0 or char_length(btrim(title_ar)) > 0)
);
create index newspaper_articles_issue on public.newspaper_articles (issue_id) where status = 'published';
create index newspaper_articles_author on public.newspaper_articles (author_id, created_at desc);
create index newspaper_articles_queue on public.newspaper_articles (school_id, status, created_at);

create table public.newspaper_reactions (
  article_id uuid not null references public.newspaper_articles (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  school_id uuid not null references public.schools (id) on delete cascade,
  emoji text not null check (emoji in ('heart', 'laugh', 'fire', 'clap', 'wow')),
  created_at timestamptz not null default now(),
  primary key (article_id, user_id)
);
create table public.newspaper_reads (
  article_id uuid not null references public.newspaper_articles (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (article_id, user_id)
);

-- Editors: admins, moderators and Student Council members.
create function public.is_newspaper_editor() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_active() and (public.is_staff() or public.is_council_member())
$$;

alter table public.newspaper_issues enable row level security;
alter table public.newspaper_articles enable row level security;
alter table public.newspaper_reactions enable row level security;
alter table public.newspaper_reads enable row level security;

create policy "read issues" on public.newspaper_issues for select to authenticated
  using (school_id = public.my_school_id() and public.is_reader());
create policy "read articles" on public.newspaper_articles for select to authenticated
  using (school_id = public.my_school_id() and public.is_reader()
         and (status = 'published' or author_id = auth.uid() or public.is_newspaper_editor()));
create policy "own reactions" on public.newspaper_reactions for select to authenticated
  using (user_id = auth.uid());
revoke all on table public.newspaper_issues, public.newspaper_articles, public.newspaper_reactions, public.newspaper_reads from anon, authenticated;
grant select on table public.newspaper_issues, public.newspaper_articles, public.newspaper_reactions to authenticated;

-- Cover images: private bucket; the author uploads into their own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('newspaper', 'newspaper', false, 524288, array['image/webp', 'image/jpeg'])
on conflict (id) do nothing;
create function public.newspaper_can_see_file(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.newspaper_articles a
    where a.cover_path = p_name and a.school_id = public.my_school_id()
      and (a.status = 'published' or a.author_id = auth.uid() or public.is_newspaper_editor())
  ) or exists (
    select 1 from public.newspaper_issues i where i.cover_path = p_name and i.school_id = public.my_school_id()
  ) or ((storage.foldername(p_name))[2] = auth.uid()::text)
$$;
create policy "upload newspaper covers" on storage.objects for insert to authenticated
  with check (bucket_id = 'newspaper' and public.is_active()
    and (storage.foldername(name))[1] = public.my_school_id()::text
    and ((storage.foldername(name))[2] = auth.uid()::text or (storage.foldername(name))[2] = 'issues' and public.is_newspaper_editor()));
create policy "see newspaper covers" on storage.objects for select to authenticated
  using (bucket_id = 'newspaper' and public.newspaper_can_see_file(name));
create policy "delete own newspaper covers" on storage.objects for delete to authenticated
  using (bucket_id = 'newspaper' and (storage.foldername(name))[2] = auth.uid()::text);

-- ---------- writing ----------
-- Create or change your own article. Allowed while it is a draft or an editor asked for changes. p_submit sends it to the editors.
create function public.save_article(
  p_id uuid, p_section text, p_title_en text, p_title_ar text, p_body_en text, p_body_ar text, p_cover text, p_submit boolean
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  p public.profiles;
  a public.newspaper_articles;
  v_id uuid;
  v_all text := coalesce(p_title_en, '') || ' ' || coalesce(p_title_ar, '') || ' ' || coalesce(p_body_en, '') || ' ' || coalesce(p_body_ar, '');
begin
  select * into p from public.profiles where id = v_me and deactivated_at is null and onboarded_at is not null;
  if p.id is null or not public.is_current_student(v_me) then raise exception 'Only students can write articles.'; end if;
  if p.suspended_until is not null and p.suspended_until > now() then raise exception 'Your account is suspended right now.'; end if;
  if not exists (select 1 from public.school_settings s where s.school_id = p.school_id and s.newspaper_enabled) then raise exception 'The newspaper is not open at your school yet.'; end if;
  if public.contains_blocked_word(p.school_id, v_all) then raise exception 'Please remove words that are not allowed.'; end if;
  if p_cover is not null and (split_part(p_cover, '/', 1) <> p.school_id::text or split_part(p_cover, '/', 2) <> v_me::text) then raise exception 'That image cannot be used.'; end if;
  if p_submit and char_length(btrim(coalesce(p_title_en, ''))) = 0 and char_length(btrim(coalesce(p_title_ar, ''))) = 0 then raise exception 'Give your article a title.'; end if;
  if p_submit and char_length(btrim(coalesce(p_body_en, '') || coalesce(p_body_ar, ''))) < 40 then raise exception 'Write a little more before sending it to the editors.'; end if;

  if p_id is null then
    insert into public.newspaper_articles (school_id, author_id, section, title_en, title_ar, body_en, body_ar, cover_path, status)
    values (p.school_id, v_me, p_section, coalesce(p_title_en, ''), coalesce(p_title_ar, ''), coalesce(p_body_en, ''), coalesce(p_body_ar, ''), p_cover,
            case when p_submit then 'submitted' else 'draft' end)
    returning id into v_id;
  else
    select * into a from public.newspaper_articles where id = p_id and author_id = v_me;
    if a.id is null then raise exception 'That article is not yours.'; end if;
    if a.status not in ('draft', 'changes_requested') then raise exception 'This article is with the editors, so it cannot be changed now.'; end if;
    update public.newspaper_articles set section = p_section, title_en = coalesce(p_title_en, ''), title_ar = coalesce(p_title_ar, ''),
      body_en = coalesce(p_body_en, ''), body_ar = coalesce(p_body_ar, ''), cover_path = p_cover,
      status = case when p_submit then 'submitted' else a.status end, updated_at = now()
    where id = p_id returning id into v_id;
  end if;
  if p_submit then
    insert into public.notifications (school_id, recipient_id, kind, title, body, link)
    select p.school_id, e.id, 'newspaper', 'New article to review', coalesce(nullif(p_title_en, ''), p_title_ar), '/newspaper/review'
    from public.profiles e
    where e.school_id = p.school_id and e.deactivated_at is null and e.id <> v_me
      and (e.role in ('moderator', 'admin', 'super_admin') or exists (select 1 from public.council_members c where c.profile_id = e.id and c.school_id = p.school_id));
  end if;
  return v_id;
end $$;

create function public.delete_my_article(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.newspaper_articles where id = p_id and author_id = auth.uid() and status in ('draft', 'changes_requested');
  if not found then raise exception 'Only drafts can be deleted.'; end if;
end $$;

-- ---------- editors ----------
-- action: review (start reviewing), changes (needs a note), approve, reject (back to draft with a note)
create function public.review_article(p_id uuid, p_action text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  a public.newspaper_articles;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_title text;
begin
  if not public.is_newspaper_editor() then raise exception 'Only editors can review articles.'; end if;
  select * into a from public.newspaper_articles where id = p_id and school_id = public.my_school_id();
  if a.id is null then raise exception 'Article not found.'; end if;
  if a.author_id = auth.uid() and not public.is_admin() then raise exception 'You cannot review your own article.'; end if;
  if a.status not in ('submitted', 'in_review') then raise exception 'This article is not waiting for review.'; end if;
  v_title := coalesce(nullif(a.title_en, ''), a.title_ar);
  if p_action = 'review' then
    update public.newspaper_articles set status = 'in_review', updated_at = now() where id = p_id;
  elsif p_action in ('changes', 'reject') then
    if v_note is null then raise exception 'Write a short note for the author.'; end if;
    update public.newspaper_articles set status = 'changes_requested', editor_note = v_note, updated_at = now() where id = p_id;
    perform public.notify(a.author_id, 'newspaper', 'Your article needs changes', v_title || ': ' || v_note, '/newspaper/write?id=' || a.id);
  elsif p_action = 'approve' then
    update public.newspaper_articles set status = 'approved', editor_note = v_note, updated_at = now() where id = p_id;
    perform public.notify(a.author_id, 'newspaper', 'Your article was approved', v_title || ' will appear in the next issue.', '/newspaper');
  else
    raise exception 'Unknown action.';
  end if;
  perform public.log_action(a.school_id, 'review_article', 'article', a.id, p_action);
end $$;

-- Group approved articles into an issue and publish it. Publishing is logged for Wrapped (once per article).
create function public.publish_issue(p_title text, p_date date, p_cover text, p_articles uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid := public.my_school_id();
  v_issue uuid;
  a record;
begin
  if not public.is_newspaper_editor() then raise exception 'Only editors can publish an issue.'; end if;
  if coalesce(array_length(p_articles, 1), 0) = 0 then raise exception 'Choose at least one approved article.'; end if;
  if p_cover is not null and split_part(p_cover, '/', 1) <> v_school::text then raise exception 'That image cannot be used.'; end if;
  if (select count(*) from public.newspaper_articles where id = any (p_articles) and school_id = v_school and status = 'approved') <> array_length(p_articles, 1) then
    raise exception 'Only approved articles can go into an issue.';
  end if;
  insert into public.newspaper_issues (school_id, title, publish_date, cover_path, created_by)
  values (v_school, p_title, coalesce(p_date, current_date), p_cover, auth.uid()) returning id into v_issue;
  update public.newspaper_articles set status = 'published', issue_id = v_issue, published_at = now(), updated_at = now()
  where id = any (p_articles);
  for a in select id, author_id, title_en, title_ar from public.newspaper_articles where issue_id = v_issue loop
    perform public.log_activity(a.author_id, 'article_published', a.id, 0, jsonb_build_object('issue', v_issue), now());
    perform public.notify(a.author_id, 'newspaper', 'Your article is published!', coalesce(nullif(a.title_en, ''), a.title_ar), '/newspaper/' || a.id);
  end loop;
  perform public.log_action(v_school, 'publish_issue', 'issue', v_issue, p_title);
  return v_issue;
end $$;

-- ---------- readers ----------
create function public.react_article(p_id uuid, p_emoji text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_school uuid := public.my_school_id();
  v_current text;
begin
  if p_emoji not in ('heart', 'laugh', 'fire', 'clap', 'wow') then raise exception 'Unknown reaction.'; end if;
  if not public.is_reader() or not exists (select 1 from public.newspaper_articles where id = p_id and school_id = v_school and status = 'published') then
    raise exception 'That article is not available.';
  end if;
  select emoji into v_current from public.newspaper_reactions where article_id = p_id and user_id = v_me;
  if v_current = p_emoji then
    delete from public.newspaper_reactions where article_id = p_id and user_id = v_me;
  else
    insert into public.newspaper_reactions (article_id, user_id, school_id, emoji) values (p_id, v_me, v_school, p_emoji)
    on conflict (article_id, user_id) do update set emoji = excluded.emoji, created_at = now();
  end if;
end $$;

-- Counts one read per person per article, and logs it once.
create function public.record_article_read(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
begin
  if not public.is_reader() or not exists (select 1 from public.newspaper_articles where id = p_id and school_id = public.my_school_id() and status = 'published') then return; end if;
  insert into public.newspaper_reads (article_id, user_id) values (p_id, v_me) on conflict do nothing;
  if found then
    update public.newspaper_articles set read_count = read_count + 1 where id = p_id;
    perform public.log_activity(v_me, 'article_read', p_id, 0, '{}'::jsonb, now());
  end if;
end $$;

create function public.article_reactions(p_ids uuid[]) returns table (article_id uuid, emoji text, n bigint, mine boolean)
language sql stable security definer set search_path = '' as $$
  select r.article_id, r.emoji, count(*), bool_or(r.user_id = auth.uid())
  from public.newspaper_reactions r
  where r.article_id = any (p_ids) and r.school_id = public.my_school_id()
  group by r.article_id, r.emoji
$$;

grant execute on function public.is_newspaper_editor(), public.newspaper_can_see_file(text),
  public.save_article(uuid, text, text, text, text, text, text, boolean), public.delete_my_article(uuid),
  public.review_article(uuid, text, text), public.publish_issue(text, date, text, uuid[]),
  public.react_article(uuid, text), public.record_article_read(uuid), public.article_reactions(uuid[]) to authenticated;
revoke execute on function public.is_newspaper_editor(), public.newspaper_can_see_file(text),
  public.save_article(uuid, text, text, text, text, text, text, boolean), public.delete_my_article(uuid),
  public.review_article(uuid, text, text), public.publish_issue(text, date, text, uuid[]),
  public.react_article(uuid, text), public.record_article_read(uuid), public.article_reactions(uuid[]) from anon, public;

/* ROLLBACK (articles, issues and reactions are deleted; points are untouched):
   drop function public.article_reactions(uuid[]), public.record_article_read(uuid), public.react_article(uuid, text),
     public.publish_issue(text, date, text, uuid[]), public.review_article(uuid, text, text), public.delete_my_article(uuid),
     public.save_article(uuid, text, text, text, text, text, text, boolean), public.newspaper_can_see_file(text), public.is_newspaper_editor();
   drop policy "upload newspaper covers" on storage.objects; drop policy "see newspaper covers" on storage.objects; drop policy "delete own newspaper covers" on storage.objects;
   drop table public.newspaper_reads, public.newspaper_reactions, public.newspaper_articles, public.newspaper_issues;
   delete from storage.buckets where id = 'newspaper';
*/
