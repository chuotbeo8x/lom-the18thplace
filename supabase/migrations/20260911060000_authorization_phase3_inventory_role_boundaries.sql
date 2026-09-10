-- Authorization Hardening Phase 3: Inventory, Location Manager & finance/report boundaries.
-- Organization remains the ownership boundary; Location remains the operational boundary.
-- Frontend capabilities are UX projections only. Database/RPC checks below are authoritative.

-- ---------------------------------------------------------------------------
-- Inventory catalog: categories and items are Organization-level definitions.
-- Only Owner/Admin may administer the Organization catalog.
-- ---------------------------------------------------------------------------

drop policy if exists inventory_items_insert on public.inventory_items;
drop policy if exists inventory_items_update on public.inventory_items;

create policy inventory_items_insert
on public.inventory_items
for insert
to authenticated
with check ((select private.is_org_admin(organization_id)));

create policy inventory_items_update
on public.inventory_items
for update
to authenticated
using ((select private.is_org_admin(organization_id)))
with check ((select private.is_org_admin(organization_id)));

-- inventory_categories already use private.is_org_admin() for INSERT/UPDATE.
-- No authenticated DELETE grant exists for either catalog table.

-- ---------------------------------------------------------------------------
-- Stock-location structure: retain Location-scoped RLS, but a stock location is
-- canonically owned by its Location and cannot be re-parented by direct UPDATE.
-- ---------------------------------------------------------------------------

create or replace function private.reject_stock_location_reparent()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.location_id is distinct from old.location_id then
    raise exception 'stock location cannot be moved between locations';
  end if;
  return new;
end;
$$;

revoke all on function private.reject_stock_location_reparent() from public, anon, authenticated;

drop trigger if exists stock_locations_reject_reparent on public.stock_locations;
create trigger stock_locations_reject_reparent
before update on public.stock_locations
for each row execute function private.reject_stock_location_reparent();

-- ---------------------------------------------------------------------------
-- Stock movement semantics.
-- Managerial stock authority is separate from ordinary operational consumption.
-- All endpoints remain inside one canonical Location; cross-Location transfer is
-- intentionally not a supported mutation in the current product model.
-- ---------------------------------------------------------------------------

