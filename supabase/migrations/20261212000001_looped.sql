-- =============================================================================
-- School Life, Stage 2: Looped (one photo a day, school-only).
-- ADDITIVE ONLY, and reversible: see the ROLLBACK block at the bottom.
-- Nothing is visible to students until a Super Admin switches Looped on for the school
-- (school_settings.looped_enabled) AND the app marks the feature as built.
-- =============================================================================

-- ---------- the day's prompt, set ahead of time by admins or Student Council ----------
create table public.looped_prompts (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  prompt_date date not null,
  prompt text not null check (char_length(btrim(prompt)) between 3 and 140),
  -- Optional: a themed day that points at an existing challenge.
  challenge_id uuid references public.challenges (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (school_id, prompt_date)
);

-- The random time Looped opens on a day, and whether the notification went out.
create table public.looped_days (
  school_id uuid not null references public.schools (id) on delete cascade,
  day date not null,
  notify_at timestamptz not null,
  sent_at timestamptz,
  primary key (school_id, day)
);

create table public.looped_posts (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  prompt_id uuid not null references public.looped_prompts (id),
  caption text not null default '' check (char_length(caption) <= 140),
  image_path text not null,
  thumb_path text not null,
  -- held = waiting for a moderator; removed = hidden or deleted by its author (the row stays, so a day cannot be re-posted).
  status text not null default 'visible' check (status in ('visible', 'held', 'removed')),
  timing text not null check (timing in ('on_time', 'late')),
  -- The student chose to keep this memory past the 30-day clean-up.
  preserved boolean not null default false,
  image_deleted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, day)
);
create index looped_posts_feed on public.looped_posts (school_id, created_at desc) where status = 'visible';
create index looped_posts_user on public.looped_posts (user_id, created_at desc);
create index looped_posts_purge on public.looped_posts (created_at) where image_deleted_at is null;

create table public.looped_reactions (
  post_id uuid not null references public.looped_posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  school_id uuid not null references public.schools (id) on delete cascade,
  emoji text not null check (emoji in ('heart', 'laugh', 'fire', 'clap', 'wow')),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

-- ---------- who may do what ----------
alter table public.looped_prompts enable row level security;
alter table public.looped_days enable row level security;
alter table public.looped_posts enable row level security;
alter table public.looped_reactions enable row level security;

create policy "see school prompts" on public.looped_prompts for select to authenticated
  using (school_id = public.my_school_id() and public.is_reader());
create policy "admins and council add prompts" on public.looped_prompts for insert to authenticated
  with check (school_id = public.my_school_id() and (public.is_admin() or public.is_council_member()) and created_by = auth.uid());
create policy "admins and council change prompts" on public.looped_prompts for update to authenticated
  using (school_id = public.my_school_id() and (public.is_admin() or public.is_council_member()))
  with check (school_id = public.my_school_id());
create policy "admins and council remove prompts" on public.looped_prompts for delete to authenticated
  using (school_id = public.my_school_id() and (public.is_admin() or public.is_council_member()));
revoke all on table public.looped_prompts from anon, authenticated;
grant select, insert, update (prompt, challenge_id), delete on table public.looped_prompts to authenticated;

-- A prompt cannot be changed or removed once anyone has posted to it.
create function public.looped_prompt_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.looped_posts where prompt_id = old.id) then
    raise exception 'Students already posted to this prompt, so it cannot be changed.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger looped_prompt_guard before update or delete on public.looped_prompts
  for each row execute function public.looped_prompt_guard();

-- Days are written only by the scheduled job; people can read their school's.
create policy "see school days" on public.looped_days for select to authenticated
  using (school_id = public.my_school_id() and public.is_reader());
revoke all on table public.looped_days from anon, authenticated;
grant select on table public.looped_days to authenticated;

-- Posts: authors read their own history, staff read the school's (for moderation). Everyone else reads through looped_feed().
create policy "own looped posts" on public.looped_posts for select to authenticated
  using (user_id = auth.uid() and school_id = public.my_school_id());
create policy "staff see looped posts" on public.looped_posts for select to authenticated
  using (school_id = public.my_school_id() and public.is_staff());
revoke all on table public.looped_posts from anon, authenticated;
grant select on table public.looped_posts to authenticated;

