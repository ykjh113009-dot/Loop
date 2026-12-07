-- =============================================================================
-- School Life, Stage 1: foundation. ADDITIVE ONLY: nothing is dropped or changed.
--   1. school_settings: per-school switches (houses, Looped window, timezone, feature flags)
--   2. activity_events: one append-only log that Wrapped and the Yearbook read from
--   3. a trigger that copies every new points_ledger row into the log, and a one-time backfill
-- Every new feature flag starts OFF, so nothing changes for students until a flag is turned on.
-- =============================================================================

-- ---------- 1. per-school settings ----------
create table public.school_settings (
  school_id uuid primary key references public.schools (id) on delete cascade,
  houses_enabled boolean not null default true,
  timezone text not null default 'Asia/Hebron',
  looped_window_start time not null default '15:00',
  looped_window_end time not null default '21:00',
  -- Independent switches, one per new feature (all off until that feature is built and approved).
  looped_enabled boolean not null default false,
  newspaper_enabled boolean not null default false,
  wrapped_enabled boolean not null default false,
  yearbook_enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint looped_window_order check (looped_window_start < looped_window_end)
);

create function public.school_settings_check() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'Unknown timezone: %', new.timezone;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger school_settings_check before insert or update on public.school_settings
  for each row execute function public.school_settings_check();

alter table public.school_settings enable row level security;
create policy "see my school settings" on public.school_settings for select to authenticated
  using (school_id = public.my_school_id() and public.is_reader());
create policy "super admins change school settings" on public.school_settings for update to authenticated
  using (school_id = public.my_school_id() and public.is_super_admin())
  with check (school_id = public.my_school_id() and public.is_super_admin());
revoke all on table public.school_settings from anon, authenticated;
grant select on table public.school_settings to authenticated;
grant update (houses_enabled, timezone, looped_window_start, looped_window_end,
  looped_enabled, newspaper_enabled, wrapped_enabled, yearbook_enabled) on table public.school_settings to authenticated;

-- Every school gets a row, now and in the future.
insert into public.school_settings (school_id) select id from public.schools on conflict do nothing;

create function public.create_school_settings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.school_settings (school_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger create_school_settings after insert on public.schools
  for each row execute function public.create_school_settings();
revoke execute on function public.create_school_settings() from public, anon, authenticated;

-- ---------- 2. the activity event log ----------
create table public.activity_events (
  id bigint generated always as identity primary key,
  school_id uuid not null references public.schools (id),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type ~ '^[a-z][a-z0-9_.:-]{1,59}$'),
  -- The thing it was about (an event, a post, ...). Together with user and type it makes an event happen only once.
  ref_id uuid,
  points int not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  -- 'historical' = copied from older records when this log was created; 'live' = written as it happened.
  source text not null default 'live' check (source in ('live', 'historical')),
  created_at timestamptz not null default now()
);
create unique index activity_events_once on public.activity_events (user_id, type, ref_id) where ref_id is not null;
create index activity_events_user on public.activity_events (user_id, created_at desc);
create index activity_events_school_type on public.activity_events (school_id, type, created_at desc);

-- Append-only: people can read their own events and nothing else. Only database functions write.
alter table public.activity_events enable row level security;
create policy "own activity" on public.activity_events for select to authenticated
  using (user_id = auth.uid() and school_id = public.my_school_id());
revoke all on table public.activity_events from anon, authenticated;
grant select on table public.activity_events to authenticated;

-- The one helper every feature uses to write to the log. Internal: students cannot call it.
create function public.log_activity(
  p_user uuid, p_type text, p_ref uuid default null, p_points int default 0,
  p_meta jsonb default '{}'::jsonb, p_at timestamptz default null, p_source text default 'live'
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid;
begin
  select school_id into v_school from public.profiles where id = p_user;
  if v_school is null then return; end if;
  insert into public.activity_events (school_id, user_id, type, ref_id, points, metadata, source, created_at)
  values (v_school, p_user, p_type, p_ref, coalesce(p_points, 0), coalesce(p_meta, '{}'::jsonb), p_source, coalesce(p_at, now()))
  on conflict (user_id, type, ref_id) where ref_id is not null do nothing;
end $$;
revoke execute on function public.log_activity(uuid, text, uuid, int, jsonb, timestamptz, text) from public, anon, authenticated;

-- ---------- 3. keep the log in step with points, and copy the past ----------
-- Every points award (RSVPs, challenges, volunteering, clubs, polls, ...) now also lands in the log.
-- If logging ever fails, the student still gets their points: the failure is only a warning.
create function public.points_to_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform public.log_activity(
      new.profile_id, new.reason, new.source_id, new.points,
      coalesce((select jsonb_build_object('hours', e.hours) from public.volunteer_entries e
                where new.reason = 'volunteer' and e.id = new.source_id), '{}'::jsonb),
      new.created_at, 'live');
  exception when others then
    raise warning 'activity log skipped: %', sqlerrm;
  end;
  return new;
end $$;
revoke execute on function public.points_to_activity() from public, anon, authenticated;
create trigger points_to_activity after insert on public.points_ledger
  for each row execute function public.points_to_activity();

-- One-time copy of everything students already earned, with the original timestamps. Safe to re-run.
insert into public.activity_events (school_id, user_id, type, ref_id, points, metadata, source, created_at)
select l.school_id, l.profile_id, l.reason, l.source_id, l.points,
       case when l.reason = 'volunteer' then coalesce(jsonb_build_object('hours', e.hours), '{}'::jsonb) else '{}'::jsonb end,
       'historical', l.created_at
from public.points_ledger l
left join public.volunteer_entries e on l.reason = 'volunteer' and e.id = l.source_id
on conflict (user_id, type, ref_id) where ref_id is not null do nothing;
