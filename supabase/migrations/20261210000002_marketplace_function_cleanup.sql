-- =============================================================================
-- Marketplace removal, step 2 (NOT YET RUN on the live database; needs approval)
--
-- Re-creates shared functions WITHOUT their 'listing' branches. Nothing is
-- dropped except admin_content_feed (old, unused). Signatures are unchanged, so
-- grants and callers keep working. Only the listing code paths are removed.
-- The one open report about a listing is closed (kept, not deleted) because it
-- can no longer be reviewed.
-- =============================================================================
begin;

-- The one open report about a listing: close it, keep the row.
update public.reports
   set status = 'dismissed', resolution = 'Marketplace was removed from Loop',
       resolved_at = now()
 where target_type = 'listing' and status = 'open';

drop function if exists public.admin_content_feed(text, integer);

create or replace function public.content_can_hide(p_kind text)
returns boolean language sql stable security definer set search_path to '' as $function$
  select case when p_kind in ('post', 'comment', 'message') then public.is_staff()
              when p_kind in ('club', 'group', 'event', 'resource', 'challenge', 'volunteering') then public.is_admin()
              else false end
$function$;

create or replace function public.achievement_metric(p_profile uuid, p_metric text)
returns numeric language plpgsql stable security definer set search_path to '' as $function$
begin
  return case p_metric
    when 'clubs_joined' then (select count(*) from public.club_members where profile_id = p_profile)
    when 'rsvps' then (select count(*) from public.event_rsvps where profile_id = p_profile)
    when 'votes' then (select count(*) from public.poll_votes where profile_id = p_profile) + (select count(*) from public.election_votes where voter_id = p_profile)
    when 'polls_voted' then (select count(*) from public.poll_votes where profile_id = p_profile)
    when 'challenges_done' then (select count(*) from public.challenge_submissions where profile_id = p_profile and status = 'approved')
    when 'tutoring_done' then (select count(*) from public.tutoring_requests where tutor_id = p_profile and status = 'completed')
    when 'answers' then (select count(*) from public.tawjihi_answers where author_id = p_profile and status = 'visible')
    when 'volunteer_hours' then (select coalesce(sum(hours), 0) from public.volunteer_entries where profile_id = p_profile and status = 'approved')
    when 'volunteer_done' then (select count(*) from public.volunteer_entries where profile_id = p_profile and status = 'approved')
    when 'points_earned' then (select coalesce(sum(points), 0) from public.points_ledger where profile_id = p_profile and points > 0)
    when 'active_days' then (select count(*) from public.login_days where profile_id = p_profile)
    when 'best_streak' then greatest(coalesce((select longest_streak from public.student_stats where profile_id = p_profile), 0), public.streak_now(p_profile))
    when 'resources_saved' then (select count(*) from public.library_saves where profile_id = p_profile)
    when 'resources_approved' then (select count(*) from public.library_resources where submitter_id = p_profile and source = 'community' and published_at is not null and deleted_at is null)
    when 'reviews_written' then (select count(*) from public.library_ratings where profile_id = p_profile and review is not null)
    when 'ideas_approved' then (select count(*) from public.suggestions where author_id = p_profile and status in ('planned', 'done'))
    when 'is_class_rep' then (select count(*) from public.leadership_roles where profile_id = p_profile and kind = 'class_rep')
    when 'is_club_leader' then (select count(*) from public.leadership_roles where profile_id = p_profile and kind = 'club_leader')
    when 'features_used' then
        (exists (select 1 from public.posts where author_id = p_profile))::int
      + (exists (select 1 from public.event_rsvps where profile_id = p_profile))::int
      + (exists (select 1 from public.poll_votes where profile_id = p_profile))::int
      + (exists (select 1 from public.club_members where profile_id = p_profile))::int
      + (exists (select 1 from public.library_saves where profile_id = p_profile))::int
      + (exists (select 1 from public.challenge_submissions where profile_id = p_profile))::int
      + (exists (select 1 from public.volunteer_entries where profile_id = p_profile))::int
      + (exists (select 1 from public.suggestions where author_id = p_profile))::int
      + (exists (select 1 from public.tawjihi_answers where author_id = p_profile))::int
    else 0
  end;
end;
$function$;