create or replace function private.record_stock_movement(
  p_location_id uuid,
  p_inventory_item_id uuid,
  p_type text,
  p_quantity numeric,
  p_unit text,
  p_from_stock_location_id uuid default null,
  p_to_stock_location_id uuid default null,
  p_reason text default null,
  p_note text default null,
  p_booking_id uuid default null,
  p_task_id uuid default null,
  p_space_id uuid default null,
  p_maintenance_issue_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
  v_from numeric;
  v_org_id uuid;
  v_person_id uuid;
  v_is_stock_manager boolean;
  v_is_operational_consumer boolean;
begin
  if p_type not in ('stock_in','stock_out','transfer','consumption','adjustment_in','adjustment_out','damaged','lost') then
    raise exception 'invalid movement type';
  end if;

  v_is_stock_manager := private.has_location_role(
    p_location_id,
    array['owner','admin','location_manager']::text[]
  );
  v_is_operational_consumer := private.has_location_role(
    p_location_id,
    array['reception','housekeeping','maintenance']::text[]
  );

  if p_type = 'consumption' then
    if not (v_is_stock_manager or v_is_operational_consumer) then
      raise exception 'not authorized to consume stock';
    end if;
  elsif not v_is_stock_manager then
    raise exception 'not authorized for stock movement type %', p_type;
  end if;

  if p_type in ('stock_in','adjustment_in') and p_from_stock_location_id is not null then
    raise exception 'incoming movement cannot have source';
  end if;
  if p_type in ('stock_out','consumption','adjustment_out','damaged','lost') and p_to_stock_location_id is not null then
    raise exception 'outgoing movement cannot have destination';
  end if;
  if p_quantity <= 0 then raise exception 'quantity must be positive'; end if;
  if p_type='transfer' and (
    p_from_stock_location_id is null
    or p_to_stock_location_id is null
    or p_from_stock_location_id=p_to_stock_location_id
  ) then
    raise exception 'transfer requires distinct source and destination';
  end if;
  if p_type in ('stock_out','consumption','adjustment_out','damaged','lost') and p_from_stock_location_id is null then
    raise exception 'source stock location required';
  end if;
  if p_type in ('stock_in','adjustment_in') and p_to_stock_location_id is null then
    raise exception 'destination stock location required';
  end if;

  select l.organization_id into v_org_id
  from public.locations l
  where l.id=p_location_id;
  if v_org_id is null then raise exception 'location not found'; end if;

  if p_from_stock_location_id is not null and not exists(
    select 1 from public.stock_locations
    where id=p_from_stock_location_id and location_id=p_location_id
  ) then
    raise exception 'invalid source stock location';
  end if;
  if p_to_stock_location_id is not null and not exists(
    select 1 from public.stock_locations
    where id=p_to_stock_location_id and location_id=p_location_id
  ) then
    raise exception 'invalid destination stock location';
  end if;
  if not exists(
    select 1 from public.inventory_items i
    where i.id=p_inventory_item_id and i.organization_id=v_org_id
  ) then
    raise exception 'inventory item not available to location organization';
  end if;

  if p_booking_id is not null and not exists(
    select 1 from public.bookings where id=p_booking_id and location_id=p_location_id
  ) then raise exception 'booking reference does not belong to location'; end if;
  if p_task_id is not null and not exists(
    select 1 from public.tasks where id=p_task_id and location_id=p_location_id
  ) then raise exception 'task reference does not belong to location'; end if;
  if p_space_id is not null and not exists(
    select 1 from public.spaces where id=p_space_id and location_id=p_location_id
  ) then raise exception 'space reference does not belong to location'; end if;
  if p_maintenance_issue_id is not null and not exists(
    select 1 from public.maintenance_issues where id=p_maintenance_issue_id and location_id=p_location_id
  ) then raise exception 'maintenance issue reference does not belong to location'; end if;

  if p_from_stock_location_id is not null then
    insert into public.stock_balances(inventory_item_id,stock_location_id,quantity)
    values(p_inventory_item_id,p_from_stock_location_id,0)
    on conflict do nothing;
    select quantity into v_from
    from public.stock_balances
    where inventory_item_id=p_inventory_item_id
      and stock_location_id=p_from_stock_location_id
    for update;
    if v_from < p_quantity then raise exception 'insufficient stock'; end if;
    update public.stock_balances
      set quantity=quantity-p_quantity,updated_at=now()
    where inventory_item_id=p_inventory_item_id
      and stock_location_id=p_from_stock_location_id;
  end if;

  if p_to_stock_location_id is not null then
    insert into public.stock_balances(inventory_item_id,stock_location_id,quantity)
    values(p_inventory_item_id,p_to_stock_location_id,0)
    on conflict do nothing;
    perform 1
    from public.stock_balances
    where inventory_item_id=p_inventory_item_id
      and stock_location_id=p_to_stock_location_id
    for update;
    update public.stock_balances
      set quantity=quantity+p_quantity,updated_at=now()
    where inventory_item_id=p_inventory_item_id
      and stock_location_id=p_to_stock_location_id;
  end if;

  select m.person_id into v_person_id
  from public.organization_memberships m
  where m.organization_id=v_org_id
    and m.user_id=(select auth.uid())
    and m.status='active'
  limit 1;

  insert into public.stock_movements(
    id,location_id,inventory_item_id,type,from_stock_location_id,to_stock_location_id,
    quantity,unit,reason,note,booking_id,task_id,space_id,maintenance_issue_id,performed_by_person_id
  ) values(
    v_id,p_location_id,p_inventory_item_id,p_type,p_from_stock_location_id,p_to_stock_location_id,
    p_quantity,p_unit,p_reason,p_note,p_booking_id,p_task_id,p_space_id,p_maintenance_issue_id,v_person_id
  );

  insert into public.activity_logs(
    organization_id,location_id,actor_user_id,actor_person_id,entity_type,entity_id,action,description
  ) values(
    v_org_id,p_location_id,(select auth.uid()),v_person_id,'inventory',p_inventory_item_id,
    'STOCK_MOVEMENT_'||upper(p_type),'Stock movement recorded'
  );
  return v_id;
end;
$$;

-- Direct balance/history writes stay revoked by the canonical inventory mutation
-- boundary. Restate least privilege so later grants cannot be mistaken as Phase 3.
revoke insert, update, delete on public.stock_balances from authenticated;
revoke insert, update, delete on public.stock_movements from authenticated;

-- ---------------------------------------------------------------------------
-- Location Manager: updating assigned Location metadata is supported, but direct
-- table UPDATE is removed so organization_id can never be changed through a broad
-- row policy. Creation remains Owner/Admin through locations_admin_insert.
-- ---------------------------------------------------------------------------

create or replace function private.update_location_operational(
  p_location_id uuid,
  p_name text,
  p_code text,
  p_type text,
  p_description text default null,
  p_address text default null,
  p_contact_phone text default null,
  p_contact_email text default null,
  p_cover_image_url text default null,
  p_timezone text default 'Asia/Bangkok',
  p_default_check_in_time time default null,
  p_default_check_out_time time default null,
  p_status text default 'active'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists(select 1 from public.locations where id=p_location_id) then
    raise exception 'location not found';
  end if;
  if not private.has_location_role(
    p_location_id,
    array['owner','admin','location_manager']::text[]
  ) then
    raise exception 'not authorized to update location';
  end if;
  if p_status not in ('active','inactive','maintenance') then
    raise exception 'invalid location status';
  end if;
  if nullif(trim(p_name),'') is null or nullif(trim(p_code),'') is null then
    raise exception 'location name and code are required';
  end if;

  update public.locations
  set name=trim(p_name),
      code=trim(p_code),
      type=p_type,
      description=nullif(trim(p_description),''),
      address=nullif(trim(p_address),''),
      contact_phone=nullif(trim(p_contact_phone),''),
      contact_email=nullif(trim(p_contact_email),''),
      cover_image_url=nullif(trim(p_cover_image_url),''),
      timezone=p_timezone,
      default_check_in_time=p_default_check_in_time,
      default_check_out_time=p_default_check_out_time,
      status=p_status,
      updated_at=now()
  where id=p_location_id;
end;
$$;

create or replace function public.update_location_operational(
  p_location_id uuid,
  p_name text,
  p_code text,
  p_type text,
  p_description text default null,
  p_address text default null,
  p_contact_phone text default null,
  p_contact_email text default null,
  p_cover_image_url text default null,
  p_timezone text default 'Asia/Bangkok',
  p_default_check_in_time time default null,
  p_default_check_out_time time default null,
  p_status text default 'active'
)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.update_location_operational(
    p_location_id,p_name,p_code,p_type,p_description,p_address,p_contact_phone,p_contact_email,
    p_cover_image_url,p_timezone,p_default_check_in_time,p_default_check_out_time,p_status
  );
$$;

revoke update on public.locations from authenticated;
drop policy if exists locations_manager_update on public.locations;

revoke all on function private.update_location_operational(uuid,text,text,text,text,text,text,text,text,text,time,time,text)
from public, anon;
grant execute on function private.update_location_operational(uuid,text,text,text,text,text,text,text,text,text,time,time,text)
to authenticated;

revoke all on function public.update_location_operational(uuid,text,text,text,text,text,text,text,text,text,time,time,text)
from public, anon;
grant execute on function public.update_location_operational(uuid,text,text,text,text,text,text,text,text,text,time,time,text)
to authenticated;

-- Organization settings remain governed by organizations_admin_update, which is
-- Owner/Admin-only. There is no standalone Finance/Reports mutation surface in
-- the current canonical schema; Phase 3 intentionally does not create one.