create policy "own reactions" on public.looped_reactions for select to authenticated
  using (user_id = auth.uid() and school_id = public.my_school_id());
revoke all on table public.looped_reactions from anon, authenticated;
grant select on table public.looped_reactions to authenticated;

-- ---------- photos: a private bucket; the database decides who gets a link ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('looped', 'looped', false, 262144, array['image/webp', 'image/jpeg'])
on conflict (id) do nothing;

-- Today in the school's own timezone.
create function public.looped_today(p_school uuid) returns date
language sql stable security definer set search_path = '' as $$
  select (now() at time zone coalesce((select timezone from public.school_settings where school_id = p_school), 'Asia/Hebron'))::date
$$;

create function public.looped_posted_today() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.looped_posts p
    where p.user_id = auth.uid() and p.status <> 'removed' and p.day = public.looped_today(p.school_id)
  )
$$;

-- Who may open a photo: its author, staff, and (a visible post, in the first 24 hours) classmates who already posted today.
create function public.looped_can_see_file(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.looped_posts p
    where (p.image_path = p_name or p.thumb_path = p_name)
      and p.school_id = public.my_school_id()
      and (
        p.user_id = auth.uid() or public.is_staff()
        or (p.status = 'visible' and p.created_at > now() - interval '24 hours' and public.looped_posted_today())
      )
  )
$$;

create policy "upload own looped photos" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'looped' and public.is_active()
    and (storage.foldername(name))[1] = public.my_school_id()::text
    and (storage.foldername(name))[2] = auth.uid()::text
  );
create policy "see allowed looped photos" on storage.objects for select to authenticated
  using (bucket_id = 'looped' and public.looped_can_see_file(name));
create policy "delete own looped photos" on storage.objects for delete to authenticated
  using (bucket_id = 'looped' and (storage.foldername(name))[2] = auth.uid()::text);

-- ---------- points rules (admins change these later in Admin, then Points) ----------
insert into public.point_rule_defaults (reason, label, points, daily_limit, weekly_limit, requires_verification, sort) values
  ('looped_ontime', 'Looped post (on time)', 3, null, null, false, 150),
  ('looped_late', 'Looped post (late)', 2, null, null, false, 151),
  ('looped_streak7', 'Looped 7-day streak bonus', 10, null, 1, false, 152),
  ('looped_streak30', 'Looped 30-day streak bonus', 10, null, 1, false, 153)
on conflict (reason) do nothing;

-- ---------- streaks: counted over days that HAD a prompt ----------
-- Days with no prompt neither add to nor break a streak. Today only breaks it once today has ended without a post.
create function public.looped_streak(p_user uuid) returns int
language plpgsql stable security definer set search_path = '' as $$
declare
  v_school uuid;
  v_today date;
  v_n int;
begin
  if p_user is distinct from auth.uid() and not coalesce(public.is_staff(), false) and auth.uid() is not null then
    raise exception 'You can only see your own streak.';
  end if;
  select school_id into v_school from public.profiles where id = p_user;
  if v_school is null then return 0; end if;
  v_today := public.looped_today(v_school);
  select count(*)::int into v_n from (
    select m.posted,
           sum(case when not m.posted and not (m.rn = 1 and m.d = v_today) then 1 else 0 end) over (order by m.rn) as breaks
    from (
      select d.prompt_date as d, row_number() over (order by d.prompt_date desc) as rn,
             exists (select 1 from public.looped_posts p where p.user_id = p_user and p.day = d.prompt_date and p.status <> 'removed') as posted
      from public.looped_prompts d
      where d.school_id = v_school and d.prompt_date <= v_today
    ) m
  ) x where x.breaks = 0 and x.posted;
  return coalesce(v_n, 0);
end $$;

