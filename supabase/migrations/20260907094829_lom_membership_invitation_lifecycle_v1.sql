create table public.membership_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  email text not null,
  roles text[] not null default '{}',
  status text not null default 'pending' check (status in ('pending','accepted','revoked','expired')),
  expires_at timestamptz not null default (now() + interval '30 days'),
  created_by_user_id uuid references auth.users(id) on delete set null,
  accepted_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (roles <@ array['owner','admin','location_manager','reception','housekeeping','maintenance','security','accountant','collaborator']::text[]),
  check (cardinality(roles) > 0)
);

create unique index membership_invitations_pending_email_uidx
on public.membership_invitations(organization_id, lower(email))
where status = 'pending';
create index membership_invitations_person_idx on public.membership_invitations(person_id, status);

create table public.membership_invitation_locations (
  invitation_id uuid not null references public.membership_invitations(id) on delete cascade,
  location_id uuid not null references public.locations(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (invitation_id, location_id)
);
create index membership_invitation_locations_location_idx on public.membership_invitation_locations(location_id, invitation_id);

alter table public.membership_invitations enable row level security;
alter table public.membership_invitation_locations enable row level security;
revoke all on public.membership_invitations, public.membership_invitation_locations from anon;
revoke insert, update, delete on public.membership_invitations, public.membership_invitation_locations from authenticated;
grant select on public.membership_invitations, public.membership_invitation_locations to authenticated;

create policy membership_invitations_admin_select on public.membership_invitations
for select to authenticated
using ((select private.is_org_admin(organization_id)));

create policy membership_invitation_locations_admin_select on public.membership_invitation_locations
for select to authenticated
using (exists (
  select 1 from public.membership_invitations i
  where i.id = invitation_id and (select private.is_org_admin(i.organization_id))
));

create or replace function private.caller_is_owner(p_organization_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_memberships m
    where m.organization_id = p_organization_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and 'owner' = any(m.roles)
  );
$$;

create or replace function private.set_person_access(
  p_person_id uuid,
  p_email text,
  p_roles text[],
  p_location_ids uuid[] default '{}'
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_org_id uuid;
  v_membership_id uuid;
  v_invitation_id uuid;
  v_user_id uuid;
  v_location_id uuid;
begin
  select organization_id into v_org_id from public.people where id = p_person_id;
  if v_org_id is null then raise exception 'person not found'; end if;
  if not private.is_org_admin(v_org_id) then raise exception 'not authorized'; end if;
  if coalesce(cardinality(p_roles), 0) = 0 then raise exception 'at least one role is required'; end if;
  if not (p_roles <@ array['owner','admin','location_manager','reception','housekeeping','maintenance','security','accountant','collaborator']::text[]) then raise exception 'invalid role'; end if;
  if p_roles && array['owner','admin']::text[] and not private.caller_is_owner(v_org_id) then raise exception 'only owner can grant owner/admin roles'; end if;
  if nullif(trim(p_email),'') is null then raise exception 'email is required'; end if;

  if exists (
    select 1 from unnest(coalesce(p_location_ids,'{}'::uuid[])) x(id)
    left join public.locations l on l.id = x.id and l.organization_id = v_org_id
    where l.id is null
  ) then raise exception 'location does not belong to organization'; end if;

  update public.people set email = lower(trim(p_email)), updated_at = now() where id = p_person_id;

  select m.id, m.user_id into v_membership_id, v_user_id
  from public.organization_memberships m
  where m.organization_id = v_org_id and m.person_id = p_person_id and m.status = 'active'
  limit 1 for update;

  if v_membership_id is not null then
    update public.organization_memberships
      set roles = p_roles, capability_overrides = '{}', updated_at = now()
    where id = v_membership_id;
    delete from public.membership_locations where membership_id = v_membership_id;
    foreach v_location_id in array coalesce(p_location_ids,'{}'::uuid[]) loop
      insert into public.membership_locations(membership_id, location_id) values(v_membership_id, v_location_id);
    end loop;
    return jsonb_build_object('status','active','membership_id',v_membership_id);
  end if;

  select id into v_invitation_id
  from public.membership_invitations
  where organization_id = v_org_id and lower(email) = lower(trim(p_email)) and status = 'pending'
  limit 1 for update;

  if v_invitation_id is null then
    insert into public.membership_invitations(organization_id,person_id,email,roles,created_by_user_id)
    values(v_org_id,p_person_id,lower(trim(p_email)),p_roles,(select auth.uid()))
    returning id into v_invitation_id;
  else
    update public.membership_invitations
      set person_id=p_person_id,email=lower(trim(p_email)),roles=p_roles,expires_at=now()+interval '30 days',updated_at=now()
    where id=v_invitation_id;
  end if;

  delete from public.membership_invitation_locations where invitation_id = v_invitation_id;
  foreach v_location_id in array coalesce(p_location_ids,'{}'::uuid[]) loop
    insert into public.membership_invitation_locations(invitation_id, location_id) values(v_invitation_id, v_location_id);
  end loop;

  return jsonb_build_object('status','pending','invitation_id',v_invitation_id);
end;
$$;

create or replace function public.set_person_access(
  p_person_id uuid,
  p_email text,
  p_roles text[],
  p_location_ids uuid[] default '{}'
) returns jsonb language sql security invoker set search_path = '' as $$
  select private.set_person_access(p_person_id,p_email,p_roles,p_location_ids);
$$;

create or replace function private.claim_membership_invitation()
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_email text;
  v_invitation public.membership_invitations%rowtype;
  v_membership_id uuid;
  v_location_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'authentication required'; end if;
  select lower(email) into v_email from auth.users where id = (select auth.uid());
  if v_email is null then return null; end if;

  select * into v_invitation
  from public.membership_invitations i
  where lower(i.email)=v_email and i.status='pending' and i.expires_at > now()
  order by i.created_at
  limit 1 for update;

  if not found then return null; end if;

  insert into public.organization_memberships(organization_id,user_id,person_id,roles,capability_overrides,status)
  values(v_invitation.organization_id,(select auth.uid()),v_invitation.person_id,v_invitation.roles,'{}','active')
  on conflict (organization_id,user_id) do update
    set person_id=excluded.person_id, roles=excluded.roles, capability_overrides='{}', status='active', updated_at=now()
  returning id into v_membership_id;

  delete from public.membership_locations where membership_id=v_membership_id;
  for v_location_id in
    select location_id from public.membership_invitation_locations where invitation_id=v_invitation.id
  loop
    insert into public.membership_locations(membership_id,location_id) values(v_membership_id,v_location_id);
  end loop;

  update public.membership_invitations
    set status='accepted',accepted_by_user_id=(select auth.uid()),updated_at=now()
  where id=v_invitation.id;

  return jsonb_build_object('organization_id',v_invitation.organization_id,'person_id',v_invitation.person_id,'membership_id',v_membership_id);
end;
$$;

create or replace function public.claim_membership_invitation()
returns jsonb language sql security invoker set search_path = '' as $$
  select private.claim_membership_invitation();
$$;

revoke all on function private.caller_is_owner(uuid) from public, anon;
revoke all on function private.set_person_access(uuid,text,text[],uuid[]) from public, anon;
revoke all on function private.claim_membership_invitation() from public, anon;
grant execute on function private.caller_is_owner(uuid) to authenticated;
grant execute on function private.set_person_access(uuid,text,text[],uuid[]) to authenticated;
grant execute on function private.claim_membership_invitation() to authenticated;
revoke all on function public.set_person_access(uuid,text,text[],uuid[]) from public, anon;
revoke all on function public.claim_membership_invitation() from public, anon;
grant execute on function public.set_person_access(uuid,text,text[],uuid[]) to authenticated;
grant execute on function public.claim_membership_invitation() to authenticated;
