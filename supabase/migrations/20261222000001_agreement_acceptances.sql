-- Record who accepted which version of the Loop agreement, and whether a parent or guardian was confirmed. ADDITIVE ONLY.
create table public.agreement_acceptances (
  id bigint generated always as identity primary key,
  school_id uuid not null references public.schools (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  version text not null check (version ~ '^[0-9]+\.[0-9]+$'),
  guardian_confirmed boolean not null default false,
  accepted_at timestamptz not null default now(),
  unique (user_id, version)
);
alter table public.agreement_acceptances enable row level security;
revoke all on table public.agreement_acceptances from anon, authenticated;
grant select on table public.agreement_acceptances to authenticated;
create policy "own or admin" on public.agreement_acceptances for select to authenticated
  using (user_id = auth.uid() or (school_id = public.my_school_id() and public.is_admin()));

create function public.accept_agreement(p_version text, p_guardian boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_school uuid;
begin
  select school_id into v_school from public.profiles where id = auth.uid() and deactivated_at is null;
  if v_school is null then raise exception 'Not signed in'; end if;
  if p_version !~ '^[0-9]+\.[0-9]+$' then raise exception 'Invalid version.'; end if;
  insert into public.agreement_acceptances (school_id, user_id, version, guardian_confirmed)
  values (v_school, auth.uid(), p_version, coalesce(p_guardian, false))
  on conflict (user_id, version) do nothing;
end $$;
revoke execute on function public.accept_agreement(text, boolean) from public, anon;
grant execute on function public.accept_agreement(text, boolean) to authenticated;

-- ROLLBACK:
-- drop function public.accept_agreement(text, boolean);
-- drop table public.agreement_acceptances;
