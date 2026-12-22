-- Class (grade) and School Wrapped: totals only. Shown only when at least 5 students took part. ADDITIVE ONLY.
create function public.wrapped_group_stats(p_from date, p_to date, p_grade int default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_school uuid := public.my_school_id();
  v_tz text := coalesce((select timezone from public.school_settings where school_id = public.my_school_id()), 'Asia/Hebron');
  v_from timestamptz := (p_from::text || ' 00:00')::timestamp at time zone v_tz;
  v_to timestamptz := ((p_to + 1)::text || ' 00:00')::timestamp at time zone v_tz;
  v_students int;
  r jsonb;
begin
  if v_school is null or not public.is_active() then return '{}'::jsonb; end if;
  select count(*) into v_students from public.profiles p
  where p.school_id = v_school and p.deactivated_at is null and p.role <> 'counselor' and p.alumni_year is null
    and (p_grade is null or p.grade = p_grade);
  select jsonb_build_object(
    'active_students', count(distinct e.user_id),
    'events', count(*) filter (where e.type = 'rsvp'),
    'clubs', count(*) filter (where e.type = 'club_join'),
    'posts', count(*) filter (where e.type = 'post'),
    'comments', count(*) filter (where e.type = 'comment'),
    'challenges', count(*) filter (where e.type = 'challenge'),
    'volunteer_hours', coalesce(sum(case when e.type = 'volunteer' then nullif(e.metadata ->> 'hours', '')::numeric end), 0),
    'points', coalesce(sum(e.points), 0)
  ) into r
  from public.activity_events e
  join public.profiles p on p.id = e.user_id
  where e.school_id = v_school and e.created_at >= v_from and e.created_at < v_to
    and p.deactivated_at is null and p.role <> 'counselor' and p.alumni_year is null
    and (p_grade is null or p.grade = p_grade);
  -- Too few people: show nothing, so nobody can be picked out.
  if v_students < 5 or (r ->> 'active_students')::int < 5 then return jsonb_build_object('hidden', true); end if;
  r := r || jsonb_build_object(
    'students', v_students,
    'loops', (select count(*) from public.looped_posts lp join public.profiles p on p.id = lp.user_id
              where lp.school_id = v_school and lp.status <> 'removed' and lp.day between p_from and p_to and (p_grade is null or p.grade = p_grade))
  );
  if p_grade is null then
    r := r || jsonb_build_object(
      'articles', (select count(*) from public.newspaper_articles a where a.school_id = v_school and a.status = 'published' and a.published_at >= v_from and a.published_at < v_to),
      'yearbook_pages', (select count(*) from public.yearbook_pages y where y.school_id = v_school and y.status = 'approved' and y.school_year = public.school_year_of(p_from))
    );
  end if;
  return r;
end $$;
revoke execute on function public.wrapped_group_stats(date, date, int) from public, anon;
grant execute on function public.wrapped_group_stats(date, date, int) to authenticated;

-- ROLLBACK: drop function public.wrapped_group_stats(date, date, int);