create or replace function public.hold_if_blocked()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if tg_table_name = 'tawjihi_questions' then
    new.status := case when public.contains_blocked_word(new.school_id, new.title || ' ' || new.body) then 'held' else 'visible' end;
    if auth.uid() is not null then new.created_at := now(); end if;
  elsif tg_table_name = 'tawjihi_answers' then
    new.status := case when public.contains_blocked_word(new.school_id, new.body) then 'held' else 'visible' end;
    if auth.uid() is not null then new.created_at := now(); end if;
  end if;
  return new;
end;
$function$;

create or replace function public.report_if_held()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if new.status = 'held' then
    if tg_table_name = 'tawjihi_questions' then
      insert into public.reports (school_id, target_type, target_id, target_author_id, reason, snapshot)
      values (new.school_id, 'question', new.id, new.author_id, 'filter', new.title || ': ' || new.body);
    elsif tg_table_name = 'tawjihi_answers' then
      insert into public.reports (school_id, target_type, target_id, target_author_id, reason, snapshot)
      values (new.school_id, 'answer', new.id, new.author_id, 'filter', new.body);
    end if;
  end if;
  return new;
end;
$function$;

create or replace function public.school_stats_phase2()
returns json language plpgsql stable security definer set search_path to '' as $function$
declare
  v_school uuid := public.my_school_id();
begin
  if not public.is_admin() then
    raise exception 'Only admins can see school stats.';
  end if;
  return json_build_object(
    'volunteer_hours', (select coalesce(sum(hours), 0) from public.volunteer_entries where school_id = v_school and status = 'approved'),
    'volunteers', (select count(distinct profile_id) from public.volunteer_entries where school_id = v_school and status = 'approved'),
    'tutors', (select count(*) from public.tutor_profiles where school_id = v_school and active),
    'tutoring_done', (select count(*) from public.tutoring_requests where school_id = v_school and status = 'completed'),
    'challenge_entries_week', (select count(*) from public.challenge_submissions
      where school_id = v_school and created_at >= public.week_start()),
    'suggestions_new', (select count(*) from public.suggestions where school_id = v_school and status = 'new'),
    'tawjihi_questions', (select count(*) from public.tawjihi_questions where school_id = v_school and status = 'visible')
  );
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
    end if;
  end if;

  if new.reason = 'self_harm' then
    -- Admins see it in the queue; the counselor (an adult) is told straight away too.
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

create or replace function public.admin_restore_content(p_kind text, p_id uuid)
returns void language plpgsql security definer set search_path to '' as $function$
declare
  v_school uuid := public.my_school_id();
  h public.admin_hidden;
begin
  if not public.content_can_hide(p_kind) then
    raise exception 'You do not have permission to restore this kind of content.';
  end if;
  select * into h from public.admin_hidden where kind = p_kind and id = p_id and school_id = v_school;
  if h.id is null then raise exception 'It is not hidden.'; end if;

  if p_kind = 'post' then update public.posts set status = coalesce(h.prev_status, 'visible') where id = p_id and school_id = v_school;
  elsif p_kind = 'comment' then update public.post_comments set status = coalesce(h.prev_status, 'visible') where id = p_id and school_id = v_school;
  elsif p_kind = 'message' then update public.messages set status = coalesce(h.prev_status, 'visible') where id = p_id and school_id = v_school;
  elsif p_kind = 'group' then update public.groups set status = coalesce(h.prev_status, 'active') where id = p_id and school_id = v_school;
  elsif p_kind = 'club' then update public.clubs set status = coalesce(h.prev_status, 'approved') where id = p_id and school_id = v_school;
  elsif p_kind = 'event' then update public.events set status = coalesce(h.prev_status, 'approved') where id = p_id and school_id = v_school;
  elsif p_kind = 'challenge' then update public.challenges set status = coalesce(h.prev_status, 'approved') where id = p_id and school_id = v_school;
  elsif p_kind = 'volunteering' then update public.volunteer_opportunities set status = coalesce(h.prev_status, 'open') where id = p_id and school_id = v_school;
  elsif p_kind = 'resource' then update public.library_resources set visibility = coalesce(h.prev_status, 'visible'), deleted_at = null where id = p_id and school_id = v_school;
  else raise exception 'This kind cannot be restored.';
  end if;
  delete from public.admin_hidden where kind = p_kind and id = p_id;
  insert into public.moderation_log (school_id, actor_id, action, target_type, target_id, details)
  values (v_school, auth.uid(), 'restore_' || p_kind, p_kind, p_id, 'Restored to ' || coalesce(h.prev_status, 'its previous state'));
