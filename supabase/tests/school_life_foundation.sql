-- School Life foundation: per-school settings, the activity log, and who can read or write them.
-- Runs inside one transaction that is rolled back. Run with:  npm run db:test
\set ON_ERROR_STOP on
begin;

create schema tests;
grant usage on schema tests to authenticated, anon;
create function tests.login(p_user uuid, p_aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true),
         set_config('role', 'authenticated', true);
$$;
create function tests.ok(p_pass boolean, p_name text) returns void language plpgsql as $$
begin
  if p_pass is not true then raise exception 'FAILED: %', p_name; end if;
  raise notice 'ok - %', p_name;
end $$;
create function tests.refused(p_sql text, p_like text, p_name text) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if sqlerrm ilike '%' || p_like || '%' then raise notice 'ok - %', p_name; return; end if;
    raise exception 'FAILED: % (wrong error: %)', p_name, sqlerrm;
  end;
  raise exception 'FAILED: % (it was allowed)', p_name;
end $$;
grant execute on all functions in schema tests to authenticated, anon;
\set rania '''00000000-0000-0000-0000-0000000000a1'''
\set maya '''00000000-0000-0000-0000-0000000000a5'''

-- Settings: every school has a row, all new features start off, houses start on.
select tests.ok((select count(*) from public.school_settings) = (select count(*) from public.schools), 'every school has settings');
select tests.ok(not exists (select 1 from public.school_settings where looped_enabled or newspaper_enabled or wrapped_enabled or yearbook_enabled), 'every new feature starts off');
select tests.ok(not exists (select 1 from public.school_settings where not houses_enabled), 'houses start on');

-- A new school gets settings automatically.
insert into public.schools (name, email_domain) values ('Other School', 'other.test');
select tests.ok((select count(*) from public.school_settings s join public.schools c on c.id = s.school_id where c.email_domain = 'other.test') = 1, 'a new school gets settings');

-- A student can read their own school's settings but not change them; they never see another school's.
select tests.login(:maya);
select tests.ok((select count(*) from public.school_settings) = 1, 'a student sees only their own school settings');
with changed as (update public.school_settings set houses_enabled = false returning 1)
select tests.ok((select count(*) from changed) = 0, 'a student cannot change settings');
reset role;
select tests.ok(not exists (select 1 from public.school_settings where not houses_enabled), 'settings are unchanged after the refused update');

-- A Super Admin can change their own school, and bad values are refused.
update public.profiles set role = 'super_admin' where id = :rania;
select tests.login(:rania, 'aal2');
update public.school_settings set houses_enabled = false, looped_window_start = '16:00', looped_window_end = '20:00'
  where school_id = (select school_id from public.profiles where id = :rania);
select tests.ok((select not houses_enabled from public.school_settings where school_id = (select school_id from public.profiles where id = :rania)), 'a Super Admin can turn houses off');
select tests.refused($$update public.school_settings set looped_window_start = '21:00', looped_window_end = '15:00'$$, 'looped_window_order', 'a window that ends before it starts is refused');
select tests.refused($$update public.school_settings set timezone = 'Mars/Olympus'$$, 'Unknown timezone', 'an unknown timezone is refused');
select tests.refused($$update public.school_settings set school_id = gen_random_uuid()$$, 'permission', 'the school cannot be reassigned');
reset role;

-- The activity log: students read their own events, cannot write, and never see anyone else's.
select tests.login(:maya);
select tests.refused($$insert into public.activity_events (school_id, user_id, type) values (gen_random_uuid(), auth.uid(), 'fake')$$, 'permission', 'a student cannot write to the log');
select tests.refused($$delete from public.activity_events$$, 'permission', 'a student cannot delete from the log');
select tests.refused($$select public.log_activity(auth.uid(), 'fake')$$, 'permission', 'a student cannot call the logging helper');
select tests.ok(not exists (select 1 from public.activity_events where user_id <> auth.uid()), 'a student sees only their own events');
reset role;

-- Points are copied into the log as they happen, once only, and the backfill is marked historical.
select tests.ok((select count(*) from public.activity_events where source = 'historical') = (select count(*) from public.points_ledger), 'every older points row was copied once');
select public.award_points(:maya, 5, 'test_reason', '00000000-0000-0000-0000-00000000dd01');
select tests.ok((select count(*) from public.activity_events where user_id = :maya and type = 'test_reason' and source = 'live' and points = 5) = 1, 'a new points award lands in the log');
select public.award_points(:maya, 5, 'test_reason', '00000000-0000-0000-0000-00000000dd01');
select tests.ok((select count(*) from public.activity_events where user_id = :maya and type = 'test_reason') = 1, 'awarding the same thing twice logs it once');
select public.log_activity(:maya, 'looped_post', '00000000-0000-0000-0000-00000000dd02', 0, '{"a":1}');
select public.log_activity(:maya, 'looped_post', '00000000-0000-0000-0000-00000000dd02', 0, '{"a":2}');
select tests.ok((select count(*) from public.activity_events where user_id = :maya and type = 'looped_post') = 1, 'the helper never logs the same thing twice');
select public.log_activity(gen_random_uuid(), 'looped_post', gen_random_uuid());
select tests.ok(not exists (select 1 from public.activity_events where user_id not in (select id from public.profiles)), 'nothing is logged for people who do not exist');

rollback;
