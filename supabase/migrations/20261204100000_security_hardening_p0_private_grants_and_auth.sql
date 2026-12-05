-- Security Hardening Phase 1 (P0):
-- 1. Enforce app_metadata.must_change_password at the database authorization layer.
-- 2. Convert public.* RPC wrappers to SECURITY DEFINER and revoke direct EXECUTE
--    on internal private.* helpers from authenticated (retaining only the 4 RLS predicates).
-- 3. Revoke dangling UPDATE privilege on public.organization_memberships and protect
--    location_inventory_settings against canonical scope reassignment.
-- 4. Add private.deactivate_staff_account() for atomic offboarding via staff-accounts.

create or replace function private.must_change_password()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb -> 'app_metadata' ->> 'must_change_password')::boolean,
    false
  );
$$;

-- Core authorization predicates fail closed whenever must_change_password is true.
create or replace function private.is_org_member(target_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and not private.must_change_password()
    and exists (
      select 1
      from public.organization_memberships m
      where m.organization_id = target_organization_id
        and m.user_id = (select auth.uid())
        and m.status = 'active'
    );
$$;

create or replace function private.is_org_admin(target_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and not private.must_change_password()
    and exists (
      select 1
      from public.organization_memberships m
      where m.organization_id = target_organization_id
        and m.user_id = (select auth.uid())
        and m.status = 'active'
        and m.roles && array['owner','admin']::text[]
    );
$$;

create or replace function private.can_access_location(target_location_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and not private.must_change_password()
    and exists (
      select 1
      from public.locations l
      join public.organization_memberships m
        on m.organization_id = l.organization_id
       and m.user_id = (select auth.uid())
       and m.status = 'active'
      where l.id = target_location_id
        and (
          m.roles && array['owner','admin']::text[]
          or exists (
            select 1
            from public.membership_locations ml
            where ml.membership_id = m.id
              and ml.location_id = l.id
          )
        )
    );
$$;

create or replace function private.has_location_role(target_location_id uuid, allowed_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and not private.must_change_password()
    and exists (
      select 1
      from public.locations l
      join public.organization_memberships m
        on m.organization_id = l.organization_id
       and m.user_id = (select auth.uid())
       and m.status = 'active'
      where l.id = target_location_id
        and m.roles && allowed_roles
        and (
          m.roles && array['owner','admin']::text[]
          or exists (
            select 1
            from public.membership_locations ml
            where ml.membership_id = m.id
              and ml.location_id = l.id
          )
        )
    );
$$;

create or replace function private.caller_is_owner(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and not private.must_change_password()
    and exists (
      select 1
      from public.organization_memberships m
      where m.organization_id = p_organization_id
        and m.user_id = (select auth.uid())
        and m.status = 'active'
        and 'owner' = any(m.roles)
    );
$$;

create or replace function private.current_person_for_location(p_location_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.person_id
  from public.locations l
  join public.organization_memberships m
    on m.organization_id = l.organization_id
   and m.user_id = (select auth.uid())
   and m.status = 'active'
  where l.id = p_location_id
    and not private.must_change_password()
    and (
      m.roles && array['owner','admin']::text[]
      or exists (
        select 1 from public.membership_locations ml
        where ml.membership_id = m.id and ml.location_id = l.id
      )
    )
  limit 1;
$$;

create or replace function private.can_bootstrap_organization()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and not private.must_change_password()
    and not exists (select 1 from public.organizations);
$$;

-- Block direct self-reads while must_change_password is still true.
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
    )
  )
);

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
        m.user_id = (select auth.uid())
        or (select private.is_org_admin(m.organization_id))
      )
  )
);