end;
$function$;

create or replace function public.admin_hide_content(p_kind text, p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path to '' as $function$
declare
  v_school uuid := public.my_school_id();
  v_reason text := left(btrim(coalesce(p_reason, '')), 300);
  v_owner uuid; v_title text; v_prev text; v_found boolean := false;
begin
  if not public.content_can_hide(p_kind) then
    raise exception 'You do not have permission to hide this kind of content.';
  end if;
  if char_length(v_reason) < 3 then
    raise exception 'Write a short reason (the person who made it is told).';
  end if;
  if exists (select 1 from public.admin_hidden where kind = p_kind and id = p_id) then
    raise exception 'It is already hidden.';
  end if;

  if p_kind = 'post' then
    select author_id, left(body, 60), status into v_owner, v_title, v_prev from public.posts where id = p_id and school_id = v_school;
    v_found := found; update public.posts set status = 'removed' where id = p_id and school_id = v_school;
  elsif p_kind = 'comment' then
    select author_id, left(body, 60), status into v_owner, v_title, v_prev from public.post_comments where id = p_id and school_id = v_school;
    v_found := found; update public.post_comments set status = 'removed' where id = p_id and school_id = v_school;
  elsif p_kind = 'message' then
    select m.sender_id, left(m.body, 60), m.status into v_owner, v_title, v_prev
      from public.messages m join public.conversations c on c.id = m.conversation_id and c.kind <> 'direct'
      where m.id = p_id and m.school_id = v_school;
    v_found := found; update public.messages set status = 'removed' where id = p_id and school_id = v_school;
  elsif p_kind = 'group' then
    select created_by, name, status into v_owner, v_title, v_prev from public.groups where id = p_id and school_id = v_school;
    v_found := found; update public.groups set status = 'archived' where id = p_id and school_id = v_school;
  elsif p_kind = 'club' then
    select requested_by, name, status into v_owner, v_title, v_prev from public.clubs where id = p_id and school_id = v_school;
    v_found := found; update public.clubs set status = 'archived' where id = p_id and school_id = v_school;
  elsif p_kind = 'event' then
    select created_by, title, status into v_owner, v_title, v_prev from public.events where id = p_id and school_id = v_school;
    v_found := found; update public.events set status = 'cancelled' where id = p_id and school_id = v_school;
  elsif p_kind = 'challenge' then
    select created_by, title, status into v_owner, v_title, v_prev from public.challenges where id = p_id and school_id = v_school;
    v_found := found; update public.challenges set status = 'cancelled' where id = p_id and school_id = v_school;
  elsif p_kind = 'volunteering' then
    select created_by, title, status into v_owner, v_title, v_prev from public.volunteer_opportunities where id = p_id and school_id = v_school;
    v_found := found; update public.volunteer_opportunities set status = 'cancelled' where id = p_id and school_id = v_school;
  elsif p_kind = 'resource' then
    select submitter_id, title, visibility into v_owner, v_title, v_prev from public.library_resources where id = p_id and school_id = v_school and deleted_at is null;
    v_found := found; update public.library_resources set visibility = 'removed', deleted_at = now() where id = p_id and school_id = v_school;
  else
    raise exception 'This kind cannot be hidden.';
  end if;
  if not v_found then raise exception 'That item no longer exists.'; end if;

  insert into public.admin_hidden (kind, id, school_id, prev_status, hidden_by, reason) values (p_kind, p_id, v_school, v_prev, auth.uid(), v_reason);
  insert into public.moderation_log (school_id, actor_id, action, target_type, target_id, details)
  values (v_school, auth.uid(), 'hide_' || p_kind, p_kind, p_id, left('"' || coalesce(v_title, '') || '" hidden (was ' || coalesce(v_prev, '?') || ') — ' || v_reason, 500));
  if v_owner is not null and v_owner <> auth.uid() then
    perform public.notify(v_owner, 'removed', 'Something you made was removed', coalesce(v_title, '') || ' — ' || v_reason, null);
  end if;
end;
$function$;

create or replace function public.admin_purge_content(p_kind text, p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path to '' as $function$
declare
  v_school uuid := public.my_school_id();
  v_reason text := left(btrim(coalesce(p_reason, '')), 300);
  v_copy text;
begin
  if not public.is_super_admin() then
    raise exception 'Only a Super Admin can delete for good.';
  end if;
  if char_length(v_reason) < 3 then raise exception 'Write a short reason.'; end if;
  if p_kind not in ('poll', 'announcement', 'council') and not public.is_platform_owner() and not exists (select 1 from public.admin_hidden where kind = p_kind and id = p_id and school_id = v_school) then
    raise exception 'Hide it first. Only hidden items can be deleted for good.';
  end if;

  if p_kind = 'post' then select to_jsonb(x)::text into v_copy from public.posts x where id = p_id and school_id = v_school; delete from public.posts where id = p_id and school_id = v_school;
  elsif p_kind = 'comment' then select to_jsonb(x)::text into v_copy from public.post_comments x where id = p_id and school_id = v_school; delete from public.post_comments where id = p_id and school_id = v_school;
  elsif p_kind = 'message' then
    select to_jsonb(x)::text into v_copy from public.messages x join public.conversations c on c.id = x.conversation_id and c.kind <> 'direct' where x.id = p_id and x.school_id = v_school;
    delete from public.messages where id = p_id and school_id = v_school and conversation_id in (select id from public.conversations where kind <> 'direct');
  elsif p_kind = 'group' then select to_jsonb(x)::text into v_copy from public.groups x where id = p_id and school_id = v_school; delete from public.groups where id = p_id and school_id = v_school;
  elsif p_kind = 'club' then select to_jsonb(x)::text into v_copy from public.clubs x where id = p_id and school_id = v_school; delete from public.clubs where id = p_id and school_id = v_school;
  elsif p_kind = 'event' then select to_jsonb(x)::text into v_copy from public.events x where id = p_id and school_id = v_school; delete from public.events where id = p_id and school_id = v_school;
  elsif p_kind = 'poll' then select to_jsonb(x)::text into v_copy from public.polls x where id = p_id and school_id = v_school; delete from public.polls where id = p_id and school_id = v_school;
  elsif p_kind = 'challenge' then select to_jsonb(x)::text into v_copy from public.challenges x where id = p_id and school_id = v_school; delete from public.challenges where id = p_id and school_id = v_school;
  elsif p_kind = 'volunteering' then select to_jsonb(x)::text into v_copy from public.volunteer_opportunities x where id = p_id and school_id = v_school; delete from public.volunteer_opportunities where id = p_id and school_id = v_school;
  elsif p_kind = 'announcement' then select to_jsonb(x)::text into v_copy from public.announcements x where id = p_id and school_id = v_school; delete from public.announcements where id = p_id and school_id = v_school;
  elsif p_kind = 'council' then select to_jsonb(x)::text into v_copy from public.council_posts x where id = p_id and school_id = v_school; delete from public.council_posts where id = p_id and school_id = v_school;
  elsif p_kind = 'resource' then select to_jsonb(x)::text into v_copy from public.library_resources x where id = p_id and school_id = v_school; delete from public.library_resources where id = p_id and school_id = v_school;
  else raise exception 'Unknown kind.';
  end if;
  if v_copy is null then raise exception 'That item no longer exists.'; end if;

  delete from public.admin_hidden where kind = p_kind and id = p_id;
  insert into public.moderation_log (school_id, actor_id, action, target_type, target_id, details)
  values (v_school, auth.uid(), 'purge_' || p_kind, p_kind, p_id, left(v_reason || ' — copy: ' || v_copy, 2000));
end;
$function$;

create or replace function public.admin_edit_content(p_kind text, p_id uuid, p_title text, p_detail text)
returns void language plpgsql security definer set search_path to '' as $function$
declare
  v_school uuid := public.my_school_id();
  v_old text; v_title text := btrim(coalesce(p_title, '')); v_detail text := btrim(coalesce(p_detail, ''));
begin
  if not public.is_admin() then
    raise exception 'Only admins can edit content.';
  end if;
  if p_kind = 'post' then
    select left(body, 200) into v_old from public.posts where id = p_id and school_id = v_school;
    if not found then raise exception 'That item no longer exists.'; end if;
    if char_length(v_detail) < 1 then raise exception 'The text cannot be empty.'; end if;
    update public.posts set body = left(v_detail, 5000) where id = p_id and school_id = v_school;
  elsif p_kind = 'comment' then
    select left(body, 200) into v_old from public.post_comments where id = p_id and school_id = v_school;
    if not found then raise exception 'That item no longer exists.'; end if;
    if char_length(v_detail) < 1 then raise exception 'The text cannot be empty.'; end if;
    update public.post_comments set body = left(v_detail, 2000) where id = p_id and school_id = v_school;
  elsif p_kind = 'group' then
    select name into v_old from public.groups where id = p_id and school_id = v_school;
    if not found then raise exception 'That item no longer exists.'; end if;
    if char_length(v_title) < 2 then raise exception 'The name needs at least 2 letters.'; end if;
    update public.groups set name = left(v_title, 80), description = left(v_detail, 500) where id = p_id and school_id = v_school;
  elsif p_kind = 'club' then
    select name into v_old from public.clubs where id = p_id and school_id = v_school;
    if not found then raise exception 'That item no longer exists.'; end if;
    if char_length(v_title) < 2 then raise exception 'The name needs at least 2 letters.'; end if;
    update public.clubs set name = left(v_title, 80), description = left(v_detail, 1000) where id = p_id and school_id = v_school;
  elsif p_kind = 'event' then
    select title into v_old from public.events where id = p_id and school_id = v_school;
    if not found then raise exception 'That item no longer exists.'; end if;
    if char_length(v_title) < 3 then raise exception 'The title needs at least 3 letters.'; end if;
    update public.events set title = left(v_title, 120), description = left(v_detail, 2000) where id = p_id and school_id = v_school;
  elsif p_kind = 'challenge' then
    select title into v_old from public.challenges where id = p_id and school_id = v_school;
    if not found then raise exception 'That item no longer exists.'; end if;
    if char_length(v_title) < 3 then raise exception 'The title needs at least 3 letters.'; end if;
    update public.challenges set title = left(v_title, 120), description = left(v_detail, 2000) where id = p_id and school_id = v_school;
  elsif p_kind = 'volunteering' then
    select title into v_old from public.volunteer_opportunities where id = p_id and school_id = v_school;
    if not found then raise exception 'That item no longer exists.'; end if;
    if char_length(v_title) < 3 then raise exception 'The title needs at least 3 letters.'; end if;
    update public.volunteer_opportunities set title = left(v_title, 120), description = left(v_detail, 2000) where id = p_id and school_id = v_school;
  elsif p_kind = 'announcement' then
    select title into v_old from public.announcements where id = p_id and school_id = v_school;
    if not found then raise exception 'That item no longer exists.'; end if;
    if char_length(v_title) < 2 then raise exception 'The title needs at least 2 letters.'; end if;
    update public.announcements set title = left(v_title, 120), body = left(v_detail, 5000) where id = p_id and school_id = v_school;
  elsif p_kind = 'council' then
    select title into v_old from public.council_posts where id = p_id and school_id = v_school;
    if not found then raise exception 'That item no longer exists.'; end if;
    if char_length(v_title) < 2 then raise exception 'The title needs at least 2 letters.'; end if;
    update public.council_posts set title = left(v_title, 120), body = left(v_detail, 5000) where id = p_id and school_id = v_school;
  elsif p_kind = 'poll' then
    select question into v_old from public.polls where id = p_id and school_id = v_school;
    if not found then raise exception 'That item no longer exists.'; end if;
    if char_length(v_title) < 3 then raise exception 'Write the question.'; end if;
    update public.polls set question = left(v_title, 200) where id = p_id and school_id = v_school;
  else
    raise exception 'This kind cannot be edited.';
  end if;
  insert into public.moderation_log (school_id, actor_id, action, target_type, target_id, details)
  values (v_school, auth.uid(), 'edit_' || p_kind, p_kind, p_id, left('Was: "' || coalesce(v_old, '') || '"', 500));
end;
$function$;

create or replace function public.admin_content_list(p_kind text default 'all', p_view text default 'active', p_limit integer default 60)
returns table(kind text, id uuid, title text, detail text, author_id uuid, author text, created_at timestamptz, status text, hidden_at timestamptz, hidden_by text, hidden_reason text, can_hide boolean, can_edit boolean, can_purge boolean)
language plpgsql stable security definer set search_path to '' as $function$
declare
  v_school uuid := public.my_school_id();
  v_limit int := least(greatest(coalesce(p_limit, 60), 1), 200);
begin
  if not public.is_staff() then
    raise exception 'Only staff can see this.';
  end if;
  if p_kind not in ('all', 'post', 'comment', 'message', 'club', 'group', 'event', 'poll', 'resource', 'challenge', 'volunteering', 'announcement', 'council') then
    raise exception 'Unknown kind.';
  end if;
  if p_view not in ('active', 'removed') then
    raise exception 'Unknown view.';
  end if;
  return query
  select f.kind, f.id, f.title, f.detail, f.author_id, f.author, f.created_at, f.status,
         h.hidden_at, hp.full_name, h.reason,
         public.content_can_hide(f.kind), public.is_admin() and f.kind <> 'message', public.is_super_admin()
  from (
    select 'post'::text as kind, x.id, left(x.body, 80) as title, left(x.body, 400) as detail, x.author_id, p.full_name as author, x.created_at, x.status::text as status
      from public.posts x left join public.profiles p on p.id = x.author_id where x.school_id = v_school and p_kind in ('all', 'post')
    union all
    select 'comment', x.id, left(x.body, 80), left(x.body, 400), x.author_id, p.full_name, x.created_at, x.status::text
      from public.post_comments x left join public.profiles p on p.id = x.author_id where x.school_id = v_school and p_kind in ('all', 'comment')
    union all
    select 'message', x.id, left(x.body, 80), left(x.body, 400), x.sender_id, p.full_name, x.created_at, x.status::text
      from public.messages x
      join public.conversations c on c.id = x.conversation_id and c.kind <> 'direct'
      left join public.profiles p on p.id = x.sender_id
      where x.school_id = v_school and p_kind in ('all', 'message')
    union all
    select 'club', x.id, x.name, left(coalesce(x.description, ''), 400), x.requested_by, p.full_name, x.created_at, x.status::text
      from public.clubs x left join public.profiles p on p.id = x.requested_by where x.school_id = v_school and p_kind in ('all', 'club')
    union all
    select 'group', x.id, x.name, left(coalesce(x.description, ''), 400), x.created_by, p.full_name, x.created_at, x.status::text
      from public.groups x left join public.profiles p on p.id = x.created_by where x.school_id = v_school and p_kind in ('all', 'group')
    union all
    select 'event', x.id, x.title, left(coalesce(x.description, ''), 400), x.created_by, p.full_name, x.created_at, x.status::text
      from public.events x left join public.profiles p on p.id = x.created_by where x.school_id = v_school and p_kind in ('all', 'event')
    union all
    select 'poll', x.id, left(x.question, 80), left(x.question, 400), x.created_by, p.full_name, x.created_at,
           case when x.closes_at > now() then 'open' else 'closed' end
      from public.polls x left join public.profiles p on p.id = x.created_by where x.school_id = v_school and p_kind in ('all', 'poll')
    union all
    select 'resource', x.id, x.title, left(coalesce(x.description, ''), 400), x.submitter_id, p.full_name, x.created_at, x.visibility::text
      from public.library_resources x left join public.profiles p on p.id = x.submitter_id where x.school_id = v_school and p_kind in ('all', 'resource')
    union all
    select 'challenge', x.id, x.title, left(coalesce(x.description, ''), 400), x.created_by, p.full_name, x.created_at, x.status::text
      from public.challenges x left join public.profiles p on p.id = x.created_by where x.school_id = v_school and p_kind in ('all', 'challenge')
    union all
    select 'volunteering', x.id, x.title, left(coalesce(x.description, ''), 400), x.created_by, p.full_name, x.created_at, x.status::text
      from public.volunteer_opportunities x left join public.profiles p on p.id = x.created_by where x.school_id = v_school and p_kind in ('all', 'volunteering')
    union all
    select 'announcement', x.id, x.title, left(x.body, 400), x.author_id, p.full_name, x.created_at, null::text
      from public.announcements x left join public.profiles p on p.id = x.author_id where x.school_id = v_school and p_kind in ('all', 'announcement')
    union all
    select 'council', x.id, x.title, left(x.body, 400), x.created_by, p.full_name, x.created_at, x.status::text
      from public.council_posts x left join public.profiles p on p.id = x.created_by where x.school_id = v_school and p_kind in ('all', 'council')
  ) f
  left join public.admin_hidden h on h.kind = f.kind and h.id = f.id
  left join public.profiles hp on hp.id = h.hidden_by
  where (p_view = 'removed') = (h.id is not null)
  order by coalesce(h.hidden_at, f.created_at) desc
  limit v_limit;
end;
$function$;

commit;
