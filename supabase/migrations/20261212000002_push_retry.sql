-- =============================================================================
-- Phone notifications: retry safely when sending fails.
-- Before: a notification was marked "pushed" the moment it was picked up, so a failed send was lost for good.
-- After: it is picked up at most 3 times; if every send for it fails (not because the phone unsubscribed),
-- the app releases it and the next 5-minute run tries again. Success still sends exactly once.
-- ADDITIVE and reversible: see the ROLLBACK block.
-- =============================================================================
alter table public.notifications add column push_attempts smallint not null default 0;

create or replace function public.claim_push_batch(p_limit integer default 200)
returns table (id uuid, recipient_id uuid, title text, body text, link text)
language sql security definer set search_path = '' as $$
  update public.notifications n
  set pushed_at = now(), push_attempts = n.push_attempts + 1
  where n.id in (
    select x.id from public.notifications x
    where x.pushed_at is null and x.push_attempts < 3 and x.created_at > now() - interval '1 hour'
    order by x.created_at
    limit p_limit
    for update skip locked
  )
  returning n.id, n.recipient_id, n.title, n.body, n.link
$$;

-- Called by the app (with the service key) for notifications whose every send failed temporarily.
create function public.release_push(p_ids uuid[]) returns void
language sql security definer set search_path = '' as $$
  update public.notifications set pushed_at = null where id = any (p_ids) and push_attempts < 3
$$;
revoke execute on function public.release_push(uuid[]) from public, anon, authenticated;
revoke execute on function public.claim_push_batch(int) from public, anon, authenticated;

/* ROLLBACK:
   drop function public.release_push(uuid[]);
   create or replace function public.claim_push_batch(p_limit integer default 200)
   returns table (id uuid, recipient_id uuid, title text, body text, link text) language sql security definer set search_path = '' as $$
     update public.notifications n set pushed_at = now()
     where n.id in (select x.id from public.notifications x where x.pushed_at is null and x.created_at > now() - interval '1 hour'
                    order by x.created_at limit p_limit for update skip locked)
     returning n.id, n.recipient_id, n.title, n.body, n.link $$;
   alter table public.notifications drop column push_attempts;
*/
