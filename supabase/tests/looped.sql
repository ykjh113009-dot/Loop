-- Looped: one post a day, the gate, timing, moderation of first posts, streaks over prompt days, points once, reactions, the daily notification.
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

-- Cast: maya (student), rania (admin), and four more students from the same school.
create temp table cast_ as
  select row_number() over (order by id) n, id from public.profiles
  where role = 'student' and onboarded_at is not null and deactivated_at is null and alumni_year is null
    and school_id = (select school_id from public.profiles where id = :maya) and id <> :maya limit 4;
grant select on cast_ to authenticated;
select tests.ok((select count(*) from cast_) = 4, 'there are four other students to test with');
create function tests.u(n int) returns uuid language sql as $$ select id from cast_ where cast_.n = $1 $$;
grant execute on function tests.u(int) to authenticated;
create function tests.photo(who uuid, tag text) returns text language sql as $$
  select (select school_id::text from public.profiles where id = who) || '/' || who::text || '/' || tag || '.webp' $$;
grant execute on function tests.photo(uuid, text) to authenticated;

-- Turn Looped on for the school and open today with a prompt (one hour ago).
update public.school_settings set looped_enabled = true where school_id = (select school_id from public.profiles where id = :maya);
create function tests.today() returns date language sql as $$ select public.looped_today((select school_id from public.profiles where id = '00000000-0000-0000-0000-0000000000a5')) $$;
grant execute on function tests.today() to authenticated;
insert into public.looped_prompts (school_id, prompt_date, prompt)
  select (select school_id from public.profiles where id = :maya), d, 'Test prompt ' || d
  from (values (tests.today()), (tests.today() - 1), (tests.today() - 3), (tests.today() - 40)) v(d);
insert into public.looped_days (school_id, day, notify_at)
  values ((select school_id from public.profiles where id = :maya), tests.today(), now() - interval '1 hour');

-- Students cannot write to the tables directly or read other people's posts.
select tests.login(:maya);
select tests.refused($$insert into public.looped_posts (school_id, user_id, day, prompt_id, image_path, thumb_path, timing) select school_id, id, current_date, gen_random_uuid(), 'x', 'y', 'on_time' from public.profiles limit 1$$, '', 'a student cannot insert a post directly');
select tests.refused($$insert into public.looped_prompts (school_id, prompt_date, prompt, created_by) select school_id, current_date + 5, 'Sneaky prompt', id from public.profiles where id = auth.uid()$$, '', 'a student cannot schedule a prompt');
select tests.ok((select (public.looped_state())->>'has_prompt') = 'true', 'the student sees today''s prompt');
select tests.ok((select count(*) from public.looped_feed()) = 0, 'the feed is empty before posting');
select tests.refused($$select public.react_looped(gen_random_uuid(), 'heart')$$, 'Post your Loop first', 'cannot react before posting');
select tests.refused($$select public.looped_award(gen_random_uuid())$$, 'permission', 'a student cannot call the award helper');
select tests.refused($$select public.looped_tick()$$, 'permission', 'a student cannot run the daily job');
reset role;

-- Maya posts: a wrong folder is refused, then her first post is held for a moderator and counts as on time.
select tests.login(:maya);
select tests.refused(format($$select public.post_looped(%L, %L, 'hi')$$, tests.photo(tests.u(1), 'a'), tests.photo(tests.u(1), 'b')), 'cannot be used', 'a photo from someone else''s folder is refused');
select public.post_looped(tests.photo(:maya, 'a'), tests.photo(:maya, 'a-t'), 'my first loop');
select tests.ok((select status from public.looped_posts where user_id = :maya) = 'held', 'a first post is held for a moderator');
select tests.ok((select timing from public.looped_posts where user_id = :maya) = 'on_time', 'a post within two hours is on time');
select tests.refused(format($$select public.post_looped(%L, %L, 'again')$$, tests.photo(:maya, 'c'), tests.photo(:maya, 'c-t')), 'already posted', 'a second post the same day is refused');
select tests.ok((select (public.looped_state())->>'posted') = 'true', 'the state says she posted');
reset role;
select tests.ok((select count(*) from public.points_ledger where profile_id = :maya and reason in ('looped_ontime', 'looped_late')) = 0, 'no points while the post is held');
select tests.ok((select count(*) from public.reports where target_type = 'looped_post' and reporter_id is null) = 1, 'the held post is in the moderators'' queue');

-- A moderator approves it: the post is visible and the points are given once.
update public.profiles set role = 'super_admin' where id = '00000000-0000-0000-0000-0000000000a1';
select tests.login('00000000-0000-0000-0000-0000000000a1', 'aal2');
select public.moderate_report((select id from public.reports where target_type = 'looped_post' and status = 'open' limit 1), 'dismiss', null);
reset role;
select tests.ok((select status from public.looped_posts where user_id = :maya) = 'visible', 'approving makes the post visible');
select tests.ok((select count(*) from public.points_ledger where profile_id = :maya and reason = 'looped_ontime' and points = 3) = 1, 'an on-time post earns 3 points');
select public.looped_award((select id from public.looped_posts where user_id = :maya));
select tests.ok((select count(*) from public.points_ledger where profile_id = :maya and reason in ('looped_ontime', 'looped_late')) = 1, 'awarding again gives nothing more');

