-- Wrapped editions: one per school year, published by an admin. ADDITIVE ONLY. Rollback block at the bottom.

create table public.wrapped_editions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  school_year int not null check (school_year between 2020 and 2100),
  starts_on date not null,
  ends_on date not null,
  status text not null default 'draft' check (status in ('draft', 'published')),
  -- Which chapters this edition shows. A chapter with no real data for a student is skipped either way.
  chapters jsonb not null default '{"activity":true,"memories":true,"community":true,"achievements":true,"year":true}'::jsonb,
  -- Award rules: {"photographer":{"on":true,"min":15}, ...}. The metric each award counts is fixed in the app.
  awards jsonb not null default '{
    "community_builder":{"on":true,"min":20},
    "photographer":{"on":true,"min":15},
    "volunteer":{"on":true,"min":5},
    "event_enthusiast":{"on":true,"min":8},
    "academic_achiever":{"on":true,"min":5},
    "challenge_champion":{"on":true,"min":5}
  }'::jsonb,
  published_at timestamptz,
  published_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (school_id, school_year),
  check (ends_on > starts_on)
);

alter table public.wrapped_editions enable row level security;
revoke all on table public.wrapped_editions from anon, authenticated;
grant select on table public.wrapped_editions to authenticated;
-- Students see only a published edition of their own school. Admins see drafts too. Nobody writes directly.
create policy "see published or admin" on public.wrapped_editions for select to authenticated
  using (school_id = public.my_school_id() and (status = 'published' or public.is_admin()));

