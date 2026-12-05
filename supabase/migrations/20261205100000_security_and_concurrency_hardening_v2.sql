-- Wave 1: Red-Team Security & Concurrency Hardening (v2)
-- 1. Unified per-org advisory lock + canonical row lock order (people -> memberships -> invitations)
--    for all people/access/staff RPCs (eliminates AB-BA deadlocks and last-owner TOCTOU).
-- 2. Harden prepare_staff_account (pending Owner/Admin invitation guard, active membership check on reset, avatar URL check).
-- 3. Fix claim_membership_invitation (check pending invite before requiring email_confirmed_at, bump people.updated_at).
-- 4. Harden save_person_profile (self-deactivation guard, revoke stale invites when email changes/clears, reactivate inactive membership cleanly).
-- 5. Restrict inactive self-reads in people_select / memberships_select / membership_locations_select.
-- 6. Fix pre-authorization lock & existence oracle in set_maintenance_issue_status.
-- 7. Harden bootstrap_first_organization (non-empty strings, confirmed email when column exists).
-- 8. Fix lock-order inversion in cancelled/no_show branch of set_booking_status_with_operations.

create or replace function private.is_valid_image_url(p_url text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_trimmed text;
begin
  if p_url is null then return true; end if;
  v_trimmed := trim(p_url);
  if v_trimmed = '' then return true; end if;
  if length(v_trimmed) > 2048 or v_trimmed ~ '[[:cntrl:][:space:]]' or position('\' in v_trimmed) > 0 then
    return false;
  end if;
  if v_trimmed ~* '^https://[^/]+' then
    return true;
  end if;
  if left(v_trimmed, 1) = '/' and left(v_trimmed, 2) <> '//' then
    return true;
  end if;
  return false;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. Bootstrap hardening
-- ---------------------------------------------------------------------------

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
  v_has_confirm_col boolean := false;
  v_confirmed_at text;
begin
  if (select auth.uid()) is null then
    raise exception 'authentication required';
  end if;
  if private.must_change_password() then
    raise exception 'password change required';
  end if;

  select (to_jsonb(u) ? 'email_confirmed_at'),
         nullif(to_jsonb(u)->>'email_confirmed_at', '')
    into v_has_confirm_col, v_confirmed_at
  from auth.users u
  where u.id = (select auth.uid());

  if v_has_confirm_col and v_confirmed_at is null then
    raise exception 'email must be confirmed before creating organization';
  end if;

  if nullif(trim(p_organization_name), '') is null then
    raise exception 'organization name is required';
  end if;
  if nullif(trim(p_organization_code), '') is null then
    raise exception 'organization code is required';
  end if;
  if nullif(trim(p_person_name), '') is null then
    raise exception 'person name is required';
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
-- 2. Inactive self-read RLS lockdown
-- ---------------------------------------------------------------------------

alter policy people_select on public.people
using (
  not (select private.must_change_password())
  and (
    (select private.is_org_admin(organization_id))
    or exists (
      select 1
      from public.organization_memberships m
      where m.organization_id = people.organization_id
        and m.person_id = people.id
        and m.user_id = (select auth.uid())
        and m.status = 'active'
    )
  )
);

-- Keep own inactive membership readable so clients can detect revocation immediately
-- (verified by authorizationReadVisibility.test.ts), while blocking own people/location reads.
alter policy memberships_select on public.organization_memberships
using (
  not (select private.must_change_password())
  and (
    user_id = (select auth.uid())
    or (select private.is_org_admin(organization_id))
  )
);

alter policy membership_locations_select on public.membership_locations
using (
  not (select private.must_change_password())
  and exists (
    select 1
    from public.organization_memberships m
    where m.id = membership_locations.membership_id
      and (
        (m.user_id = (select auth.uid()) and m.status = 'active')
        or (select private.is_org_admin(m.organization_id))
      )
  )
);

-- ---------------------------------------------------------------------------
-- 3. Unified advisory lock & canonical row-lock order across People / Access
-- ---------------------------------------------------------------------------

create or replace function private.prepare_staff_account(
  p_org uuid,
  p_person uuid,
  p_email text,
  p_roles text[],
  p_locations uuid[],
  p_reset boolean
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  m public.organization_memberships%rowtype;
  u uuid;
  v_owner boolean;
  v_target_privileged boolean := false;
begin
  if auth.uid() is null or not private.is_org_admin(p_org) then
    raise exception 'staff_not_authorized';
  end if;

  -- Serialize with save_person_profile / set_person_access / claim_membership_invitation
  -- using a single per-organization advisory lock before locking any table rows.
  perform pg_advisory_xact_lock(hashtext('org_access:' || p_org::text));

  if not private.is_org_admin(p_org) then
    raise exception 'staff_not_authorized';
  end if;

  v_owner := private.caller_is_owner(p_org);

  if p_person is not null then
    perform 1 from public.people where id = p_person and organization_id = p_org for update;
    if not found then raise exception 'staff_person_not_found'; end if;
  end if;

  if (select count(*) from public.organization_memberships where organization_id = p_org and person_id = p_person) > 1 then
    raise exception 'staff_ambiguous_membership';
  end if;

  select * into m
  from public.organization_memberships
  where organization_id = p_org and person_id = p_person
  for update;

  v_target_privileged :=
    coalesce(m.roles && array['owner','admin']::text[], false)
    or coalesce(p_roles && array['owner','admin']::text[], false)
    or exists (
      select 1 from public.membership_invitations i
      where i.organization_id = p_org
        and i.status = 'pending'
        and i.roles && array['owner','admin']::text[]
        and (
          (p_person is not null and i.person_id = p_person)
          or (nullif(trim(p_email), '') is not null and lower(i.email) = lower(trim(p_email)))
        )
    );

  if not v_owner and v_target_privileged then
    raise exception 'staff_owner_required';
  end if;

  if p_reset then
    if m.id is null or m.status <> 'active' then
      raise exception 'staff_no_account';
    end if;
    if exists (select 1 from public.organization_memberships where user_id = m.user_id and id <> m.id) then
      raise exception 'staff_shared_account';
    end if;
    if m.user_id = auth.uid() then
      raise exception 'staff_self_reset';
    end if;
    return jsonb_build_object('person_id', p_person, 'user_id', m.user_id, 'membership_id', m.id);
  end if;

  if coalesce(cardinality(p_roles), 0) = 0
     or array_position(p_roles, null) is not null
     or not (p_roles <@ array['owner','admin','location_manager','reception','housekeeping','maintenance','security','accountant','collaborator']::text[]) then
    raise exception 'staff_invalid_roles';
  end if;
  if nullif(trim(p_email), '') is null then raise exception 'staff_invalid_email'; end if;
  if exists (
    select 1 from unnest(p_locations) x(id)
    left join public.locations l on l.id = x.id and l.organization_id = p_org
    where l.id is null
  ) then
    raise exception 'staff_invalid_locations';
  end if;
  if not (p_roles && array['owner','admin']::text[]) and coalesce(cardinality(p_locations), 0) = 0 then
    raise exception 'staff_locations_required';
  end if;
  if exists (
    select 1 from public.people
    where organization_id = p_org
      and lower(email) = lower(trim(p_email))
      and id is distinct from p_person
  ) then
    raise exception 'staff_email_other_person';
  end if;
  if exists (
    select 1 from public.membership_invitations
    where organization_id = p_org
      and status = 'pending'
      and lower(email) = lower(trim(p_email))
      and person_id is distinct from p_person
  ) then
    raise exception 'staff_invitation_other_person';
  end if;

  select id into u from auth.users where lower(email) = lower(trim(p_email));
  if m.id is not null then
    if m.status = 'active' then raise exception 'staff_already_active'; end if;
    if u is distinct from m.user_id then raise exception 'staff_email_mismatch'; end if;
    if exists (select 1 from public.organization_memberships where user_id = m.user_id and id <> m.id) then
      raise exception 'staff_shared_account';
    end if;
    if m.user_id = auth.uid() then raise exception 'staff_self_reset'; end if;
  elsif u is not null then
    raise exception 'staff_email_exists';
  end if;

  return jsonb_build_object('person_id', p_person, 'user_id', m.user_id, 'membership_id', m.id);
end;
$$;

create or replace function private.finish_staff_account(
  p_org uuid,
  p_person uuid,
  p_user uuid,
  p_email text,
  p_roles text[],
  p_locations uuid[],
  p_profile jsonb
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  pid uuid := p_person;
  mid uuid;
  v_avatar text := nullif(trim(p_profile->>'avatar'), '');
begin
  if auth.uid() is null or not private.is_org_admin(p_org) then
    raise exception 'staff_not_authorized';
  end if;
  if p_roles && array['owner','admin']::text[] and not private.caller_is_owner(p_org) then
    raise exception 'staff_owner_required';
  end if;
  if not private.is_valid_image_url(v_avatar) then
    raise exception 'staff_invalid_avatar_url';
  end if;
  if not exists (select 1 from auth.users where id = p_user and lower(email) = lower(trim(p_email))) then
    raise exception 'staff_email_mismatch';
  end if;

  if pid is null then
    insert into public.people(organization_id, name, email, phone, avatar_url, status, availability_note)
    values(
      p_org,
      p_profile->>'name',
      lower(trim(p_email)),
      nullif(trim(p_profile->>'phone'), ''),
      v_avatar,
      'active',
      nullif(trim(p_profile->>'availabilityNote'), '')
    ) returning id into pid;
  else
    update public.people
      set name = p_profile->>'name',
          email = lower(trim(p_email)),
          phone = nullif(trim(p_profile->>'phone'), ''),
          avatar_url = v_avatar,
          status = 'active',
          availability_note = nullif(trim(p_profile->>'availabilityNote'), ''),
          updated_at = now()
    where id = pid and organization_id = p_org;
    if not found then raise exception 'staff_person_not_found'; end if;
  end if;

  insert into public.organization_memberships(organization_id, user_id, person_id, roles, status)
  values(p_org, p_user, pid, p_roles, 'active')
  on conflict(organization_id, user_id) do update
    set roles = excluded.roles,
        status = 'active',
        capability_overrides = '{}',
        updated_at = now()
  where organization_memberships.person_id = excluded.person_id
  returning id into mid;

  if mid is null then raise exception 'staff_email_other_person'; end if;

  delete from public.membership_locations where membership_id = mid;
  insert into public.membership_locations(membership_id, location_id)
  select mid, x from (select distinct unnest(coalesce(p_locations, '{}'::uuid[])) x) s;

  update public.membership_invitations
    set status = 'revoked', updated_at = now()
  where organization_id = p_org and person_id = pid and status = 'pending';

  perform private.append_activity(p_org, null, 'person', pid, 'STAFF_ACCOUNT_PROVISIONED', 'Provisioned staff login');
  return pid;
end;
$$;

create or replace function private.deactivate_staff_account(p_org uuid, p_person uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  m public.organization_memberships%rowtype;
  v_owner boolean;
  v_target_privileged boolean;
  v_shared boolean := false;
begin
  if auth.uid() is null or not private.is_org_admin(p_org) then
    raise exception 'staff_not_authorized';
  end if;

  perform pg_advisory_xact_lock(hashtext('org_access:' || p_org::text));

  if not private.is_org_admin(p_org) then
    raise exception 'staff_not_authorized';
  end if;

  v_owner := private.caller_is_owner(p_org);

  perform 1 from public.people where id = p_person and organization_id = p_org for update;
  if not found then
    raise exception 'staff_person_not_found';
  end if;

  if (select count(*) from public.organization_memberships where organization_id = p_org and person_id = p_person) > 1 then
    raise exception 'staff_ambiguous_membership';
  end if;

  select * into m
  from public.organization_memberships
  where organization_id = p_org and person_id = p_person
  for update;

  v_target_privileged :=
    coalesce(m.roles && array['owner','admin']::text[], false)
    or exists (
      select 1 from public.membership_invitations i
      where i.organization_id = p_org
        and i.person_id = p_person
        and i.status = 'pending'
        and i.roles && array['owner','admin']::text[]
    );

  if not v_owner and v_target_privileged then
    raise exception 'staff_owner_required';
  end if;

  if m.user_id is not null and m.user_id = auth.uid() then
    raise exception 'staff_self_deactivate';
  end if;

  if m.id is not null and m.status = 'active' and 'owner' = any(m.roles) then
    if not exists (
      select 1 from public.organization_memberships other_m
      where other_m.organization_id = p_org
        and other_m.status = 'active'
        and 'owner' = any(other_m.roles)
        and other_m.id <> m.id
    ) then
      raise exception 'staff_last_owner';
    end if;
  end if;

  update public.people
    set status = 'inactive', updated_at = now()
  where id = p_person and organization_id = p_org;

  if m.id is not null then
    update public.organization_memberships
      set status = 'inactive', updated_at = now()
    where id = m.id;

    v_shared := exists (
      select 1 from public.organization_memberships other_m
      where other_m.user_id = m.user_id
        and other_m.id <> m.id
        and other_m.status = 'active'
    );
  end if;

  update public.membership_invitations
    set status = 'revoked', updated_at = now()
  where organization_id = p_org
    and person_id = p_person
    and status = 'pending';

  perform private.append_activity(
    p_org, null, 'person', p_person, 'STAFF_DEACTIVATED', 'Deactivated staff account and revoked access'
  );

  return jsonb_build_object(
    'person_id', p_person,
    'user_id', m.user_id,
    'shared_account', v_shared
  );
end;
$$;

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
  v_membership_status text;
  v_membership_roles text[];
  v_invitation_id uuid;
  v_user_id uuid;
  v_owner boolean;
  v_target_privileged boolean;
begin
  select organization_id into v_org_id
  from public.people
  where id = p_person_id;

  if v_org_id is null then raise exception 'person not found'; end if;
  if not private.is_org_admin(v_org_id) then raise exception 'not authorized'; end if;

  perform pg_advisory_xact_lock(hashtext('org_access:' || v_org_id::text));

  select organization_id, status into v_org_id, v_person_status
  from public.people
  where id = p_person_id
  for update;

  if v_org_id is null then raise exception 'person not found'; end if;

  v_owner := private.caller_is_owner(v_org_id);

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

  -- Prefer active membership, or reactivate existing inactive membership for this person when active.
  select m.id, m.user_id, m.roles, m.status
    into v_membership_id, v_user_id, v_membership_roles, v_membership_status
  from public.organization_memberships m
  where m.organization_id = v_org_id and m.person_id = p_person_id
  order by (m.status = 'active') desc, m.updated_at desc
  limit 1 for update;

  if v_membership_id is not null and (v_membership_status = 'active' or v_person_status <> 'inactive') then
    if v_membership_status = 'active' and 'owner' = any(v_membership_roles) and not ('owner' = any(p_roles)) then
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
      set roles = p_roles,
          status = case when v_person_status = 'inactive' then 'inactive' else 'active' end,
          capability_overrides = '{}',
          updated_at = now()
    where id = v_membership_id;

    delete from public.membership_locations where membership_id = v_membership_id;
    insert into public.membership_locations(membership_id, location_id)
    select v_membership_id, x
    from (select distinct unnest(coalesce(p_location_ids, '{}'::uuid[])) as x) s;

    update public.membership_invitations
      set status = 'revoked', updated_at = now()
    where organization_id = v_org_id
      and person_id = p_person_id
      and status = 'pending';

    return jsonb_build_object(
      'status', case when v_person_status = 'inactive' then 'inactive' else 'active' end,
      'membership_id', v_membership_id
    );
  end if;

  if v_person_status = 'inactive' then
    update public.membership_invitations
      set status = 'revoked', updated_at = now()
    where organization_id = v_org_id
      and person_id = p_person_id
      and status = 'pending';
    return jsonb_build_object('status', 'inactive');
  end if;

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
  v_normalized_email text := nullif(lower(trim(p_email)), '');
  v_avatar text := nullif(trim(p_avatar_url), '');
begin
  if not private.is_org_admin(p_organization_id) then raise exception 'not authorized'; end if;
  if nullif(trim(p_name), '') is null then raise exception 'person name is required'; end if;
  if p_status not in ('active', 'inactive', 'on_leave') then raise exception 'invalid person status'; end if;
  if not private.is_valid_image_url(v_avatar) then raise exception 'invalid image url'; end if;

  perform pg_advisory_xact_lock(hashtext('org_access:' || p_organization_id::text));

  v_owner := private.caller_is_owner(p_organization_id);

  if p_person_id is null then
    if coalesce(cardinality(p_roles), 0) > 0 and p_roles && array['owner','admin']::text[] and not v_owner then
      raise exception 'only owner can grant owner/admin roles';
    end if;
    insert into public.people(organization_id, name, email, phone, avatar_url, status, availability_note)
    values(
      p_organization_id,
      trim(p_name),
      v_normalized_email,
      nullif(trim(p_phone), ''),
      v_avatar,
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
      -- Last active owner check first so single-owner lockout always reports 'last active owner'.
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

      if exists (
        select 1 from public.organization_memberships m
        where m.organization_id = p_organization_id
          and m.person_id = v_id
          and m.user_id = (select auth.uid())
      ) then
        raise exception 'cannot deactivate your own account';
      end if;
    end if;

    update public.people
      set name = trim(p_name),
          email = v_normalized_email,
          phone = nullif(trim(p_phone), ''),
          avatar_url = v_avatar,
          status = p_status,
          availability_note = nullif(trim(p_availability_note), ''),
          updated_at = now()
    where id = v_id;

    -- Revoke stale invitations whenever email is changed/cleared, even if p_roles is empty.
    update public.membership_invitations
      set status = 'revoked', updated_at = now()
    where organization_id = p_organization_id
      and person_id = v_id
      and status = 'pending'
      and (v_normalized_email is null or lower(email) is distinct from v_normalized_email);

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

  if p_status <> 'inactive' and v_normalized_email is not null and coalesce(cardinality(p_roles), 0) > 0 then
    perform private.set_person_access(v_id, v_normalized_email, p_roles, p_location_ids);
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

  -- Check if any pending invitation exists BEFORE rejecting unconfirmed email,
  -- so already-active users with legacy/unconfirmed records do not fail bootstrap.
  select i.* into v_invitation
  from public.membership_invitations i
  where lower(i.email) = v_email
    and i.status = 'pending'
    and i.expires_at > now()
  order by i.created_at
  limit 1;

  if not found then return null; end if;

  if v_has_confirm_col and v_confirmed_at is null then
    raise exception 'email must be confirmed before claiming invitation';
  end if;

  perform pg_advisory_xact_lock(hashtext('org_access:' || v_invitation.organization_id::text));

  -- Lock in canonical order: people -> organization_memberships -> membership_invitations.
  select status into v_person_status
  from public.people
  where id = v_invitation.person_id
    and organization_id = v_invitation.organization_id
  for update;

  select * into v_invitation
  from public.membership_invitations i
  where i.id = v_invitation.id
    and i.status = 'pending'
    and i.expires_at > now()
  for update;

  if not found then return null; end if;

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

  update public.membership_invitations
    set status = 'revoked', updated_at = now()
  where organization_id = v_invitation.organization_id
    and person_id = v_invitation.person_id
    and status = 'pending'
    and id <> v_invitation.id;

  update public.people
    set updated_at = now()
  where id = v_invitation.person_id;

  return jsonb_build_object(
    'organization_id', v_invitation.organization_id,
    'person_id', v_invitation.person_id,
    'membership_id', v_membership_id
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Fix pre-authorization lock & existence oracle in set_maintenance_issue_status
-- ---------------------------------------------------------------------------

create or replace function private.set_maintenance_issue_status(
  p_issue_id uuid,
  p_status text,
  p_resolution text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_location_id uuid;
  v_space_id uuid;
  v_severity text;
  v_assigned_to uuid;
  v_pre_status text;
  v_issue public.maintenance_issues%rowtype;
  v_person_id uuid;
  v_manager boolean;
  v_technician boolean;
  v_allowed boolean := false;
  v_remaining_issue_id uuid;
begin
  if p_status not in ('reported','triaged','assigned','in_progress','resolved','closed') then
    raise exception 'invalid issue status';
  end if;

  -- Authorize BEFORE acquiring any FOR UPDATE locks to prevent existence oracles
  -- and unauthorized lock-holding.
  select location_id, space_id, severity, assigned_to_person_id, status
    into v_location_id, v_space_id, v_severity, v_assigned_to, v_pre_status
  from public.maintenance_issues
  where id = p_issue_id;

  if not found then
    raise exception 'maintenance transition not authorized';
  end if;

  v_person_id := private.current_person_for_location(v_location_id);
  v_manager := private.has_location_role(v_location_id, array['owner','admin','location_manager']::text[]);
  v_technician := private.has_location_role(v_location_id, array['maintenance']::text[])
    and v_assigned_to is not null
    and v_assigned_to = v_person_id;

  if not v_manager and not v_technician then
    raise exception 'maintenance transition not authorized';
  end if;

  if v_space_id is not null and v_severity = 'critical' then
    perform 1 from public.spaces where id = v_space_id for update;
    perform 1 from public.maintenance_issues
    where space_id = v_space_id
      and severity = 'critical'
      and status not in ('resolved','closed')
    order by id
    for update;
  end if;

  select * into v_issue
  from public.maintenance_issues
  where id = p_issue_id
  for update;

  if not found then raise exception 'maintenance transition not authorized'; end if;

  -- Re-check after acquiring locks in case assignment changed concurrently.
  v_technician := private.has_location_role(v_issue.location_id, array['maintenance']::text[])
    and v_issue.assigned_to_person_id is not null
    and v_issue.assigned_to_person_id = v_person_id;

  if not v_manager and not v_technician then
    raise exception 'maintenance transition not authorized';
  end if;
  if v_issue.status = p_status then return; end if;

  if v_issue.status = 'closed' or (v_issue.status = 'resolved' and p_status <> 'closed') then
    raise exception 'terminal maintenance issue cannot be reopened';
  end if;

  if v_manager then
    v_allowed := (v_issue.status = 'reported' and p_status in ('triaged','in_progress','closed'))
      or (v_issue.status = 'triaged' and p_status in ('in_progress','closed'))
      or (v_issue.status = 'assigned' and p_status = 'in_progress')
      or (v_issue.status = 'in_progress' and p_status = 'resolved')
      or (v_issue.status = 'resolved' and p_status = 'closed');
  elsif v_technician then
    v_allowed := (v_issue.status = 'assigned' and p_status = 'in_progress')
      or (v_issue.status = 'in_progress' and p_status = 'resolved');
  end if;

  if not v_allowed then raise exception 'maintenance transition not authorized'; end if;

  update public.maintenance_issues set
    status = p_status,
    resolution = case when p_status in ('resolved','closed') then coalesce(nullif(trim(p_resolution), ''), resolution) else resolution end,
    resolved_at = case when p_status = 'resolved' then now() else resolved_at end,
    closed_at = case when p_status = 'closed' then now() else closed_at end,
    updated_at = now()
  where id = p_issue_id;

  if p_status in ('resolved','closed') and v_issue.status not in ('resolved','closed') then
    update public.space_reservations
    set active = false, updated_at = now()
    where maintenance_issue_id = p_issue_id and reservation_kind = 'maintenance';

    if v_issue.space_id is not null and v_issue.severity = 'critical' then
      select id into v_remaining_issue_id
      from public.maintenance_issues
      where space_id = v_issue.space_id
        and severity = 'critical'
        and status not in ('resolved','closed')
      order by id
      limit 1;

      if v_remaining_issue_id is not null then
        if v_issue.space_block_restore_active then
          update public.maintenance_issues
          set space_block_restore_active = true
          where id = v_remaining_issue_id;
        end if;
        perform private.reserve_critical_maintenance_gaps(v_issue.space_id, v_remaining_issue_id);
      elsif v_issue.space_block_restore_active and not exists(
        select 1 from public.space_reservations
        where space_id = v_issue.space_id and reservation_kind = 'maintenance' and active
      ) then
        update public.spaces set operational_status = 'active', updated_at = now()
        where id = v_issue.space_id and operational_status = 'maintenance';
      end if;
    end if;
  end if;

  perform private.append_activity(
    (select organization_id from public.locations where id = v_issue.location_id),
    v_issue.location_id,
    'issue',
    p_issue_id,
    'ISSUE_STATUS_CHANGED',
    'Changed maintenance status to ' || p_status
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Fix lock order in set_booking_status_with_operations (cancelled / no_show)
-- ---------------------------------------------------------------------------

create or replace function private.set_booking_status_with_operations(p_booking_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings%rowtype;
  v_blockers text[];
begin
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'booking not found'; end if;

  if not private.has_location_role(v_booking.location_id, array['owner','admin','location_manager','reception']::text[]) then
    raise exception 'not authorized';
  end if;
  if v_booking.booking_status = p_status then return; end if;

  if p_status in ('checked_in','checked_out','cancelled','no_show') then
    perform 1
    from public.space_reservations r
    where r.booking_id = p_booking_id and r.reservation_kind = 'booking'
    order by r.id
    for update;

    perform 1
    from public.spaces s
    where s.id in (
      select r.space_id from public.space_reservations r
      where r.booking_id = p_booking_id and r.reservation_kind = 'booking'
    )
    order by s.id
    for update;
  end if;

  if p_status = 'checked_in' then
    perform 1
    from public.tasks t
    where t.booking_id = p_booking_id and t.system_key = 'booking_pre_arrival'
    order by t.id
    for update;

    v_blockers := private.booking_check_in_readiness(p_booking_id);
    if cardinality(v_blockers) > 0 then
      raise exception '%', array_to_string(v_blockers, '; ');
    end if;
  elsif p_status = 'checked_out' then
    perform 1
    from public.tasks t
    where t.booking_id = p_booking_id and t.system_key = 'booking_post_checkout'
    order by t.id
    for update;
  elsif p_status in ('cancelled','no_show') then
    perform 1
    from public.tasks t
    where t.booking_id = p_booking_id
      and t.system_key in ('booking_pre_arrival','booking_post_checkout')
    order by t.id
    for update;
  end if;

  perform private.set_booking_status(p_booking_id, p_status);

  if p_status = 'checked_in' then
    update public.spaces s
      set occupancy_status = 'occupied', updated_at = now()
    where s.id in (
      select r.space_id from public.space_reservations r
      where r.booking_id = p_booking_id and r.reservation_kind = 'booking'
    );
  elsif p_status = 'checked_out' then
    update public.spaces s
      set occupancy_status = 'vacant', housekeeping_status = 'dirty', updated_at = now()
    where s.id in (
      select r.space_id from public.space_reservations r
      where r.booking_id = p_booking_id and r.reservation_kind = 'booking'
    );
    perform private.ensure_booking_operational_tasks(p_booking_id);
  elsif p_status in ('cancelled','no_show') then
    update public.spaces s
      set occupancy_status = 'vacant', updated_at = now()
    where s.id in (
      select r.space_id from public.space_reservations r
      where r.booking_id = p_booking_id and r.reservation_kind = 'booking'
    ) and s.occupancy_status <> 'occupied';

    perform private.ensure_booking_operational_tasks(p_booking_id);
  end if;
end;
$$;

revoke all on function private.is_valid_image_url(text) from public, anon, authenticated;
revoke all on function private.bootstrap_first_organization(text,text,text,text,text) from public, anon, authenticated;
revoke all on function private.prepare_staff_account(uuid,uuid,text,text[],uuid[],boolean) from public, anon, authenticated;
revoke all on function private.finish_staff_account(uuid,uuid,uuid,text,text[],uuid[],jsonb) from public, anon, authenticated;
revoke all on function private.deactivate_staff_account(uuid,uuid) from public, anon, authenticated;
revoke all on function private.set_person_access(uuid,text,text[],uuid[]) from public, anon, authenticated;
revoke all on function private.save_person_profile(uuid,uuid,text,text,text,text,text,text,text[],uuid[]) from public, anon, authenticated;
revoke all on function private.claim_membership_invitation() from public, anon, authenticated;
revoke all on function private.set_maintenance_issue_status(uuid,text,text) from public, anon, authenticated;
revoke all on function private.set_booking_status_with_operations(uuid,text) from public, anon, authenticated;