-- Student 1 has three earlier posts (so no hold), a day with no prompt in between, and posts late.
insert into public.looped_posts (school_id, user_id, day, prompt_id, image_path, thumb_path, timing, created_at)
  select p.school_id, tests.u(1), p.prompt_date, p.id, 'x', 'y', 'on_time', now() - ((tests.today() - p.prompt_date) || ' days')::interval
  from public.looped_prompts p where p.prompt_date in (tests.today() - 1, tests.today() - 3) and p.school_id = (select school_id from public.profiles where id = :maya);
insert into public.looped_posts (school_id, user_id, day, prompt_id, image_path, thumb_path, timing, created_at, status)
  select p.school_id, tests.u(1), p.prompt_date, p.id, 'x', 'y', 'on_time', now() - interval '40 days', 'visible'
  from public.looped_prompts p where p.prompt_date = tests.today() - 40 and p.school_id = (select school_id from public.profiles where id = :maya);
update public.looped_days set notify_at = now() - interval '3 hours' where day = tests.today();
select tests.login(tests.u(1));
select tests.ok((select (public.looped_state())->>'streak')::int = 3, 'the streak skips the day without a prompt (3 before posting today)');
select public.post_looped(tests.photo(tests.u(1), 'a'), tests.photo(tests.u(1), 'a-t'), '');
select tests.ok((select status || '/' || timing from public.looped_posts where user_id = tests.u(1) and day = tests.today()) = 'visible/late', 'after three posts it is visible at once, and late after two hours');
select tests.ok((select (public.looped_state())->>'streak')::int = 4, 'the streak counts prompt days only (a day with no prompt neither adds nor breaks)');
reset role;
select tests.ok((select count(*) from public.points_ledger where profile_id = tests.u(1) and reason = 'looped_late' and points = 2) = 1, 'a late post earns 2 points');

-- Student 2 missed yesterday's prompt: the streak is broken.
insert into public.looped_posts (school_id, user_id, day, prompt_id, image_path, thumb_path, timing)
  select p.school_id, tests.u(2), p.prompt_date, p.id, 'x', 'y', 'on_time' from public.looped_prompts p
  where p.prompt_date = tests.today() - 3 and p.school_id = (select school_id from public.profiles where id = :maya);
select tests.login(tests.u(2));
select tests.ok((select (public.looped_state())->>'streak')::int = 0, 'missing a prompt day breaks the streak');
reset role;

-- Reactions and the gate: student 1 (posted) sees Maya's post and can react; student 3 (not posted) sees nothing.
create temp table mp as select id from public.looped_posts where user_id = :maya;
grant select on mp to authenticated;
select tests.login(tests.u(1));
select tests.ok((select count(*) from public.looped_feed()) = 3, 'a student who posted sees today''s visible posts (the seeded post of student 2 counts too)');
select public.react_looped((select id from mp), 'fire');
select tests.ok((select (reactions->>'fire')::int from public.looped_feed() where mine = false limit 1) = 1, 'a reaction is counted');
select public.react_looped((select id from mp), 'fire');
select tests.ok((select count(*) from public.looped_reactions) = 0, 'tapping the same reaction takes it back');
select tests.refused($$select public.react_looped((select id from mp), 'poop')$$, 'Unknown reaction', 'only the fixed reactions are allowed');
reset role;
select tests.login(tests.u(3));
select tests.ok((select count(*) from public.looped_feed()) = 0, 'a student who has not posted sees nothing');
reset role;

-- Another school sees nothing of ours.
insert into public.schools (name, email_domain) values ('Other School', 'other.test');
select tests.ok((select count(*) from public.looped_prompts p join public.schools s on s.id = p.school_id where s.email_domain = 'other.test') = 0, 'a new school has no prompts');

-- Deleting your own post keeps the day used, so it cannot be re-posted for points.
select tests.login(tests.u(1));
select count(*) from public.delete_my_looped_post((select id from public.looped_posts where user_id = tests.u(1) and day = tests.today()));
select tests.ok((select status from public.looped_posts where user_id = tests.u(1) and day = tests.today()) = 'removed', 'a deleted post is removed');
select tests.refused(format($$select public.post_looped(%L, %L, '')$$, tests.photo(tests.u(1), 'z'), tests.photo(tests.u(1), 'z-t')), 'already posted', 'a deleted post cannot be replaced the same day');
reset role;

-- Old photos: only ones older than 30 days that were not kept are listed for clean-up.
select tests.ok((select count(*) from public.looped_expired()) = 1, 'one old photo is due for clean-up');
update public.looped_posts set preserved = true where day = tests.today() - 40;
select tests.ok((select count(*) from public.looped_expired()) = 0, 'a kept photo is never listed');

-- The daily job: no prompt, no Looped; with a prompt it notifies once.
delete from public.notifications where kind = 'looped';
delete from public.looped_days where day = tests.today();
update public.school_settings set looped_window_start = '00:00', looped_window_end = '00:01' where school_id = (select school_id from public.profiles where id = :maya);
select public.looped_tick();
select tests.ok((select count(*) from public.looped_days where day = tests.today()) = 1, 'the job picks today''s time once');
select public.looped_tick();
select public.looped_tick();
select tests.ok((select count(*) from public.notifications where kind = 'looped' and recipient_id = :maya) = 1, 'the notification goes out exactly once');
select tests.ok(not exists (select 1 from public.notifications n join public.profiles p on p.id = n.recipient_id where n.kind = 'looped' and (p.role = 'counselor' or p.alumni_year is not null)), 'counselors and alumni are not notified');

rollback;