-- ---------- points and the activity log for a published post (also run when a moderator approves a held one) ----------
create function public.looped_award(p_post uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  lp public.looped_posts;
  v_streak int;
begin
  select * into lp from public.looped_posts where id = p_post and status = 'visible';
  if lp.id is null then return; end if;
  v_streak := public.looped_streak(lp.user_id);
  -- One award per post: the ledger is unique per student, reason and post, and a student can post once a day.
  -- (No daily limit rule here: a 24-hour limit would wrongly block someone posting at 15:30 after posting at 18:00 yesterday.)
  perform public.award_points(lp.user_id, public.points_for(lp.user_id, case when lp.timing = 'on_time' then 'looped_ontime' else 'looped_late' end),
    case when lp.timing = 'on_time' then 'looped_ontime' else 'looped_late' end, lp.id, lp.created_at);
  if v_streak = 7 then
    perform public.award_points(lp.user_id, public.points_for(lp.user_id, 'looped_streak7'), 'looped_streak7', lp.id, lp.created_at);
  elsif v_streak = 30 then
    perform public.award_points(lp.user_id, public.points_for(lp.user_id, 'looped_streak30'), 'looped_streak30', lp.id, lp.created_at);
  end if;
  perform public.log_activity(lp.user_id, 'looped_post', lp.id, 0,
    jsonb_build_object('day', lp.day, 'timing', lp.timing, 'streak', v_streak), lp.created_at);
end $$;

-- ---------- posting ----------
create function public.post_looped(p_image text, p_thumb text, p_caption text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  p public.profiles;
  v_tz text;
  v_day date;
  v_prompt public.looped_prompts;
  v_notify timestamptz;
  v_caption text := left(btrim(coalesce(p_caption, '')), 140);
  v_prior int;
  v_status text := 'visible';
  v_why text;
  v_id uuid;
  v_timing text;
begin
  select * into p from public.profiles where id = v_me and deactivated_at is null and onboarded_at is not null;
  if p.id is null or not public.is_current_student(v_me) then raise exception 'Only students can post to Looped.'; end if;
  if p.suspended_until is not null and p.suspended_until > now() then raise exception 'Your account is suspended, so you cannot post right now.'; end if;
  select s.timezone into v_tz from public.school_settings s where s.school_id = p.school_id and s.looped_enabled;
  if v_tz is null then raise exception 'Looped is not turned on for your school.'; end if;

  v_day := (now() at time zone v_tz)::date;
  select * into v_prompt from public.looped_prompts where school_id = p.school_id and prompt_date = v_day;
  if v_prompt.id is null then raise exception 'There is no Looped today.'; end if;
  select notify_at into v_notify from public.looped_days where school_id = p.school_id and day = v_day;
  if v_notify is null or now() < v_notify then raise exception 'Looped is not open yet. Wait for the notification.'; end if;

  -- The photos must be in the student's own folder.
  if split_part(p_image, '/', 1) <> p.school_id::text or split_part(p_image, '/', 2) <> v_me::text
     or split_part(p_thumb, '/', 1) <> p.school_id::text or split_part(p_thumb, '/', 2) <> v_me::text then
    raise exception 'That photo cannot be used.';
  end if;
  if exists (select 1 from public.looped_posts where user_id = v_me and day = v_day) then
    raise exception 'You already posted today.';
  end if;

  v_timing := case when now() <= v_notify + interval '2 hours' then 'on_time' else 'late' end;
  select count(*) into v_prior from public.looped_posts where user_id = v_me;
  if public.contains_blocked_word(p.school_id, v_caption) then
    v_status := 'held'; v_why := 'The caption has a word that is not allowed.';
  elsif v_prior < 3 then
    v_status := 'held'; v_why := 'One of this student''s first three Looped posts: a moderator checks it first.';
  end if;

  begin
    insert into public.looped_posts (school_id, user_id, day, prompt_id, caption, image_path, thumb_path, status, timing)
    values (p.school_id, v_me, v_day, v_prompt.id, v_caption, p_image, p_thumb, v_status, v_timing)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'You already posted today.';
  end;

  if v_status = 'held' then
    insert into public.reports (school_id, target_type, target_id, target_author_id, reason, details, snapshot)
    values (p.school_id, 'looped_post', v_id, v_me, case when v_why like 'The caption%' then 'filter' else 'other' end, v_why,
            coalesce(nullif(v_caption, ''), '(no caption)') || ' [photo attached]');
  else
    perform public.looped_award(v_id);
  end if;
  return jsonb_build_object('id', v_id, 'status', v_status, 'timing', v_timing);
end $$;

-- ---------- today's state, the gated feed, reactions ----------
create function public.looped_state() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  p public.profiles;
  s public.school_settings;
  v_day date;
  v_prompt public.looped_prompts;
  v_notify timestamptz;
  v_mine public.looped_posts;
begin
  select * into p from public.profiles where id = v_me and deactivated_at is null;
  select * into s from public.school_settings where school_id = p.school_id;
  if p.id is null or s.school_id is null or not s.looped_enabled then return jsonb_build_object('enabled', false); end if;
  v_day := (now() at time zone s.timezone)::date;
  select * into v_prompt from public.looped_prompts where school_id = p.school_id and prompt_date = v_day;
  select notify_at into v_notify from public.looped_days where school_id = p.school_id and day = v_day;
  select * into v_mine from public.looped_posts where user_id = v_me and day = v_day;
  return jsonb_build_object(
    'enabled', true,
    'day', v_day,
    'has_prompt', v_prompt.id is not null,
    'prompt', v_prompt.prompt,
    'challenge_id', v_prompt.challenge_id,
    'notify_at', v_notify,
    'open', v_notify is not null and now() >= v_notify,
    'ends_at', ((v_day + 1)::timestamp at time zone s.timezone),
    'posted', v_mine.id is not null and v_mine.status <> 'removed',
    'my_post', case when v_mine.id is null then null else jsonb_build_object(
      'id', v_mine.id, 'status', v_mine.status, 'timing', v_mine.timing, 'caption', v_mine.caption,
      'thumb_path', v_mine.thumb_path, 'image_path', v_mine.image_path) end,
    'streak', public.looped_streak(v_me),
    'window_start', s.looped_window_start, 'window_end', s.looped_window_end,
    'houses', s.houses_enabled
  );
end $$;

create function public.looped_feed(p_scope text default 'all', p_before timestamptz default null, p_limit int default 20)
returns table (
  id uuid, user_id uuid, full_name text, avatar text, grade int, section text, house_name text,
  image_path text, thumb_path text, caption text, timing text, created_at timestamptz,
  reactions jsonb, my_reaction text, mine boolean
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_school uuid := public.my_school_id();
  v_grade int;
  v_house uuid := public.my_house();
begin
  if v_school is null or not public.is_reader() then return; end if;
  if not exists (select 1 from public.school_settings s where s.school_id = v_school and s.looped_enabled) then return; end if;
  -- The gate: nothing is shown until you have posted today.
  if not public.looped_posted_today() then return; end if;
  select pr.grade into v_grade from public.profiles pr where pr.id = v_me;
  return query
  select p.id, p.user_id, pr.full_name, pr.avatar, pr.grade, pr.section, h.name,
         p.image_path, p.thumb_path, p.caption, p.timing, p.created_at,
         coalesce((select jsonb_object_agg(x.emoji, x.n) from (select r.emoji, count(*) as n from public.looped_reactions r where r.post_id = p.id group by r.emoji) x), '{}'::jsonb),
         (select r.emoji from public.looped_reactions r where r.post_id = p.id and r.user_id = v_me),
         p.user_id = v_me
  from public.looped_posts p
  join public.profiles pr on pr.id = p.user_id
  left join public.house_classes hc on hc.school_id = pr.school_id and hc.grade = pr.grade and hc.section = pr.section
  left join public.houses h on h.id = hc.house_id
  where p.school_id = v_school and p.status = 'visible'
    and p.created_at > now() - interval '24 hours'
    and (p_before is null or p.created_at < p_before)
    and not exists (select 1 from public.blocks b where (b.blocker_id = v_me and b.blocked_id = p.user_id) or (b.blocker_id = p.user_id and b.blocked_id = v_me))
    and case p_scope
          when 'house' then v_house is not null and hc.house_id = v_house
          when 'grade' then pr.grade = v_grade
          else true end
  order by p.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
end $$;

-- Tap a reaction to set it; tap the same one again to take it back. No points, so nothing to farm.
create function public.react_looped(p_post uuid, p_emoji text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_school uuid := public.my_school_id();
  v_current text;
begin
  if p_emoji not in ('heart', 'laugh', 'fire', 'clap', 'wow') then raise exception 'Unknown reaction.'; end if;
  if not public.looped_posted_today() then raise exception 'Post your Loop first to see and react to others.'; end if;
  if not exists (select 1 from public.looped_posts p where p.id = p_post and p.school_id = v_school and p.status = 'visible'
                   and p.created_at > now() - interval '24 hours'
                   and not exists (select 1 from public.blocks b where (b.blocker_id = v_me and b.blocked_id = p.user_id) or (b.blocker_id = p.user_id and b.blocked_id = v_me))) then
    raise exception 'That post is no longer available.';
  end if;
  select emoji into v_current from public.looped_reactions where post_id = p_post and user_id = v_me;
  if v_current = p_emoji then
    delete from public.looped_reactions where post_id = p_post and user_id = v_me;
  else
    insert into public.looped_reactions (post_id, user_id, school_id, emoji) values (p_post, v_me, v_school, p_emoji)
    on conflict (post_id, user_id) do update set emoji = excluded.emoji, created_at = now();
  end if;
end $$;

-- ---------- author and moderator controls ----------
-- The author "deletes" their post: it disappears everywhere and its photos go, but the day stays used (no re-posting for points).
create function public.delete_my_looped_post(p_post uuid) returns table (image_path text, thumb_path text)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  update public.looped_posts p set status = 'removed', image_deleted_at = coalesce(p.image_deleted_at, now())
  where p.id = p_post and p.user_id = auth.uid()
  returning p.image_path, p.thumb_path;
end $$;

create function public.set_looped_preserved(p_post uuid, p_keep boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.looped_posts set preserved = coalesce(p_keep, false)
  where id = p_post and user_id = auth.uid() and image_deleted_at is null and status <> 'removed';
  if not found then raise exception 'That photo can no longer be kept.'; end if;
end $$;

create function public.hide_looped_post(p_post uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  lp public.looped_posts;
  v_reason text := left(btrim(coalesce(p_reason, '')), 300);
begin
  if not public.is_staff() then raise exception 'Only moderators can hide posts.'; end if;
  if char_length(v_reason) < 3 then raise exception 'Write a short reason (the student is told).'; end if;
  update public.looped_posts set status = 'removed'
  where id = p_post and school_id = public.my_school_id() and status <> 'removed'
  returning * into lp;
  if lp.id is null then raise exception 'That post no longer exists.'; end if;
  update public.reports set status = 'resolved', resolution = 'Hidden: ' || v_reason, resolved_by = auth.uid(), resolved_at = now()
  where target_type = 'looped_post' and target_id = p_post and status = 'open';
  perform public.log_action(lp.school_id, 'hide_looped_post', 'looped_post', lp.id, v_reason);
  perform public.notify(lp.user_id, 'content_removed', 'Your Looped post was removed', v_reason, '/looped');
end $$;

-- ---------- clean-up of old photos (the file removal itself happens in the app, through the Storage API) ----------
create function public.looped_expired(p_limit int default 200) returns table (id uuid, image_path text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.image_path from public.looped_posts p
  where p.image_deleted_at is null and p.created_at < now() - interval '30 days' and (not p.preserved or p.status = 'removed')
  order by p.created_at limit least(greatest(coalesce(p_limit, 200), 1), 500)
$$;
create function public.looped_mark_purged(p_ids uuid[]) returns void
language sql security definer set search_path = '' as $$
  update public.looped_posts set image_deleted_at = now() where id = any (p_ids) and image_deleted_at is null
$$;

-- ---------- the scheduled job: choose today's random time, then notify once ----------
create function public.looped_tick() returns void
language plpgsql security definer set search_path = '' as $$
declare
  s record;
  v_day date;
  v_prompt public.looped_prompts;
  v_local timestamp;
  v_at timestamptz;
  v_claimed int;
begin
  for s in select school_id, timezone, looped_window_start, looped_window_end from public.school_settings where looped_enabled loop
    v_day := (now() at time zone s.timezone)::date;
    select * into v_prompt from public.looped_prompts where school_id = s.school_id and prompt_date = v_day;
    if v_prompt.id is null then continue; end if;   -- no prompt, no Looped today

    if not exists (select 1 from public.looped_days where school_id = s.school_id and day = v_day) then
      v_local := v_day + s.looped_window_start + (random() * (s.looped_window_end - s.looped_window_start));
      v_at := greatest(v_local at time zone s.timezone, now());  -- never in the past
      insert into public.looped_days (school_id, day, notify_at) values (s.school_id, v_day, v_at) on conflict do nothing;
    end if;

    -- Claim the notification exactly once, then tell every student.
    update public.looped_days set sent_at = now()
    where school_id = s.school_id and day = v_day and sent_at is null and notify_at <= now()
    returning 1 into v_claimed;
    if found then
      insert into public.notifications (school_id, recipient_id, kind, title, body, link)
      select s.school_id, p.id, 'looped', 'Time to Loop!', v_prompt.prompt, '/looped'
      from public.profiles p
      where p.school_id = s.school_id and p.deactivated_at is null and p.onboarded_at is not null
        and p.alumni_year is null and p.role <> 'counselor';
    end if;
  end loop;
end $$;

-- ---------- reports: a new kind of thing that can be reported ----------
alter table public.reports drop constraint reports_target_type_check;
alter table public.reports add constraint reports_target_type_check
  check (target_type in ('post', 'message', 'profile', 'club', 'event', 'listing', 'question', 'answer', 'comment', 'group', 'challenge', 'looped_post'));

create or replace function public.reports_before_insert()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare
  v_school uuid;
  v_kind text;
  v_conversation uuid;
begin
  if new.reporter_id is null then
    return new; -- created by the filter
  end if;

  if new.reason = 'filter' then
    raise exception 'Invalid reason';
  end if;

  new.school_id := public.my_school_id();
  new.status := 'open';
  new.admin_only := false;

  if new.target_type = 'post' then
    select school_id, author_id,
           body || case when image_path is not null then ' [photo attached]' else '' end
      into v_school, new.target_author_id, new.snapshot
    from public.posts where id = new.target_id;
  elsif new.target_type = 'message' then
    select m.school_id, m.sender_id, m.body, c.kind, c.id
      into v_school, new.target_author_id, new.snapshot, v_kind, v_conversation
    from public.messages m join public.conversations c on c.id = m.conversation_id
    where m.id = new.target_id;
    if not public.is_conversation_member(v_conversation) then
      raise exception 'You can only report messages in your own chats.';
    end if;
    new.admin_only := v_kind = 'direct';
  elsif new.target_type = 'profile' then
    select school_id, id, full_name || ': ' || bio
      into v_school, new.target_author_id, new.snapshot
    from public.profiles where id = new.target_id;
  elsif new.target_type = 'club' then
    select school_id, requested_by, name || ': ' || description
      into v_school, new.target_author_id, new.snapshot
    from public.clubs where id = new.target_id;
  elsif new.target_type = 'event' then
    select school_id, created_by, title || ': ' || description
      into v_school, new.target_author_id, new.snapshot
    from public.events where id = new.target_id;
  elsif new.target_type = 'question' then
    select school_id, author_id, title || ': ' || body
      into v_school, new.target_author_id, new.snapshot
    from public.tawjihi_questions where id = new.target_id;
  elsif new.target_type = 'group' then
    select school_id, created_by, name || ': ' || description
      into v_school, new.target_author_id, new.snapshot
    from public.groups where id = new.target_id;
  elsif new.target_type = 'challenge' then
    select school_id, created_by, title || ': ' || description
      into v_school, new.target_author_id, new.snapshot
    from public.challenges where id = new.target_id;
  elsif new.target_type = 'comment' then
    select school_id, author_id, body
      into v_school, new.target_author_id, new.snapshot
    from public.post_comments where id = new.target_id;
  elsif new.target_type = 'answer' then
    select school_id, author_id, body
      into v_school, new.target_author_id, new.snapshot
    from public.tawjihi_answers where id = new.target_id;
  elsif new.target_type = 'looped_post' then
    -- Only someone who can see the post (they posted today) can report it.
    if not public.looped_posted_today() then
      raise exception 'Could not find what you are reporting.';
    end if;
    select school_id, user_id, coalesce(nullif(caption, ''), '(no caption)') || ' [photo attached]'
      into v_school, new.target_author_id, new.snapshot
    from public.looped_posts where id = new.target_id and status <> 'removed';
  end if;

  if v_school is null or v_school <> new.school_id then
    raise exception 'Could not find what you are reporting.';
  end if;
  if new.target_author_id = auth.uid() then
    raise exception 'You cannot report yourself.';
  end if;
  return new;
end;
$function$;

create or replace function public.reports_after_insert()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare
  v_count int;
begin
  if new.reporter_id is null then
    return new;
  end if;

  select count(distinct reporter_id) into v_count from public.reports
  where target_type = new.target_type and target_id = new.target_id and status = 'open';

  if v_count >= 3 then
    if new.target_type = 'post' then
      update public.posts set status = 'held' where id = new.target_id and status = 'visible';
    elsif new.target_type = 'message' then
      update public.messages set status = 'held' where id = new.target_id and status = 'visible';
    elsif new.target_type = 'question' then
      update public.tawjihi_questions set status = 'held' where id = new.target_id and status = 'visible';
    elsif new.target_type = 'answer' then
      update public.tawjihi_answers set status = 'held' where id = new.target_id and status = 'visible';
    elsif new.target_type = 'looped_post' then
      update public.looped_posts set status = 'held' where id = new.target_id and status = 'visible';
    end if;
  end if;

  if new.reason = 'self_harm' then
    insert into public.notifications (school_id, recipient_id, kind, title, body, link)
    select new.school_id, p.id, 'urgent_report', '⚠️ Urgent report: a student may need help',
           'Please review this report as soon as possible.', '/moderation'
    from public.profiles p
    where p.school_id = new.school_id and p.role = 'admin' and p.deactivated_at is null;

    insert into public.notifications (school_id, recipient_id, kind, title, body, link)
    select new.school_id, p.id, 'urgent_report', '⚠️ A student may need help',
           'A student reported that someone may need help. Please check with the school admins today.', null
    from public.profiles p
    where p.school_id = new.school_id and p.role = 'counselor' and p.deactivated_at is null;
  end if;
  return new;
end;
$function$;

create or replace function public.moderate_report(p_report uuid, p_action text, p_note text)
returns void language plpgsql security definer set search_path to '' as $function$
declare
  r public.reports;
  v_note text := nullif(btrim(p_note), '');
begin
  if not public.is_staff() then
    raise exception 'Only moderators can review reports.';
  end if;
  if p_action not in ('dismiss', 'remove') then
    raise exception 'Unknown action';
  end if;
  select * into r from public.reports
  where id = p_report and school_id = public.my_school_id() and status = 'open';
  if r.id is null then
    raise exception 'Report not found or already handled.';
  end if;
  if r.admin_only and not public.is_admin() then
    raise exception 'Only admins can review reports about private messages.';
  end if;

  if p_action = 'remove' then
    if r.target_type = 'post' then
      update public.posts set status = 'removed' where id = r.target_id;
    elsif r.target_type = 'comment' then
      update public.post_comments set status = 'removed' where id = r.target_id and status = 'visible';
      if found then
        update public.posts set comment_count = greatest(comment_count - 1, 0)
        where id = (select post_id from public.post_comments where id = r.target_id);
      else
        update public.post_comments set status = 'removed' where id = r.target_id;
      end if;
    elsif r.target_type = 'message' then
      update public.messages set status = 'removed' where id = r.target_id;
    elsif r.target_type = 'challenge' then
      update public.challenges set status = 'cancelled', updated_at = now()
      where id = r.target_id and status in ('pending', 'approved');
    elsif r.target_type = 'group' then
      update public.groups set status = 'archived' where id = r.target_id;
    elsif r.target_type = 'club' then
      update public.clubs set status = 'archived' where id = r.target_id;
    elsif r.target_type = 'event' then
      update public.events set status = 'cancelled' where id = r.target_id and status in ('pending', 'approved');
    elsif r.target_type = 'question' then
      update public.tawjihi_questions set status = 'removed' where id = r.target_id;
    elsif r.target_type = 'answer' then
      update public.tawjihi_answers set status = 'removed' where id = r.target_id;
    elsif r.target_type = 'looped_post' then
      update public.looped_posts set status = 'removed' where id = r.target_id;
    end if;
    if r.target_type <> 'profile' then
      perform public.notify(r.target_author_id, 'content_removed',
        'Something you shared was removed',
        'It broke the school''s community rules.' || coalesce(' Note: ' || v_note, ''), null);
    end if;
  else
    if r.target_type = 'post' then
      update public.posts set status = 'visible' where id = r.target_id and status = 'held';
    elsif r.target_type = 'comment' then
      update public.post_comments set status = 'visible' where id = r.target_id and status = 'held';
      if found then
        update public.posts set comment_count = comment_count + 1
        where id = (select post_id from public.post_comments where id = r.target_id);
      end if;
    elsif r.target_type = 'message' then
      update public.messages set status = 'visible' where id = r.target_id and status = 'held';
    elsif r.target_type = 'question' then
      update public.tawjihi_questions set status = 'visible' where id = r.target_id and status = 'held';
    elsif r.target_type = 'answer' then
      update public.tawjihi_answers set status = 'visible' where id = r.target_id and status = 'held';
    elsif r.target_type = 'looped_post' then
      -- Approved: it goes live now, and the student gets their points now.
      update public.looped_posts set status = 'visible' where id = r.target_id and status = 'held';
      if found then perform public.looped_award(r.target_id); end if;
    end if;
  end if;

  update public.reports
  set status = case when p_action = 'remove' then 'resolved' else 'dismissed' end,
      resolution = coalesce(v_note, case when p_action = 'remove' then 'Content removed' else 'No action needed' end),
      resolved_by = auth.uid(), resolved_at = now()
  where target_type = r.target_type and target_id = r.target_id and status = 'open';

  insert into public.notifications (school_id, recipient_id, kind, title, body, link)
  select distinct r.school_id, x.reporter_id, 'report_reviewed', 'Thanks for your report',
         'A moderator reviewed it and took care of it.', null
  from public.reports x
  where x.target_type = r.target_type and x.target_id = r.target_id
    and x.reporter_id is not null and x.resolved_at = now();

  perform public.log_action(r.school_id,
    case when p_action = 'remove' then 'remove_content' else 'dismiss_report' end,
    r.target_type, r.target_id, coalesce(v_note, ''));
end;
$function$;

-- ---------- who can call what ----------
revoke execute on function public.looped_tick() from public, anon, authenticated;
revoke execute on function public.looped_award(uuid) from public, anon, authenticated;
revoke execute on function public.looped_expired(int) from public, anon, authenticated;
revoke execute on function public.looped_mark_purged(uuid[]) from public, anon, authenticated;
revoke execute on function public.looped_prompt_guard() from public, anon, authenticated;
grant execute on function public.looped_today(uuid), public.looped_posted_today(), public.looped_can_see_file(text),
  public.looped_streak(uuid), public.post_looped(text, text, text), public.looped_state(), public.looped_feed(text, timestamptz, int),
  public.react_looped(uuid, text), public.delete_my_looped_post(uuid), public.set_looped_preserved(uuid, boolean),
  public.hide_looped_post(uuid, text) to authenticated;
revoke execute on function public.looped_today(uuid), public.looped_posted_today(), public.looped_can_see_file(text),
  public.looped_streak(uuid), public.post_looped(text, text, text), public.looped_state(), public.looped_feed(text, timestamptz, int),
  public.react_looped(uuid, text), public.delete_my_looped_post(uuid), public.set_looped_preserved(uuid, boolean),
  public.hide_looped_post(uuid, text) from anon, public;

/* ROLLBACK (everything above, in reverse). Posts, reactions, prompts and days are deleted; points already given stay.
   drop policy "upload own looped photos" on storage.objects; drop policy "see allowed looped photos" on storage.objects;
   drop policy "delete own looped photos" on storage.objects;
   -- remove the 'looped' bucket's files in the dashboard first, then: delete from storage.buckets where id = 'looped';
   drop function public.looped_tick(), public.looped_award(uuid), public.looped_expired(int), public.looped_mark_purged(uuid[]),
     public.hide_looped_post(uuid, text), public.set_looped_preserved(uuid, boolean), public.delete_my_looped_post(uuid),
     public.react_looped(uuid, text), public.looped_feed(text, timestamptz, int), public.looped_state(),
     public.post_looped(text, text, text), public.looped_streak(uuid), public.looped_can_see_file(text),
     public.looped_posted_today(), public.looped_today(uuid);
   drop table public.looped_reactions, public.looped_posts, public.looped_days, public.looped_prompts;
   drop function public.looped_prompt_guard();
   delete from public.point_rule_defaults where reason like 'looped\_%';
   alter table public.reports drop constraint reports_target_type_check;
   alter table public.reports add constraint reports_target_type_check check (target_type in
     ('post','message','profile','club','event','listing','question','answer','comment','group','challenge'));
   -- and re-run 20261210000002_marketplace_function_cleanup.sql to restore the previous report functions.
*/
