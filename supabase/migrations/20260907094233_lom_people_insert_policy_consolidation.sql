drop policy if exists people_bootstrap_insert on public.people;
drop policy if exists people_insert on public.people;

create policy people_insert
on public.people
for insert
to authenticated
with check (
  (select private.is_org_admin(organization_id))
  or (
    (select auth.uid()) is not null
    and exists (select 1 from public.organizations o where o.id = organization_id)
    and not exists (
      select 1 from public.organization_memberships m
      where m.organization_id = people.organization_id
    )
  )
);