create function public.wrapped_save_edition(p_year int, p_starts date, p_ends date, p_chapters jsonb, p_awards jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid := public.my_school_id();
  v_id uuid;
  k text;
  v jsonb;
begin
  if not public.is_admin() then raise exception 'Only admins can change Wrapped.'; end if;
  if p_ends <= p_starts then raise exception 'The end date must be after the start date.'; end if;
  if jsonb_typeof(p_chapters) <> 'object' or jsonb_typeof(p_awards) <> 'object' then raise exception 'Invalid settings.'; end if;
  for k, v in select * from jsonb_each(p_chapters) loop
    if k not in ('activity', 'memories', 'community', 'achievements', 'year') or jsonb_typeof(v) <> 'boolean' then
      raise exception 'Invalid chapter setting.';
    end if;
  end loop;
  for k, v in select * from jsonb_each(p_awards) loop
    if k not in ('community_builder', 'photographer', 'volunteer', 'event_enthusiast', 'academic_achiever', 'challenge_champion')
       or jsonb_typeof(v) <> 'object' or jsonb_typeof(v -> 'on') <> 'boolean' or jsonb_typeof(v -> 'min') <> 'number'
       or (v ->> 'min')::numeric not between 1 and 100000 then
      raise exception 'Invalid award setting.';
    end if;
  end loop;
  insert into public.wrapped_editions (school_id, school_year, starts_on, ends_on, chapters, awards)
  values (v_school, p_year, p_starts, p_ends, p_chapters, p_awards)
  on conflict (school_id, school_year) do update
    set starts_on = excluded.starts_on, ends_on = excluded.ends_on, chapters = excluded.chapters,
        awards = excluded.awards, updated_at = now()
  returning id into v_id;
  perform public.log_action(v_school, 'wrapped_edition_saved', 'wrapped_edition', v_id, 'School year ' || p_year);
  return v_id;
end $$;
revoke execute on function public.wrapped_save_edition(int, date, date, jsonb, jsonb) from public, anon;
grant execute on function public.wrapped_save_edition(int, date, date, jsonb, jsonb) to authenticated;

create function public.wrapped_set_published(p_id uuid, p_publish boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Only admins can publish Wrapped.'; end if;
  update public.wrapped_editions
    set status = case when p_publish then 'published' else 'draft' end,
        published_at = case when p_publish then now() else null end,
        published_by = case when p_publish then auth.uid() else null end,
        updated_at = now()
    where id = p_id and school_id = public.my_school_id();
  if not found then raise exception 'Edition not found.'; end if;
  perform public.log_action(public.my_school_id(), case when p_publish then 'wrapped_published' else 'wrapped_unpublished' end,
    'wrapped_edition', p_id, '');
end $$;
revoke execute on function public.wrapped_set_published(uuid, boolean) from public, anon;
grant execute on function public.wrapped_set_published(uuid, boolean) to authenticated;

-- The signed-in student's own numbers for a period. Reads only their own rows. Nothing about anyone else.
create function public.wrapped_my_stats(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_tz text := coalesce((select timezone from public.school_settings where school_id = public.my_school_id()), 'Asia/Hebron');
  v_from timestamptz := (p_from::text || ' 00:00')::timestamp at time zone v_tz;
  v_to timestamptz := ((p_to + 1)::text || ' 00:00')::timestamp at time zone v_tz;
  r jsonb;
begin
  if v_me is null then return '{}'::jsonb; end if;
  select jsonb_build_object(
    'days_active', count(distinct (e.created_at at time zone v_tz)::date),
    'points', coalesce(sum(e.points), 0),
    'posts', count(*) filter (where e.type = 'post'),
    'comments', count(*) filter (where e.type = 'comment'),
    'poll_votes', count(*) filter (where e.type = 'poll_vote'),
    'events', count(*) filter (where e.type = 'rsvp'),
    'clubs', count(*) filter (where e.type = 'club_join'),
    'challenges', count(*) filter (where e.type = 'challenge'),
    'achievements', count(*) filter (where e.type = 'achievement'),
    'volunteer_entries', count(*) filter (where e.type = 'volunteer'),
    'volunteer_hours', coalesce(sum(case when e.type = 'volunteer' then nullif(e.metadata ->> 'hours', '')::numeric end), 0),
    'academic', count(*) filter (where e.type in ('tutoring', 'tawjihi_answer')),
    'articles_written', count(*) filter (where e.type = 'article_published'),
    'articles_read', count(*) filter (where e.type = 'article_read'),
    'activity', count(*)
  ) into r
  from public.activity_events e
  where e.user_id = v_me and e.created_at >= v_from and e.created_at < v_to;

  r := r || jsonb_build_object(
    'reactions_given', (select count(*) from public.post_reactions x where x.profile_id = v_me and x.created_at >= v_from and x.created_at < v_to),
    'resources', (select count(*) from public.library_resources l where l.submitter_id = v_me and l.deleted_at is null and l.visibility = 'visible'
                  and l.published_at >= v_from and l.published_at < v_to),
    'badges', (select count(*) from public.profile_badges b where b.profile_id = v_me and b.earned_at >= v_from and b.earned_at < v_to),
    'login_streak', coalesce((
      select max(c) from (
        select count(*) c from (
          select d, d - (row_number() over (order by d))::int as g from (
            select distinct (e.created_at at time zone v_tz)::date d from public.activity_events e
            where e.user_id = v_me and e.type = 'daily_login' and e.created_at >= v_from and e.created_at < v_to
          ) x
        ) y group by g
      ) z), 0)
  );
  return r;
end $$;
revoke execute on function public.wrapped_my_stats(date, date) from public, anon;
grant execute on function public.wrapped_my_stats(date, date) to authenticated;

-- My own Looped photos for the Memories chapter: thumbnails (kept after the full photo is deleted), best first.
create function public.wrapped_my_memories(p_from date, p_to date)
returns table (post_id uuid, thumb_path text, day date, reactions bigint)
language sql stable security definer set search_path = '' as $$
  select p.id, p.thumb_path, p.day, count(r.user_id)
  from public.looped_posts p
  left join public.looped_reactions r on r.post_id = p.id
  where p.user_id = auth.uid() and p.status = 'visible' and p.thumb_path is not null and p.day between p_from and p_to
  group by p.id
  order by count(r.user_id) desc, p.day desc
  limit 6
$$;
revoke execute on function public.wrapped_my_memories(date, date) from public, anon;
grant execute on function public.wrapped_my_memories(date, date) to authenticated;

-- ROLLBACK (run by hand if needed):
-- drop function public.wrapped_my_memories(date, date);
-- drop function public.wrapped_my_stats(date, date);
-- drop function public.wrapped_set_published(uuid, boolean);
-- drop function public.wrapped_save_edition(int, date, date, jsonb, jsonb);
-- drop table public.wrapped_editions;
