-- Only the trusted Edge Function's database connection may call these helpers.
-- No passwords are accepted by SQL. Auth Admin remains responsible for credentials.
create unique index organization_memberships_active_person_uidx
on public.organization_memberships(organization_id,person_id)
where status='active' and person_id is not null;

create function private.prepare_staff_account(p_org uuid,p_person uuid,p_email text,p_roles text[],p_locations uuid[],p_reset boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare m public.organization_memberships%rowtype; u uuid; owner boolean;
begin
  if auth.uid() is null or not private.is_org_admin(p_org) then raise exception 'staff_not_authorized'; end if;
  -- Serialize with invitation claiming, revocation and all membership changes.
  -- Reads/RLS remain available. The caller keeps this transaction open across Auth.
  lock table public.organization_memberships,public.membership_invitations,public.membership_locations,public.membership_invitation_locations in share row exclusive mode;
  if not private.is_org_admin(p_org) then raise exception 'staff_not_authorized'; end if;
  owner := private.caller_is_owner(p_org);
  if p_person is not null then
    perform 1 from public.people where id=p_person and organization_id=p_org for update;
    if not found then raise exception 'staff_person_not_found'; end if;
  end if;
  if (select count(*) from public.organization_memberships where organization_id=p_org and person_id=p_person)>1 then raise exception 'staff_ambiguous_membership'; end if;
  select * into m from public.organization_memberships where organization_id=p_org and person_id=p_person;
  if not owner and (m.roles && array['owner','admin'] or p_roles && array['owner','admin']) then raise exception 'staff_owner_required'; end if;
  if p_reset then
    if m.id is null then raise exception 'staff_no_account'; end if;
    -- Passwords are global Auth credentials: an org admin must not take over a
    -- shared account, including inactive memberships in another organization.
    if exists(select 1 from public.organization_memberships where user_id=m.user_id and id<>m.id) then raise exception 'staff_shared_account'; end if;
    if m.user_id=auth.uid() then raise exception 'staff_self_reset'; end if;
    return jsonb_build_object('person_id',p_person,'user_id',m.user_id,'membership_id',m.id);
  end if;
  if coalesce(cardinality(p_roles),0)=0 or array_position(p_roles,null) is not null or not p_roles <@ array['owner','admin','location_manager','reception','housekeeping','maintenance','security','accountant','collaborator']::text[] then raise exception 'staff_invalid_roles'; end if;
  if nullif(trim(p_email),'') is null then raise exception 'staff_invalid_email'; end if;
  if exists(select 1 from unnest(p_locations) x(id) left join public.locations l on l.id=x.id and l.organization_id=p_org where l.id is null) then raise exception 'staff_invalid_locations'; end if;
  if not p_roles && array['owner','admin'] and coalesce(cardinality(p_locations),0)=0 then raise exception 'staff_locations_required'; end if;
  if exists(select 1 from public.people where organization_id=p_org and lower(email)=lower(trim(p_email)) and id is distinct from p_person) then raise exception 'staff_email_other_person'; end if;
  if exists(select 1 from public.membership_invitations where organization_id=p_org and status='pending' and lower(email)=lower(trim(p_email)) and person_id is distinct from p_person) then raise exception 'staff_invitation_other_person'; end if;
  select id into u from auth.users where lower(email)=lower(trim(p_email));
  if m.id is not null then
    if m.status='active' then raise exception 'staff_already_active'; end if;
    if u is distinct from m.user_id then raise exception 'staff_email_mismatch'; end if;
    if exists(select 1 from public.organization_memberships where user_id=m.user_id and id<>m.id) then raise exception 'staff_shared_account'; end if;
    if m.user_id=auth.uid() then raise exception 'staff_self_reset'; end if;
  elsif u is not null then raise exception 'staff_email_exists';
  end if;
  return jsonb_build_object('person_id',p_person,'user_id',m.user_id,'membership_id',m.id);
end; $$;
revoke all on function private.prepare_staff_account(uuid,uuid,text,text[],uuid[],boolean) from public,anon,authenticated;

create function private.finish_staff_account(p_org uuid,p_person uuid,p_user uuid,p_email text,p_roles text[],p_locations uuid[],p_profile jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare pid uuid := p_person; mid uuid;
begin
  -- Revalidate in the same transaction; no UI-supplied authorization state.
  if auth.uid() is null or not private.is_org_admin(p_org) then raise exception 'staff_not_authorized'; end if;
  if p_roles && array['owner','admin'] and not private.caller_is_owner(p_org) then raise exception 'staff_owner_required'; end if;
  if not exists(select 1 from auth.users where id=p_user and lower(email)=lower(trim(p_email))) then raise exception 'staff_email_mismatch'; end if;
  if pid is null then
    insert into public.people(organization_id,name,email,phone,avatar_url,status,availability_note)
    values(p_org,p_profile->>'name',lower(trim(p_email)),p_profile->>'phone',p_profile->>'avatar','active',p_profile->>'availabilityNote') returning id into pid;
  else
    update public.people set name=p_profile->>'name',email=lower(trim(p_email)),phone=p_profile->>'phone',avatar_url=p_profile->>'avatar',status='active',availability_note=p_profile->>'availabilityNote',updated_at=now()
    where id=pid and organization_id=p_org;
    if not found then raise exception 'staff_person_not_found'; end if;
  end if;
  insert into public.organization_memberships(organization_id,user_id,person_id,roles,status)
  values(p_org,p_user,pid,p_roles,'active')
  on conflict(organization_id,user_id) do update set roles=excluded.roles,status='active',capability_overrides='{}',updated_at=now()
  where organization_memberships.person_id=excluded.person_id
  returning id into mid;
  if mid is null then raise exception 'staff_email_other_person'; end if;
  delete from public.membership_locations where membership_id=mid;
  insert into public.membership_locations(membership_id,location_id) select mid,x from (select distinct unnest(p_locations) x) s;
  update public.membership_invitations set status='revoked',updated_at=now() where organization_id=p_org and person_id=pid and status='pending';
  perform private.append_activity(p_org,null,'person',pid,'STAFF_ACCOUNT_PROVISIONED','Provisioned staff login');
  return pid;
end; $$;
revoke all on function private.finish_staff_account(uuid,uuid,uuid,text,text[],uuid[],jsonb) from public,anon,authenticated;

-- A later legacy invitation must never rebind an established identity to another
-- Person. Legitimate same-Person invitation/reactivation remains supported.
create function private.preserve_membership_person() returns trigger language plpgsql set search_path='' as $$
begin
  if old.person_id is not null and new.person_id is not null and new.person_id<>old.person_id then raise exception 'staff_email_other_person'; end if;
  return new;
end; $$;
revoke all on function private.preserve_membership_person() from public,anon,authenticated;
create trigger memberships_preserve_person before update on public.organization_memberships for each row execute function private.preserve_membership_person();
