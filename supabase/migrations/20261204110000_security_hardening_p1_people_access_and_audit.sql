-- Security Hardening Phase 2 (P1):
-- 1. Close direct authenticated INSERT/UPDATE on public.people (route through trusted RPCs).
-- 2. Sync people.status = 'inactive' -> deactivate organization_memberships + revoke pending invitations.
-- 3. Protect Owner/Admin profiles and pending invitations from non-owner Admins, and prevent last-owner lockout.
-- 4. Revoke stale pending invitations when email/access changes, require confirmed email & active person on claim.
-- 5. Enforce case-insensitive email uniqueness on public.people.
-- 6. Tighten tasks_select / task_checklist_select for accountant & collaborator, and harden public.log_activity.

-- ---------------------------------------------------------------------------
-- 1. People email normalization & direct DML lockdown
-- ---------------------------------------------------------------------------

update public.people
set email = lower(trim(email)), updated_at = now()
where email is not null and email <> lower(trim(email));

create unique index if not exists people_org_lower_email_uidx
on public.people(organization_id, lower(email))
where email is not null;

revoke insert, update on public.people from authenticated;
drop policy if exists people_insert on public.people;
drop policy if exists people_update on public.people;

create or replace function private.bootstrap_first_organization(
  p_organization_name text,
  p_organization_code text,
  p_person_name text,
  p_person_email text default null,
  p_person_phone text default null
) returns jsonb
language plpgsql
security definer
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
  if private.must_change_password() then
    raise exception 'password change required';
  end if;

  perform pg_advisory_xact_lock(180018);
  if exists (select 1 from public.organizations) then
    raise exception 'organization bootstrap already completed';
  end if;

  insert into public.organizations(name, code)
  values(trim(p_organization_name), lower(trim(p_organization_code)))
  returning id into v_org_id;

  insert into public.people(organization_id, name, email, phone, status)
  values(v_org_id, trim(p_person_name), nullif(lower(trim(p_person_email)), ''), nullif(trim(p_person_phone), ''), 'active')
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

-- ---------------------------------------------------------------------------
-- 2. People profile & access lifecycle (Owner protection, last-owner guard,
--    inactive offboarding sync, stale invitation revocation)
-- ---------------------------------------------------------------------------

