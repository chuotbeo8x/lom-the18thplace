grant insert, update on public.organizations to authenticated;
grant insert, update on public.people to authenticated;
grant insert, update on public.organization_memberships to authenticated;
grant insert, update on public.locations to authenticated;
grant insert, update on public.spaces to authenticated;

create policy organizations_bootstrap_insert
on public.organizations
for insert
to authenticated
with check (
  (select auth.uid()) is not null
  and not exists (select 1 from public.organizations)
);

create policy organizations_admin_update
on public.organizations
for update
to authenticated
using ((select private.is_org_admin(id)))
with check ((select private.is_org_admin(id)));

create policy people_bootstrap_insert
on public.people
for insert
to authenticated
with check (
  (select auth.uid()) is not null
  and exists (select 1 from public.organizations o where o.id = organization_id)
  and not exists (
    select 1 from public.organization_memberships m
    where m.organization_id = people.organization_id
  )
);

create policy memberships_bootstrap_insert
on public.organization_memberships
for insert
to authenticated
with check (
  user_id = (select auth.uid())
  and status = 'active'
  and roles = array['owner']::text[]
  and not exists (
    select 1 from public.organization_memberships existing
    where existing.organization_id = organization_memberships.organization_id
  )
);

create policy locations_admin_insert
on public.locations
for insert
to authenticated
with check ((select private.is_org_admin(organization_id)));

create policy locations_manager_update
on public.locations
for update
to authenticated
using ((select private.has_location_role(id, array['owner','admin','location_manager']::text[])))
with check ((select private.has_location_role(id, array['owner','admin','location_manager']::text[])));

create policy spaces_manager_insert
on public.spaces
for insert
to authenticated
with check ((select private.has_location_role(location_id, array['owner','admin','location_manager','reception','housekeeping','maintenance']::text[])));

create policy spaces_manager_update
on public.spaces
for update
to authenticated
using ((select private.has_location_role(location_id, array['owner','admin','location_manager','reception','housekeeping','maintenance']::text[])))
with check ((select private.has_location_role(location_id, array['owner','admin','location_manager','reception','housekeeping','maintenance']::text[])));

create or replace function public.bootstrap_first_organization(
  p_organization_name text,
  p_organization_code text,
  p_person_name text,
  p_person_email text default null,
  p_person_phone text default null
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_person_id uuid;
  v_membership_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'authentication required';
  end if;

  if exists (select 1 from public.organizations) then
    raise exception 'organization bootstrap already completed';
  end if;

  insert into public.organizations(name, code)
  values(trim(p_organization_name), lower(trim(p_organization_code)))
  returning id into v_org_id;

  insert into public.people(organization_id, name, email, phone, status)
  values(v_org_id, trim(p_person_name), nullif(trim(p_person_email), ''), nullif(trim(p_person_phone), ''), 'active')
  returning id into v_person_id;

  insert into public.organization_memberships(organization_id, user_id, person_id, roles, status)
  values(v_org_id, (select auth.uid()), v_person_id, array['owner']::text[], 'active')
  returning id into v_membership_id;

  return jsonb_build_object(
    'organization_id', v_org_id,
    'person_id', v_person_id,
    'membership_id', v_membership_id
  );
end;
$$;

revoke all on function public.bootstrap_first_organization(text,text,text,text,text) from public, anon;
grant execute on function public.bootstrap_first_organization(text,text,text,text,text) to authenticated;
