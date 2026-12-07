-- =============================================================================
-- LOOPED SCHEDULING: FOR YOUR REVIEW. NOT RUN, and deliberately NOT in supabase/migrations.
-- It enables pg_net (free) and adds three scheduled jobs. Nothing here touches student data.
--
-- BEFORE running it:
--   1. The CRON_SECRET environment variable must exist in Vercel (Settings, Environment Variables).
--   2. Put the SAME secret into Supabase Vault yourself, in the SQL editor, so I never see it:
--        select vault.create_secret('<paste the CRON_SECRET value here>', 'cron_secret');
--      (If it already exists: select vault.update_secret(id, '<value>') from vault.secrets where name = 'cron_secret';)
-- The secret is never written in this file, in the app code, or in any log.
-- =============================================================================

create extension if not exists pg_net with schema extensions;

-- The one place that calls the app. It reads the secret from Vault at call time, and only the database owner can run it.
create or replace function public.call_app_cron(p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_secret text;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret' limit 1;
  if v_secret is null then
    raise warning 'call_app_cron: no cron_secret in Vault, skipping %', p_path;
    return;
  end if;
  perform net.http_get(
    url := 'https://loop-ps.vercel.app' || p_path,
    headers := jsonb_build_object('authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 20000
  );
end $$;
revoke execute on function public.call_app_cron(text) from public, anon, authenticated;

-- cron.schedule with a name REPLACES a job of the same name, so running this twice never makes duplicates.
select cron.schedule('looped-tick', '*/15 * * * *', 'select public.looped_tick()');
select cron.schedule('push-dispatch', '*/5 * * * *', $$select public.call_app_cron('/api/push/dispatch')$$);
select cron.schedule('looped-purge', '30 2 * * *', $$select public.call_app_cron('/api/looped/purge')$$);

/* ROLLBACK (stops everything; the extension and the Vault secret can stay):
   select cron.unschedule('looped-tick');
   select cron.unschedule('push-dispatch');
   select cron.unschedule('looped-purge');
   drop function public.call_app_cron(text);
   -- optional: drop extension pg_net;  and delete the secret: delete from vault.secrets where name = 'cron_secret';
*/
