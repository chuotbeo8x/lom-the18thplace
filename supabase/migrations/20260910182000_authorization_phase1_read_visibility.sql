-- Authorization Hardening Phase 1: authoritative read visibility and data minimization.
-- Canonical data remains in the existing tables. Restricted browser reads use trusted,
-- role-aware projections so sensitive fields are never delivered merely to be hidden by UI.

-- People/access: non-admin users may only read their own canonical profile/membership
-- records directly. Coworker presentation goes through read_people_for_app().
drop policy if exists people_select on public.people;
create policy people_select on public.people
for select to authenticated
using (
  (select private.is_org_admin(organization_id))
  or exists (
    select 1
    from public.organization_memberships m
    where m.organization_id = people.organization_id
      and m.person_id = people.id
      and m.user_id = (select auth.uid())
  )
);

drop policy if exists memberships_select on public.organization_memberships;
create policy memberships_select on public.organization_memberships
for select to authenticated
using (
  user_id = (select auth.uid())
  or (select private.is_org_admin(organization_id))
);

drop policy if exists membership_locations_select on public.membership_locations;
create policy membership_locations_select on public.membership_locations
for select to authenticated
using (exists (
  select 1
  from public.organization_memberships m
  where m.id = membership_locations.membership_id
    and (
      m.user_id = (select auth.uid())
      or (select private.is_org_admin(m.organization_id))
    )
));

-- Full Booking rows contain guest PII, identity, private notes and financial values.
-- Only roles whose current workflow requires the complete Booking may SELECT them raw.
drop policy if exists bookings_select on public.bookings;
create policy bookings_select on public.bookings
for select to authenticated
using ((select private.has_location_role(
  location_id,
  array['owner','admin','location_manager','reception']::text[]
)));

-- Reservation rows do not contain guest PII, but expose Booking existence and occupancy.
-- Keep them to roles with a current occupancy/guest-operations requirement.
drop policy if exists reservations_select on public.space_reservations;
create policy reservations_select on public.space_reservations
for select to authenticated
using ((select private.has_location_role(
  location_id,
  array['owner','admin','location_manager','reception','housekeeping','maintenance','security']::text[]
)));

-- Procurement/private values are held on Asset rows. Maintenance retains full Asset reads
-- because its current supported edit workflow writes those fields; other operational roles
-- receive a minimized reference projection instead of the raw row.
drop policy if exists assets_select on public.assets;
create policy assets_select on public.assets
for select to authenticated
using ((select private.has_location_role(
  location_id,
  array['owner','admin','location_manager','maintenance']::text[]
)));

-- Maintenance cost is sensitive and unused by the restricted operational UI. Keep full raw
-- rows to management/maintenance and expose a cost-redacted projection where needed.
drop policy if exists maintenance_select on public.maintenance_issues;
create policy maintenance_select on public.maintenance_issues
for select to authenticated
using ((select private.has_location_role(
  location_id,
  array['owner','admin','location_manager','maintenance']::text[]
)));

-- Stock movement rows include notes, canonical reference IDs and actor Person IDs.
-- Management receives raw rows; other currently supported stock-history roles use a
-- projection without those internal/private fields.
drop policy if exists stock_movements_select on public.stock_movements;
create policy stock_movements_select on public.stock_movements
for select to authenticated
using ((select private.has_location_role(
  location_id,
  array['owner','admin','location_manager']::text[]
)));

-- Activity can contain actor identity plus previous/new JSON snapshots. It is not a general
-- staff feed. Owner/Admin receive Organization-wide Activity; Location Manager receives only
-- Activity for assigned Locations. Organization-level Activity is admin-only.
drop policy if exists activity_logs_select on public.activity_logs;
create policy activity_logs_select on public.activity_logs
for select to authenticated
using (
  (select private.is_org_admin(organization_id))
  or (
    location_id is not null
    and (select private.has_location_role(location_id, array['location_manager']::text[]))
  )
);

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

create or replace function public.read_people_for_app(p_organization_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select private.read_people_for_app(p_organization_id);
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

create or replace function public.read_bookings_for_app(p_organization_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select private.read_bookings_for_app(p_organization_id);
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

create or replace function public.read_assets_for_app(p_organization_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$ select private.read_assets_for_app(p_organization_id); $$;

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

create or replace function public.read_maintenance_for_app(p_organization_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$ select private.read_maintenance_for_app(p_organization_id); $$;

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

create or replace function public.read_stock_movements_for_app(p_organization_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$ select private.read_stock_movements_for_app(p_organization_id); $$;

revoke all on function private.read_people_for_app(uuid) from public, anon;
revoke all on function private.read_bookings_for_app(uuid) from public, anon;
revoke all on function private.read_assets_for_app(uuid) from public, anon;
revoke all on function private.read_maintenance_for_app(uuid) from public, anon;
revoke all on function private.read_stock_movements_for_app(uuid) from public, anon;
grant execute on function private.read_people_for_app(uuid) to authenticated;
grant execute on function private.read_bookings_for_app(uuid) to authenticated;
grant execute on function private.read_assets_for_app(uuid) to authenticated;
grant execute on function private.read_maintenance_for_app(uuid) to authenticated;
grant execute on function private.read_stock_movements_for_app(uuid) to authenticated;

revoke all on function public.read_people_for_app(uuid) from public, anon;
revoke all on function public.read_bookings_for_app(uuid) from public, anon;
revoke all on function public.read_assets_for_app(uuid) from public, anon;
revoke all on function public.read_maintenance_for_app(uuid) from public, anon;
revoke all on function public.read_stock_movements_for_app(uuid) from public, anon;
grant execute on function public.read_people_for_app(uuid) to authenticated;
grant execute on function public.read_bookings_for_app(uuid) to authenticated;
grant execute on function public.read_assets_for_app(uuid) to authenticated;
grant execute on function public.read_maintenance_for_app(uuid) to authenticated;
grant execute on function public.read_stock_movements_for_app(uuid) to authenticated;

-- Postgres Changes cannot RLS-filter DELETE payloads. This application treats Realtime as an
-- invalidation signal and always re-reads canonical state, so publishing INSERT/UPDATE only
-- preserves supported freshness while eliminating cross-scope deleted-row identifier leakage.
do $$
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime') then
    execute 'alter publication supabase_realtime set (publish = ''insert, update'')';
  end if;
end;
$$;