create or replace function private.set_person_access(
  p_person_id uuid,
  p_email text,
  p_roles text[],
  p_location_ids uuid[] default '{}'
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_person_status text;
  v_membership_id uuid;
  v_membership_roles text[];
  v_invitation_id uuid;
  v_user_id uuid;
  v_owner boolean;
  v_target_privileged boolean;
begin
  select organization_id, status into v_org_id, v_person_status
  from public.people
  where id = p_person_id
  for update;

  if v_org_id is null then raise exception 'person not found'; end if;
  if not private.is_org_admin(v_org_id) then raise exception 'not authorized'; end if;

  v_owner := private.caller_is_owner(v_org_id);

  -- Guard active memberships, inactive memberships, AND pending invitations for Owner/Admin.
  v_target_privileged :=
    exists (
      select 1 from public.organization_memberships m
      where m.organization_id = v_org_id
        and m.person_id = p_person_id
        and m.roles && array['owner','admin']::text[]
    )
    or exists (
      select 1 from public.membership_invitations i
      where i.organization_id = v_org_id
        and i.person_id = p_person_id
        and i.status = 'pending'
        and i.roles && array['owner','admin']::text[]
    )
    or exists (
      select 1 from public.membership_invitations i
      where i.organization_id = v_org_id
        and lower(i.email) = lower(trim(coalesce(p_email, '')))
        and i.status = 'pending'
        and i.roles && array['owner','admin']::text[]
    );

  if not v_owner and v_target_privileged then
    raise exception 'only owner can change owner/admin access';
  end if;

  if coalesce(cardinality(p_roles), 0) = 0 then raise exception 'at least one role is required'; end if;
  if array_position(p_roles, null) is not null or not (p_roles <@ array['owner','admin','location_manager','reception','housekeeping','maintenance','security','accountant','collaborator']::text[]) then
    raise exception 'invalid role';
  end if;
  if p_roles && array['owner','admin']::text[] and not v_owner then
    raise exception 'only owner can grant owner/admin roles';
  end if;
  if nullif(trim(p_email), '') is null then raise exception 'email is required'; end if;

  if exists (
    select 1 from unnest(coalesce(p_location_ids, '{}'::uuid[])) x(id)
    left join public.locations l on l.id = x.id and l.organization_id = v_org_id
    where l.id is null
  ) then
    raise exception 'location does not belong to organization';
  end if;

  -- Prevent reassigning an email that already belongs to another person or another person's pending invitation.
  if exists (
    select 1 from public.people
    where organization_id = v_org_id
      and lower(email) = lower(trim(p_email))
      and id <> p_person_id
  ) then
    raise exception 'email already belongs to another person';
  end if;

  if exists (
    select 1 from public.membership_invitations
    where organization_id = v_org_id
      and status = 'pending'
      and lower(email) = lower(trim(p_email))
      and person_id <> p_person_id
  ) then
    raise exception 'pending invitation exists for another person with this email';
  end if;

  update public.people
    set email = lower(trim(p_email)), updated_at = now()
  where id = p_person_id;

  select m.id, m.user_id, m.roles into v_membership_id, v_user_id, v_membership_roles
  from public.organization_memberships m
  where m.organization_id = v_org_id and m.person_id = p_person_id and m.status = 'active'
  limit 1 for update;

  if v_membership_id is not null then
    -- Never remove the sole active Owner of an organization.
    if 'owner' = any(v_membership_roles) and not ('owner' = any(p_roles)) then
      if not exists (
        select 1 from public.organization_memberships other_m
        where other_m.organization_id = v_org_id
          and other_m.status = 'active'
          and 'owner' = any(other_m.roles)
          and other_m.id <> v_membership_id
      ) then
        raise exception 'cannot remove the last active owner';
      end if;
    end if;

    update public.organization_memberships
      set roles = p_roles, capability_overrides = '{}', updated_at = now()
    where id = v_membership_id;

    delete from public.membership_locations where membership_id = v_membership_id;
    insert into public.membership_locations(membership_id, location_id)
    select v_membership_id, x
    from (select distinct unnest(coalesce(p_location_ids, '{}'::uuid[])) as x) s;

    -- Revoke any lingering pending invitations for this person.
    update public.membership_invitations
      set status = 'revoked', updated_at = now()
    where organization_id = v_org_id
      and person_id = p_person_id
      and status = 'pending';

    return jsonb_build_object('status', 'active', 'membership_id', v_membership_id);
  end if;

  if v_person_status = 'inactive' then
    update public.membership_invitations
      set status = 'revoked', updated_at = now()
    where organization_id = v_org_id
      and person_id = p_person_id
      and status = 'pending';
    return jsonb_build_object('status', 'inactive');
  end if;

  -- Revoke stale pending invitations for this person with a different (e.g. mistyped) email.
  update public.membership_invitations
    set status = 'revoked', updated_at = now()
  where organization_id = v_org_id
    and person_id = p_person_id
    and status = 'pending'
    and lower(email) <> lower(trim(p_email));

  select id into v_invitation_id
  from public.membership_invitations
  where organization_id = v_org_id and lower(email) = lower(trim(p_email)) and status = 'pending'
  limit 1 for update;

  if v_invitation_id is null then
    insert into public.membership_invitations(organization_id, person_id, email, roles, created_by_user_id)
    values(v_org_id, p_person_id, lower(trim(p_email)), p_roles, (select auth.uid()))
    returning id into v_invitation_id;
  else
    update public.membership_invitations
      set person_id = p_person_id,
          email = lower(trim(p_email)),
          roles = p_roles,
          expires_at = now() + interval '30 days',
          updated_at = now()
    where id = v_invitation_id;
  end if;

  delete from public.membership_invitation_locations where invitation_id = v_invitation_id;
  insert into public.membership_invitation_locations(invitation_id, location_id)
  select v_invitation_id, x
  from (select distinct unnest(coalesce(p_location_ids, '{}'::uuid[])) as x) s;

  return jsonb_build_object('status', 'pending', 'invitation_id', v_invitation_id);
end;
$$;

create or replace function private.save_person_profile(
  p_organization_id uuid,
  p_person_id uuid,
  p_name text,
  p_email text,
  p_phone text,
  p_avatar_url text,
  p_status text,
  p_availability_note text,
  p_roles text[],
  p_location_ids uuid[]
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_owner boolean;
  v_target_privileged boolean := false;
begin
  if not private.is_org_admin(p_organization_id) then raise exception 'not authorized'; end if;
  if nullif(trim(p_name), '') is null then raise exception 'person name is required'; end if;
  if p_status not in ('active', 'inactive', 'on_leave') then raise exception 'invalid person status'; end if;

  v_owner := private.caller_is_owner(p_organization_id);

  if p_person_id is null then
    if coalesce(cardinality(p_roles), 0) > 0 and p_roles && array['owner','admin']::text[] and not v_owner then
      raise exception 'only owner can grant owner/admin roles';
    end if;
    insert into public.people(organization_id, name, email, phone, avatar_url, status, availability_note)
    values(
      p_organization_id,
      trim(p_name),
      nullif(lower(trim(p_email)), ''),
      nullif(trim(p_phone), ''),
      nullif(trim(p_avatar_url), ''),
      p_status,
      nullif(trim(p_availability_note), '')
    )
    returning id into v_id;
  else
    select id into v_id
    from public.people
    where id = p_person_id and organization_id = p_organization_id
    for update;
    if not found then raise exception 'person not found'; end if;

    v_target_privileged :=
      exists (
        select 1 from public.organization_memberships m
        where m.organization_id = p_organization_id
          and m.person_id = v_id
          and m.roles && array['owner','admin']::text[]
      )
      or exists (
        select 1 from public.membership_invitations i
        where i.organization_id = p_organization_id
          and i.person_id = v_id
          and i.status = 'pending'
          and i.roles && array['owner','admin']::text[]
      );

    if not v_owner and v_target_privileged then
      raise exception 'only owner can change owner/admin access';
    end if;

    if p_status = 'inactive' then
      -- Prevent deactivating the sole active Owner of an organization.
      if exists (
        select 1 from public.organization_memberships m
        where m.organization_id = p_organization_id
          and m.person_id = v_id
          and m.status = 'active'
          and 'owner' = any(m.roles)
      ) and not exists (
        select 1 from public.organization_memberships other_m
        where other_m.organization_id = p_organization_id
          and other_m.status = 'active'
          and 'owner' = any(other_m.roles)
          and other_m.person_id is distinct from v_id
      ) then
        raise exception 'cannot deactivate the last active owner';
      end if;
    end if;

    update public.people
      set name = trim(p_name),
          email = nullif(lower(trim(p_email)), ''),
          phone = nullif(trim(p_phone), ''),
          avatar_url = nullif(trim(p_avatar_url), ''),
          status = p_status,
          availability_note = nullif(trim(p_availability_note), ''),
          updated_at = now()
    where id = v_id;

    if p_status = 'inactive' then
      update public.organization_memberships
        set status = 'inactive', updated_at = now()
      where organization_id = p_organization_id
        and person_id = v_id
        and status = 'active';

      update public.membership_invitations
        set status = 'revoked', updated_at = now()
      where organization_id = p_organization_id
        and person_id = v_id
        and status = 'pending';
    end if;
  end if;

  if p_status <> 'inactive' and nullif(trim(p_email), '') is not null and coalesce(cardinality(p_roles), 0) > 0 then
    perform private.set_person_access(v_id, p_email, p_roles, p_location_ids);
  end if;

  perform private.append_activity(
    p_organization_id,
    null,
    'person',
    v_id,
    case when p_person_id is null then 'PERSON_ADDED' else 'PERSON_UPDATED' end,
    'Saved person profile and access'
  );
  return v_id;
end;
$$;

create or replace function private.claim_membership_invitation()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_has_confirm_col boolean := false;
  v_confirmed_at text;
  v_invitation public.membership_invitations%rowtype;
  v_person_status text;
  v_membership_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'authentication required'; end if;
  if private.must_change_password() then raise exception 'password change required'; end if;

  select lower(u.email),
         (to_jsonb(u) ? 'email_confirmed_at'),
         nullif(to_jsonb(u)->>'email_confirmed_at', '')
    into v_email, v_has_confirm_col, v_confirmed_at
  from auth.users u
  where u.id = (select auth.uid());

  if v_email is null then return null; end if;
  if v_has_confirm_col and v_confirmed_at is null then
    raise exception 'email must be confirmed before claiming invitation';
  end if;

  select * into v_invitation
  from public.membership_invitations i
  where lower(i.email) = v_email
    and i.status = 'pending'
    and i.expires_at > now()
  order by i.created_at
  limit 1 for update;

  if not found then return null; end if;

  select status into v_person_status
  from public.people
  where id = v_invitation.person_id
    and organization_id = v_invitation.organization_id
  for update;

  if v_person_status is distinct from 'active' then
    update public.membership_invitations
      set status = 'revoked', updated_at = now()
    where id = v_invitation.id;
    return null;
  end if;

  insert into public.organization_memberships(organization_id, user_id, person_id, roles, capability_overrides, status)
  values(v_invitation.organization_id, (select auth.uid()), v_invitation.person_id, v_invitation.roles, '{}', 'active')
  on conflict (organization_id, user_id) do update
    set person_id = excluded.person_id,
        roles = excluded.roles,
        capability_overrides = '{}',
        status = 'active',
        updated_at = now()
  returning id into v_membership_id;

  delete from public.membership_locations where membership_id = v_membership_id;
  insert into public.membership_locations(membership_id, location_id)
  select v_membership_id, location_id
  from public.membership_invitation_locations
  where invitation_id = v_invitation.id;

  update public.membership_invitations
    set status = 'accepted', accepted_by_user_id = (select auth.uid()), updated_at = now()
  where id = v_invitation.id;

  -- Revoke any other pending invitations for the same person.
  update public.membership_invitations
    set status = 'revoked', updated_at = now()
  where organization_id = v_invitation.organization_id
    and person_id = v_invitation.person_id
    and status = 'pending'
    and id <> v_invitation.id;

  return jsonb_build_object(
    'organization_id', v_invitation.organization_id,
    'person_id', v_invitation.person_id,
    'membership_id', v_membership_id
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Tighten tasks_select / task_checklist_select to prevent maintenance leak
--    to accountant and unassigned collaborator while preserving booking task
--    visibility verified by authorizationIndependentDatabase.test.ts
-- ---------------------------------------------------------------------------

drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks
for select to authenticated
using (
  (
    type <> 'maintenance'
    and maintenance_issue_id is null
    and (select private.can_access_location(location_id))
  )
  or (select private.has_location_role(
    location_id,
    array['owner','admin','location_manager','reception','housekeeping','maintenance','security']::text[]
  ))
  or (
    (select private.has_location_role(location_id, array['collaborator']::text[]))
    and assigned_to_person_id is not null
    and assigned_to_person_id = (select private.current_person_for_location(location_id))
  )
);

drop policy if exists task_checklist_select on public.task_checklist_items;
create policy task_checklist_select on public.task_checklist_items
for select to authenticated
using (exists (
  select 1 from public.tasks t
  where t.id = task_checklist_items.task_id
    and (
      (
        t.type <> 'maintenance'
        and t.maintenance_issue_id is null
        and (select private.can_access_location(t.location_id))
      )
      or (select private.has_location_role(
        t.location_id,
        array['owner','admin','location_manager','reception','housekeeping','maintenance','security']::text[]
      ))
      or (
        (select private.has_location_role(t.location_id, array['collaborator']::text[]))
        and t.assigned_to_person_id is not null
        and t.assigned_to_person_id = (select private.current_person_for_location(t.location_id))
      )
    )
));

-- ---------------------------------------------------------------------------
-- 4. Harden public.log_activity against low-privilege audit log forgery
-- ---------------------------------------------------------------------------

create or replace function public.log_activity(
  p_organization_id uuid,
  p_location_id uuid,
  p_entity_type text,
  p_entity_id uuid,
  p_action text,
  p_description text default null,
  p_previous_data jsonb default null,
  p_new_data jsonb default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_action text := upper(trim(coalesce(p_action, '')));
begin
  if (select auth.uid()) is null then
    raise exception 'authentication required';
  end if;
  if private.must_change_password() then
    raise exception 'password change required';
  end if;
  if v_action = '' then
    raise exception 'activity action is required';
  end if;

  -- Server-authored lifecycle events may only be written by trusted RPCs / Edge Functions.
  if v_action in (
    'STAFF_ACCOUNT_PROVISIONED',
    'STAFF_PASSWORD_RESET',
    'STAFF_DEACTIVATED',
    'BOOKING_CREATED',
    'BOOKING_UPDATED',
    'BOOKING_STATUS_CHANGED',
    'TASK_CREATED',
    'TASK_UPDATED',
    'TASK_COMPLETED',
    'ISSUE_REPORTED',
    'ISSUE_ASSIGNED',
    'ISSUE_STATUS_CHANGED',
    'PERSON_ADDED',
    'PERSON_UPDATED'
  ) or v_action like 'STOCK_MOVEMENT_%' then
    raise exception 'reserved activity action cannot be logged directly';
  end if;

  -- Organization-wide activity requires Owner/Admin; location activity requires a CRUD-capable role.
  if p_location_id is null then
    if not private.is_org_admin(p_organization_id) then
      raise exception 'not authorized';
    end if;
  else
    if not private.has_location_role(
      p_location_id,
      array['owner','admin','location_manager','maintenance']::text[]
    ) then
      raise exception 'not authorized';
    end if;
  end if;

  -- Do not accept client-spoofed previous/new snapshots through the auxiliary endpoint.
  return private.append_activity(
    p_organization_id,
    p_location_id,
    p_entity_type,
    p_entity_id,
    v_action,
    left(p_description, 2000),
    null,
    null
  );
end;
$$;

-- Re-enforce private.* least privilege for any functions created/replaced above.
revoke all on function private.bootstrap_first_organization(text,text,text,text,text) from public, anon, authenticated;
revoke all on function private.set_person_access(uuid,text,text[],uuid[]) from public, anon, authenticated;
revoke all on function private.save_person_profile(uuid,uuid,text,text,text,text,text,text,text[],uuid[]) from public, anon, authenticated;
revoke all on function private.claim_membership_invitation() from public, anon, authenticated;
grant execute on function private.current_person_for_location(uuid) to authenticated;
revoke all on function public.log_activity(uuid,uuid,text,uuid,text,text,jsonb,jsonb) from public, anon;
grant execute on function public.log_activity(uuid,uuid,text,uuid,text,text,jsonb,jsonb) to authenticated;
