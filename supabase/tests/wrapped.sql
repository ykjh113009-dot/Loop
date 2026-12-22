-- Wrapped editions, my own numbers, class/school totals, and the agreement record.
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

-- One admin and one student of the same school.
create temp table cast_ as
  select (select id from public.profiles where role in ('admin', 'super_admin') and deactivated_at is null order by created_at limit 1) as admin_id,
         (select id from public.profiles where role = 'student' and alumni_year is null and deactivated_at is null order by created_at limit 1) as student_id;
grant select on cast_ to authenticated;
select tests.ok((select admin_id is not null and student_id is not null from cast_), 'there is an admin and a student to test with');

-- A student cannot create or publish an edition.
select tests.login((select student_id from cast_));
select tests.refused($$select public.wrapped_save_edition(2099, '2099-09-01', '2100-06-30', '{}'::jsonb, '{}'::jsonb)$$, 'admin', 'a student cannot save an edition');
reset role;

-- An admin can, and bad settings are refused.
select tests.login((select admin_id from cast_), 'aal2');
select tests.refused($$select public.wrapped_save_edition(2099, '2100-06-30', '2099-09-01', '{}'::jsonb, '{}'::jsonb)$$, 'end date', 'the end date must come after the start date');
select tests.refused($$select public.wrapped_save_edition(2099, '2099-09-01', '2100-06-30', '{"secret":true}'::jsonb, '{}'::jsonb)$$, 'Invalid chapter', 'unknown chapters are refused');
select tests.refused($$select public.wrapped_save_edition(2099, '2099-09-01', '2100-06-30', '{}'::jsonb, '{"photographer":{"on":true,"min":0}}'::jsonb)$$, 'Invalid award', 'an award threshold below 1 is refused');
create temp table ed as select public.wrapped_save_edition(2099, '2099-09-01', '2100-06-30', '{"activity":true}'::jsonb, '{"photographer":{"on":true,"min":15}}'::jsonb) as id;
grant select on ed to authenticated;
select tests.ok((select status from public.wrapped_editions where id = (select id from ed)) = 'draft', 'a new edition is a draft');
reset role;

-- Students cannot see a draft; once published they can.
select tests.login((select student_id from cast_));
select tests.ok((select count(*) from public.wrapped_editions where school_year = 2099) = 0, 'a student cannot see a draft edition');
reset role;
select tests.login((select admin_id from cast_), 'aal2');
select public.wrapped_set_published((select id from ed), true);
reset role;
select tests.login((select student_id from cast_));
select tests.ok((select count(*) from public.wrapped_editions where school_year = 2099) = 1, 'a student sees a published edition');
select tests.refused($$select public.wrapped_set_published((select id from ed), false)$$, 'admin', 'a student cannot unpublish');

-- My own numbers come back, and only mine.
select tests.ok((select public.wrapped_my_stats('2020-01-01', '2099-01-01') ? 'points'), 'my stats come back');
select tests.ok((select (public.wrapped_my_stats('2000-01-01', '2000-01-02')->>'activity')::int) = 0, 'a period with nothing in it shows zero');

-- School totals: a made-up grade has too few students and is hidden. The whole school returns totals only.
select tests.ok((select (public.wrapped_group_stats('2020-01-01', '2099-01-01', 99)->>'hidden')::boolean), 'a tiny class is hidden');
select tests.ok((select not (public.wrapped_group_stats('2020-01-01', '2099-01-01', null) ? 'user_id')), 'school totals carry no person');

-- The agreement is recorded once per version; the first answer is kept.
select public.accept_agreement('9.9', true);
select public.accept_agreement('9.9', false);
select tests.ok((select count(*) from public.agreement_acceptances where version = '9.9') = 1, 'one record per version');
select tests.ok((select guardian_confirmed from public.agreement_acceptances where version = '9.9'), 'the first answer is kept');
select tests.refused($$select public.accept_agreement('not-a-version', true)$$, 'Invalid version', 'a bad version is refused');
select tests.refused($$insert into public.agreement_acceptances (school_id, user_id, version) select school_id, id, '8.8' from public.profiles limit 1$$, '', 'a student cannot write a record directly');

rollback;
