create or replace function private.update_booking_with_spaces(
  p_booking_id uuid,
  p_space_ids uuid[],
  p_customer_name text,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_type text,
  p_guest_count integer,
  p_customer_email text default null,
  p_customer_phone text default null,
  p_customer_identification text default null,
  p_source text default null,
  p_booking_status text default 'pending',
  p_payment_status text default 'unpaid',
  p_base_amount numeric default 0,
  p_cleaning_fee numeric default 0,
  p_tax_amount numeric default 0,
  p_discount_amount numeric default 0,
  p_total_amount numeric default 0,
  p_currency text default 'VND',
  p_deposit_amount numeric default 0,
  p_notes text default null,
  p_special_requests text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings%rowtype;
  v_space_id uuid;
  v_active boolean;
begin
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'booking not found'; end if;

  if not private.has_location_role(v_booking.location_id, array['owner','admin','location_manager','reception']::text[]) then
    raise exception 'not authorized';
  end if;

  if p_start_at >= p_end_at then raise exception 'invalid booking interval'; end if;
  if coalesce(array_length(p_space_ids, 1), 0) = 0 then raise exception 'booking requires at least one space'; end if;
  if p_booking_status <> v_booking.booking_status then
    raise exception 'booking status must be changed through set_booking_status';
  end if;
  if p_payment_status not in ('unpaid','partial','paid','refunded') then raise exception 'invalid payment status'; end if;
  if p_type not in ('overnight','day_use','event','internal','maintenance_block') then raise exception 'invalid booking type'; end if;
  if p_guest_count <= 0 then raise exception 'guest count must be positive'; end if;

  if exists(
    select 1
    from unnest(p_space_ids) s(id)
    left join public.spaces sp on sp.id = s.id and sp.location_id = v_booking.location_id
    where sp.id is null
  ) then
    raise exception 'space does not belong to booking location';
  end if;

  v_active := v_booking.booking_status in ('pending','confirmed','checked_in');

  delete from public.space_reservations
  where booking_id = p_booking_id and reservation_kind = 'booking';

  update public.bookings
  set customer_name = p_customer_name,
      customer_email = p_customer_email,
      customer_phone = p_customer_phone,
      customer_identification = p_customer_identification,
      guest_count = p_guest_count,
      start_at = p_start_at,
      end_at = p_end_at,
      type = p_type,
      source = p_source,
      payment_status = p_payment_status,
      base_amount = p_base_amount,
      cleaning_fee = p_cleaning_fee,
      tax_amount = p_tax_amount,
      discount_amount = p_discount_amount,
      total_amount = p_total_amount,
      currency = upper(p_currency)::char(3),
      deposit_amount = p_deposit_amount,
      notes = p_notes,
      special_requests = p_special_requests,
      updated_at = now()
  where id = p_booking_id;

  foreach v_space_id in array p_space_ids loop
    insert into public.space_reservations(location_id, space_id, booking_id, reservation_kind, during, active)
    values(v_booking.location_id, v_space_id, p_booking_id, 'booking', tstzrange(p_start_at, p_end_at, '[)'), v_active);
  end loop;
end;
$$;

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
begin
  if not private.has_location_role(p_location_id,array['owner','admin','location_manager','reception','housekeeping','maintenance']::text[]) then raise exception 'not authorized'; end if;
  if p_quantity <= 0 then raise exception 'quantity must be positive'; end if;
  if p_type not in ('stock_in','stock_out','transfer','consumption','adjustment_in','adjustment_out','damaged','lost') then raise exception 'invalid movement type'; end if;
  if p_type='transfer' and (p_from_stock_location_id is null or p_to_stock_location_id is null or p_from_stock_location_id=p_to_stock_location_id) then raise exception 'transfer requires distinct source and destination'; end if;
  if p_type in ('stock_out','consumption','adjustment_out','damaged','lost') and p_from_stock_location_id is null then raise exception 'source stock location required'; end if;
  if p_type in ('stock_in','adjustment_in') and p_to_stock_location_id is null then raise exception 'destination stock location required'; end if;

  select l.organization_id into v_org_id from public.locations l where l.id=p_location_id;
  if v_org_id is null then raise exception 'location not found'; end if;

  if p_from_stock_location_id is not null and not exists(select 1 from public.stock_locations where id=p_from_stock_location_id and location_id=p_location_id) then raise exception 'invalid source stock location'; end if;
  if p_to_stock_location_id is not null and not exists(select 1 from public.stock_locations where id=p_to_stock_location_id and location_id=p_location_id) then raise exception 'invalid destination stock location'; end if;
  if not exists(select 1 from public.inventory_items i where i.id=p_inventory_item_id and i.organization_id=v_org_id) then raise exception 'inventory item not available to location organization'; end if;

  if p_booking_id is not null and not exists(select 1 from public.bookings where id=p_booking_id and location_id=p_location_id) then raise exception 'booking reference does not belong to location'; end if;
  if p_task_id is not null and not exists(select 1 from public.tasks where id=p_task_id and location_id=p_location_id) then raise exception 'task reference does not belong to location'; end if;
  if p_space_id is not null and not exists(select 1 from public.spaces where id=p_space_id and location_id=p_location_id) then raise exception 'space reference does not belong to location'; end if;
  if p_maintenance_issue_id is not null and not exists(select 1 from public.maintenance_issues where id=p_maintenance_issue_id and location_id=p_location_id) then raise exception 'maintenance issue reference does not belong to location'; end if;

  if p_from_stock_location_id is not null then
    insert into public.stock_balances(inventory_item_id,stock_location_id,quantity)
    values(p_inventory_item_id,p_from_stock_location_id,0)
    on conflict do nothing;
    select quantity into v_from from public.stock_balances
      where inventory_item_id=p_inventory_item_id and stock_location_id=p_from_stock_location_id
      for update;
    if v_from < p_quantity then raise exception 'insufficient stock'; end if;
    update public.stock_balances
      set quantity=quantity-p_quantity,updated_at=now()
      where inventory_item_id=p_inventory_item_id and stock_location_id=p_from_stock_location_id;
  end if;

  if p_to_stock_location_id is not null then
    insert into public.stock_balances(inventory_item_id,stock_location_id,quantity)
    values(p_inventory_item_id,p_to_stock_location_id,0)
    on conflict do nothing;
    perform 1 from public.stock_balances
      where inventory_item_id=p_inventory_item_id and stock_location_id=p_to_stock_location_id
      for update;
    update public.stock_balances
      set quantity=quantity+p_quantity,updated_at=now()
      where inventory_item_id=p_inventory_item_id and stock_location_id=p_to_stock_location_id;
  end if;

  select m.person_id into v_person_id from public.organization_memberships m
    where m.organization_id=v_org_id and m.user_id=(select auth.uid()) and m.status='active' limit 1;

  insert into public.stock_movements(
    id,location_id,inventory_item_id,type,from_stock_location_id,to_stock_location_id,
    quantity,unit,reason,note,booking_id,task_id,space_id,maintenance_issue_id,performed_by_person_id
  ) values(
    v_id,p_location_id,p_inventory_item_id,p_type,p_from_stock_location_id,p_to_stock_location_id,
    p_quantity,p_unit,p_reason,p_note,p_booking_id,p_task_id,p_space_id,p_maintenance_issue_id,v_person_id
  );

  insert into public.activity_logs(organization_id,location_id,actor_user_id,actor_person_id,entity_type,entity_id,action,description)
  values(v_org_id,p_location_id,(select auth.uid()),v_person_id,'inventory',p_inventory_item_id,'STOCK_MOVEMENT_'||upper(p_type),'Stock movement recorded');
  return v_id;
end;
$$;
