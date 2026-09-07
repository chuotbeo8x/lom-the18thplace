create or replace function private.can_bootstrap_organization()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and not exists (select 1 from public.organizations);
$$;

create or replace function public.can_bootstrap_organization()
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select private.can_bootstrap_organization();
$$;

revoke all on function private.can_bootstrap_organization() from public, anon;
grant execute on function private.can_bootstrap_organization() to authenticated;
revoke all on function public.can_bootstrap_organization() from public, anon;
grant execute on function public.can_bootstrap_organization() to authenticated;