-- Gate read_*_for_app projections on must_change_password.
create or replace function private.read_people_for_app(p_organization_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_roles text[];
  v_person_id uuid;
  v_location_ids uuid[];
  v_is_admin boolean;
begin
  if private.must_change_password() then return '[]'::jsonb; end if;

  select m.roles,
         m.person_id,
         coalesce(array(
           select ml.location_id
           from public.membership_locations ml
           where ml.membership_id = m.id
           order by ml.location_id
         ), '{}'::uuid[])
    into v_roles, v_person_id, v_location_ids
  from public.organization_memberships m
  where m.organization_id = p_organization_id
    and m.user_id = (select auth.uid())
    and m.status = 'active'
  limit 1;

  if v_roles is null then
    return '[]'::jsonb;
  end if;

  v_is_admin := v_roles && array['owner','admin']::text[];

  return coalesce((
    select jsonb_agg(q.payload order by q.sort_name)
    from (
      select
        p.name as sort_name,
        jsonb_build_object(
          'id', p.id,
          'organization_id', p.organization_id,
          'name', p.name,
          'avatar_url', p.avatar_url,
          'phone', case
            when v_is_admin or p.id = v_person_id or 'location_manager' = any(v_roles) then p.phone
            else null
          end,
          'email', case
            when v_is_admin or p.id = v_person_id or 'location_manager' = any(v_roles) then p.email
            else null
          end,
          'status', p.status,
          'availability_note', case
            when v_is_admin or p.id = v_person_id or 'location_manager' = any(v_roles) then p.availability_note
            else null
          end,
          'roles', case
            when v_is_admin or p.id = v_person_id or 'location_manager' = any(v_roles)
              then coalesce(am.roles, pi.roles, '{}'::text[])
            when 'location_manager' = any(coalesce(am.roles, '{}'::text[]))
              then array['location_manager']::text[]
            else '{}'::text[]
          end,
          'assigned_location_ids', case
            when v_is_admin or p.id = v_person_id
              then coalesce(am.location_ids, pi.location_ids, '{}'::uuid[])
            else array(
              select target_location_id
              from unnest(coalesce(am.location_ids, '{}'::uuid[])) target_location_id
              where target_location_id = any(v_location_ids)
              order by target_location_id
            )
          end,
          'created_at', p.created_at,
          'updated_at', p.updated_at,
          'read_scope', case
            when v_is_admin then 'full'
            when p.id = v_person_id then 'self'
            when 'location_manager' = any(v_roles) then 'operational'
            else 'directory'
          end
        ) as payload
      from public.people p
      left join lateral (
        select
          m.roles,
          coalesce(array(
            select ml.location_id
            from public.membership_locations ml
            where ml.membership_id = m.id
            order by ml.location_id
          ), '{}'::uuid[]) as location_ids
        from public.organization_memberships m
        where m.organization_id = p_organization_id
          and m.person_id = p.id
          and m.status = 'active'
        order by m.created_at
        limit 1
      ) am on true
      left join lateral (
        select
          i.roles,
          coalesce(array(
            select il.location_id
            from public.membership_invitation_locations il
            where il.invitation_id = i.id
            order by il.location_id
          ), '{}'::uuid[]) as location_ids
        from public.membership_invitations i
        where v_is_admin
          and i.organization_id = p_organization_id
          and i.person_id = p.id
          and i.status = 'pending'
          and i.expires_at > now()
        order by i.created_at desc
        limit 1
      ) pi on am.roles is null
      where p.organization_id = p_organization_id
        and (
          v_is_admin
          or p.id = v_person_id
          or exists (
            select 1
            from unnest(coalesce(am.location_ids, '{}'::uuid[])) target_location_id
            where target_location_id = any(v_location_ids)
          )
        )
    ) q
  ), '[]'::jsonb);
end;
$$;

create or replace function private.read_bookings_for_app(p_organization_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_roles text[];
  v_location_ids uuid[];
  v_is_admin boolean;
  v_full boolean;
  v_operational boolean;
begin
  if private.must_change_password() then return '[]'::jsonb; end if;

  select m.roles,
         coalesce(array(
           select ml.location_id
           from public.membership_locations ml
           where ml.membership_id = m.id
           order by ml.location_id
         ), '{}'::uuid[])
    into v_roles, v_location_ids
  from public.organization_memberships m
  where m.organization_id = p_organization_id
    and m.user_id = (select auth.uid())
    and m.status = 'active'
  limit 1;

  if v_roles is null then return '[]'::jsonb; end if;

  v_is_admin := v_roles && array['owner','admin']::text[];
  v_full := v_roles && array['owner','admin','location_manager','reception']::text[];
  v_operational := v_roles && array['housekeeping','maintenance','security']::text[];

  if not (v_full or v_operational) then return '[]'::jsonb; end if;

  return coalesce((
    select jsonb_agg(
      (
        case when v_full then to_jsonb(b)
        else to_jsonb(b) || jsonb_build_object(
          'customer_name', case when 'security' = any(v_roles) then b.customer_name else null end,
          'customer_email', null,
          'customer_phone', null,
          'customer_identification', null,
          'source', null,
          'payment_status', null,
          'base_amount', null,
          'cleaning_fee', null,
          'tax_amount', null,
          'discount_amount', null,
          'total_amount', null,
          'currency', null,
          'deposit_amount', null,
          'notes', null,
          'special_requests', null,
          'created_by_person_id', null
        ) end
      ) || jsonb_build_object(
        'organization_id', l.organization_id,
        'space_reservations', coalesce((
          select jsonb_agg(jsonb_build_object(
            'space_id', r.space_id,
            'reservation_kind', r.reservation_kind
          ) order by r.created_at)
          from public.space_reservations r
          where r.booking_id = b.id
            and r.reservation_kind = 'booking'
        ), '[]'::jsonb),
        'read_scope', case
          when v_full then 'full'
          when 'security' = any(v_roles) then 'security'
          else 'operations'
        end
      )
      order by b.start_at, b.id
    )
    from public.bookings b
    join public.locations l on l.id = b.location_id
    where l.organization_id = p_organization_id
      and (v_is_admin or b.location_id = any(v_location_ids))
  ), '[]'::jsonb);
end;
$$;

create or replace function private.read_assets_for_app(p_organization_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_roles text[];
  v_location_ids uuid[];
  v_is_admin boolean;
  v_full boolean;
  v_operational boolean;
begin
  if private.must_change_password() then return '[]'::jsonb; end if;

  select m.roles,
         coalesce(array(
           select ml.location_id from public.membership_locations ml
           where ml.membership_id = m.id order by ml.location_id
         ), '{}'::uuid[])
    into v_roles, v_location_ids
  from public.organization_memberships m
  where m.organization_id = p_organization_id
    and m.user_id = (select auth.uid())
    and m.status = 'active'
  limit 1;

  if v_roles is null then return '[]'::jsonb; end if;
  v_is_admin := v_roles && array['owner','admin']::text[];
  v_full := v_roles && array['owner','admin','location_manager','maintenance']::text[];
  v_operational := v_roles && array['reception','housekeeping','security']::text[];
  if not (v_full or v_operational) then return '[]'::jsonb; end if;

  return coalesce((
    select jsonb_agg(
      (case when v_full then to_jsonb(a)
       else to_jsonb(a) || jsonb_build_object(
         'purchase_date', null,
         'purchase_price', null,
         'warranty_until', null,
         'supplier', null,
         'notes', null
       ) end)
       || jsonb_build_object(
         'organization_id', l.organization_id,
         'read_scope', case when v_full then 'full' else 'operational' end
       )
       order by a.name, a.id
    )
    from public.assets a
    join public.locations l on l.id = a.location_id
    where l.organization_id = p_organization_id
      and (v_is_admin or a.location_id = any(v_location_ids))
  ), '[]'::jsonb);
end;
$$;

create or replace function private.read_maintenance_for_app(p_organization_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_roles text[];
  v_location_ids uuid[];
  v_is_admin boolean;
  v_full boolean;
  v_operational boolean;
begin
  if private.must_change_password() then return '[]'::jsonb; end if;

  select m.roles,
         coalesce(array(
           select ml.location_id from public.membership_locations ml
           where ml.membership_id = m.id order by ml.location_id
         ), '{}'::uuid[])
    into v_roles, v_location_ids
  from public.organization_memberships m
  where m.organization_id = p_organization_id
    and m.user_id = (select auth.uid())
    and m.status = 'active'
  limit 1;

  if v_roles is null then return '[]'::jsonb; end if;
  v_is_admin := v_roles && array['owner','admin']::text[];
  v_full := v_roles && array['owner','admin','location_manager','maintenance']::text[];
  v_operational := v_roles && array['reception','housekeeping','security']::text[];
  if not (v_full or v_operational) then return '[]'::jsonb; end if;

  return coalesce((
    select jsonb_agg(
      (case when v_full then to_jsonb(mi)
       else to_jsonb(mi) || jsonb_build_object('cost', null) end)
      || jsonb_build_object(
        'organization_id', l.organization_id,
        'read_scope', case when v_full then 'full' else 'operational' end
      )
      order by mi.reported_at desc, mi.id
    )
    from public.maintenance_issues mi
    join public.locations l on l.id = mi.location_id
    where l.organization_id = p_organization_id
      and (v_is_admin or mi.location_id = any(v_location_ids))
  ), '[]'::jsonb);
end;
$$;

create or replace function private.read_stock_movements_for_app(p_organization_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_roles text[];
  v_location_ids uuid[];
  v_is_admin boolean;
  v_full boolean;
begin
  if private.must_change_password() then return '[]'::jsonb; end if;

  select m.roles,
         coalesce(array(
           select ml.location_id from public.membership_locations ml
           where ml.membership_id = m.id order by ml.location_id
         ), '{}'::uuid[])
    into v_roles, v_location_ids
  from public.organization_memberships m
  where m.organization_id = p_organization_id
    and m.user_id = (select auth.uid())
    and m.status = 'active'
  limit 1;

  if v_roles is null or coalesce(cardinality(v_roles), 0) = 0 then return '[]'::jsonb; end if;
  v_is_admin := v_roles && array['owner','admin']::text[];
  v_full := v_roles && array['owner','admin','location_manager']::text[];

  return coalesce((
    select jsonb_agg(
      (case when v_full then to_jsonb(sm)
       else to_jsonb(sm) || jsonb_build_object(
         'note', null,
         'booking_id', null,
         'task_id', null,
         'space_id', null,
         'maintenance_issue_id', null,
         'performed_by_person_id', null
       ) end)
      || jsonb_build_object(
        'organization_id', l.organization_id,
        'performed_by_person', case
          when performer.id is null then null
          else jsonb_build_object('name', performer.name)
        end,
        'performed_by_label', coalesce(performer.name, sm.performed_by_label),
        'read_scope', case when v_full then 'full' else 'operational' end
      )
      order by sm.created_at desc, sm.id
    )
    from public.stock_movements sm
    join public.locations l on l.id = sm.location_id
    left join public.people performer on performer.id = sm.performed_by_person_id
    where l.organization_id = p_organization_id
      and (v_is_admin or sm.location_id = any(v_location_ids))
  ), '[]'::jsonb);
end;
$$;

-- Scope tasks lookup explicitly so public.read_bookings_window_for_app can run SECURITY DEFINER.
create or replace function public.read_bookings_window_for_app(
  p_organization_id uuid,
  p_from timestamptz,
  p_to timestamptz
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(e.booking order by e.ord), '[]'::jsonb)
  from jsonb_array_elements(private.read_bookings_for_app(p_organization_id)) with ordinality as e(booking, ord)
  where (
      (e.booking->>'end_at')::timestamptz >= coalesce(p_from, '-infinity'::timestamptz)
      and (e.booking->>'start_at')::timestamptz <= coalesce(p_to, 'infinity'::timestamptz)
    )
    or e.booking->>'booking_status' = 'checked_in'
    or (e.booking->>'id')::uuid in (
      select t.booking_id
      from public.tasks t
      where t.booking_id is not null
        and t.status in ('todo', 'in_progress', 'blocked')
        and private.can_access_location(t.location_id)
    );
$$;

create or replace function public.read_stock_movements_recent_for_app(
  p_organization_id uuid,
  p_limit integer
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(recent.movement order by recent.ord), '[]'::jsonb)
  from (
    select e.movement, e.ord
    from jsonb_array_elements(private.read_stock_movements_for_app(p_organization_id)) with ordinality as e(movement, ord)
    order by e.ord
    limit least(greatest(coalesce(p_limit, 200), 1), 100000)
  ) as recent;
$$;

-- Atomic staff offboarding helper (only callable by the staff-accounts Edge Function's privileged DB connection).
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

  lock table public.organization_memberships, public.membership_invitations, public.membership_locations, public.membership_invitation_locations
  in share row exclusive mode;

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
  where organization_id = p_org and person_id = p_person;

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

-- Convert all public.* RPC wrappers to SECURITY DEFINER so authenticated never needs
-- direct EXECUTE on internal private.* mutation/helper functions.
alter function public.create_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric,text) security definer set search_path = '';
alter function public.update_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric,text,text) security definer set search_path = '';
alter function public.set_booking_status(uuid,text) security definer set search_path = '';
alter function public.record_stock_movement(uuid,uuid,text,numeric,text,uuid,uuid,text,text,uuid,uuid,uuid,uuid) security definer set search_path = '';
alter function public.bootstrap_first_organization(text,text,text,text,text) security definer set search_path = '';
alter function public.can_bootstrap_organization() security definer set search_path = '';
alter function public.complete_task_with_operations(uuid,text) security definer set search_path = '';
alter function public.log_activity(uuid,uuid,text,uuid,text,text,jsonb,jsonb) security definer set search_path = '';
alter function public.set_person_access(uuid,text,text[],uuid[]) security definer set search_path = '';
alter function public.claim_membership_invitation() security definer set search_path = '';
alter function public.create_task_with_checklist(uuid,uuid,uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,text,jsonb) security definer set search_path = '';
alter function public.update_task_core(uuid,uuid,uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,text) security definer set search_path = '';
alter function public.set_task_checklist_item_completed(uuid,boolean) security definer set search_path = '';
alter function public.create_maintenance_issue(uuid,uuid,uuid,text,uuid,text,text,text[]) security definer set search_path = '';
alter function public.set_maintenance_issue_status(uuid,text,text) security definer set search_path = '';
alter function public.assign_maintenance_issue(uuid,uuid) security definer set search_path = '';
alter function public.save_person_profile(uuid,uuid,text,text,text,text,text,text,text[],uuid[]) security definer set search_path = '';
alter function public.read_people_for_app(uuid) security definer set search_path = '';
alter function public.read_bookings_for_app(uuid) security definer set search_path = '';
alter function public.read_assets_for_app(uuid) security definer set search_path = '';
alter function public.read_maintenance_for_app(uuid) security definer set search_path = '';
alter function public.read_stock_movements_for_app(uuid) security definer set search_path = '';
alter function public.create_space(uuid,text,text,text,text,integer,text,text[],text[],text,text) security definer set search_path = '';
alter function public.update_space_definition(uuid,text,text,text,text,integer,text,text[],text[]) security definer set search_path = '';
alter function public.set_space_operational_status(uuid,text) security definer set search_path = '';
alter function public.set_space_housekeeping_status(uuid,text) security definer set search_path = '';

-- Revoke EXECUTE from PUBLIC, anon, authenticated on every private.* function
-- except the minimal RLS predicate helpers used directly in table policies.
do $$
declare
  v_fn record;
begin
  for v_fn in
    select p.oid::regprocedure as sig, p.proname
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', v_fn.sig);
    if v_fn.proname in ('is_org_member', 'is_org_admin', 'can_access_location', 'has_location_role', 'must_change_password') then
      execute format('grant execute on function %s to authenticated', v_fn.sig);
    end if;
  end loop;
end;
$$;

-- Close dangling table privilege and missing scope-immutability trigger.
revoke update on public.organization_memberships from authenticated;

drop trigger if exists inventory_settings_preserve_scope on public.location_inventory_settings;
create trigger inventory_settings_preserve_scope
before update on public.location_inventory_settings
for each row execute function private.prevent_scope_reassignment();
