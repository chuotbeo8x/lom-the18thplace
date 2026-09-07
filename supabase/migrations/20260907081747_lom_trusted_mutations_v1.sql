create or replace function private.has_location_role(target_location_id uuid, allowed_roles text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.locations l
    join public.organization_memberships m on m.organization_id=l.organization_id
      and m.user_id=(select auth.uid()) and m.status='active'
    where l.id=target_location_id
      and m.roles && allowed_roles
      and (m.roles && array['owner','admin']::text[] or exists (
        select 1 from public.membership_locations ml where ml.membership_id=m.id and ml.location_id=l.id
      ))
  );
$$;

create or replace function public.create_booking_with_spaces(
  p_location_id uuid, p_space_ids uuid[], p_customer_name text, p_start_at timestamptz, p_end_at timestamptz,
  p_type text default 'overnight', p_guest_count integer default 1, p_customer_email text default null,
  p_customer_phone text default null, p_source text default null, p_notes text default null,
  p_special_requests text default null, p_base_amount numeric default 0, p_cleaning_fee numeric default 0,
  p_tax_amount numeric default 0, p_discount_amount numeric default 0, p_total_amount numeric default 0,
  p_currency text default 'VND', p_deposit_amount numeric default 0
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_booking_id uuid; v_space_id uuid; v_person_id uuid; v_org_id uuid;
begin
  if not private.has_location_role(p_location_id, array['owner','admin','location_manager','reception']::text[]) then raise exception 'not authorized'; end if;
  if p_start_at >= p_end_at then raise exception 'invalid booking interval'; end if;
  if coalesce(array_length(p_space_ids,1),0)=0 then raise exception 'booking requires at least one space'; end if;
  select l.organization_id into v_org_id from public.locations l where l.id=p_location_id;
  select m.person_id into v_person_id from public.organization_memberships m where m.organization_id=v_org_id and m.user_id=(select auth.uid()) and m.status='active' limit 1;
  if exists(select 1 from unnest(p_space_ids) s(id) left join public.spaces sp on sp.id=s.id and sp.location_id=p_location_id where sp.id is null) then raise exception 'space does not belong to location'; end if;
  insert into public.bookings(location_id,customer_name,customer_email,customer_phone,guest_count,start_at,end_at,type,source,booking_status,payment_status,base_amount,cleaning_fee,tax_amount,discount_amount,total_amount,currency,deposit_amount,notes,special_requests,created_by_person_id)
  values(p_location_id,p_customer_name,p_customer_email,p_customer_phone,p_guest_count,p_start_at,p_end_at,p_type,p_source,'pending','unpaid',p_base_amount,p_cleaning_fee,p_tax_amount,p_discount_amount,p_total_amount,upper(p_currency)::char(3),p_deposit_amount,p_notes,p_special_requests,v_person_id) returning id into v_booking_id;
  foreach v_space_id in array p_space_ids loop
    insert into public.space_reservations(location_id,space_id,booking_id,reservation_kind,during,active)
    values(p_location_id,v_space_id,v_booking_id,'booking',tstzrange(p_start_at,p_end_at,'[)'),true);
  end loop;
  insert into public.activity_logs(organization_id,location_id,actor_user_id,actor_person_id,entity_type,entity_id,action,description)
  values(v_org_id,p_location_id,(select auth.uid()),v_person_id,'booking',v_booking_id,'BOOKING_CREATED','Booking created with reserved spaces');
  return v_booking_id;
end; $$;

create or replace function public.set_booking_status(p_booking_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_booking public.bookings%rowtype; v_org_id uuid; v_person_id uuid; v_active boolean;
begin
  select * into v_booking from public.bookings where id=p_booking_id for update;
  if not found then raise exception 'booking not found'; end if;
  if not private.has_location_role(v_booking.location_id,array['owner','admin','location_manager','reception']::text[]) then raise exception 'not authorized'; end if;
  if p_status not in ('draft','inquiry','pending','confirmed','checked_in','checked_out','cancelled','no_show') then raise exception 'invalid booking status'; end if;
  if not (
    (v_booking.booking_status='draft' and p_status in ('inquiry','pending','cancelled')) or
    (v_booking.booking_status='inquiry' and p_status in ('pending','confirmed','cancelled')) or
    (v_booking.booking_status='pending' and p_status in ('confirmed','cancelled','no_show')) or
    (v_booking.booking_status='confirmed' and p_status in ('checked_in','cancelled','no_show')) or
    (v_booking.booking_status='checked_in' and p_status='checked_out') or
    v_booking.booking_status=p_status
  ) then raise exception 'invalid booking status transition: % -> %',v_booking.booking_status,p_status; end if;
  v_active := p_status in ('pending','confirmed','checked_in');
  update public.bookings set booking_status=p_status,updated_at=now() where id=p_booking_id;
  update public.space_reservations set active=v_active,updated_at=now() where booking_id=p_booking_id and reservation_kind='booking';
  select l.organization_id into v_org_id from public.locations l where l.id=v_booking.location_id;
  select m.person_id into v_person_id from public.organization_memberships m where m.organization_id=v_org_id and m.user_id=(select auth.uid()) and m.status='active' limit 1;
  insert into public.activity_logs(organization_id,location_id,actor_user_id,actor_person_id,entity_type,entity_id,action,description,previous_data,new_data)
  values(v_org_id,v_booking.location_id,(select auth.uid()),v_person_id,'booking',p_booking_id,'BOOKING_STATUS_CHANGED','Booking status changed',jsonb_build_object('booking_status',v_booking.booking_status),jsonb_build_object('booking_status',p_status));
end; $$;

create or replace function public.record_stock_movement(
  p_location_id uuid,p_inventory_item_id uuid,p_type text,p_quantity numeric,p_unit text,
  p_from_stock_location_id uuid default null,p_to_stock_location_id uuid default null,p_reason text default null,p_note text default null,
  p_booking_id uuid default null,p_task_id uuid default null,p_space_id uuid default null,p_maintenance_issue_id uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid:=gen_random_uuid(); v_from numeric; v_to numeric; v_org_id uuid; v_person_id uuid;
begin
  if not private.has_location_role(p_location_id,array['owner','admin','location_manager','reception','housekeeping','maintenance']::text[]) then raise exception 'not authorized'; end if;
  if p_quantity<=0 then raise exception 'quantity must be positive'; end if;
  if p_type not in ('stock_in','stock_out','transfer','consumption','adjustment_in','adjustment_out','damaged','lost') then raise exception 'invalid movement type'; end if;
  if p_type='transfer' and (p_from_stock_location_id is null or p_to_stock_location_id is null or p_from_stock_location_id=p_to_stock_location_id) then raise exception 'transfer requires distinct source and destination'; end if;
  if p_type in ('stock_out','consumption','adjustment_out','damaged','lost') and p_from_stock_location_id is null then raise exception 'source stock location required'; end if;
  if p_type in ('stock_in','adjustment_in') and p_to_stock_location_id is null then raise exception 'destination stock location required'; end if;
  if p_from_stock_location_id is not null and not exists(select 1 from public.stock_locations where id=p_from_stock_location_id and location_id=p_location_id) then raise exception 'invalid source stock location'; end if;
  if p_to_stock_location_id is not null and not exists(select 1 from public.stock_locations where id=p_to_stock_location_id and location_id=p_location_id) then raise exception 'invalid destination stock location'; end if;
  if not exists(select 1 from public.inventory_items i join public.locations l on l.organization_id=i.organization_id where i.id=p_inventory_item_id and l.id=p_location_id) then raise exception 'inventory item not available to location organization'; end if;
  if p_from_stock_location_id is not null then
    insert into public.stock_balances(inventory_item_id,stock_location_id,quantity) values(p_inventory_item_id,p_from_stock_location_id,0) on conflict do nothing;
    select quantity into v_from from public.stock_balances where inventory_item_id=p_inventory_item_id and stock_location_id=p_from_stock_location_id for update;
    if v_from<p_quantity then raise exception 'insufficient stock'; end if;
    update public.stock_balances set quantity=quantity-p_quantity,updated_at=now() where inventory_item_id=p_inventory_item_id and stock_location_id=p_from_stock_location_id;
  end if;
  if p_to_stock_location_id is not null then
    insert into public.stock_balances(inventory_item_id,stock_location_id,quantity) values(p_inventory_item_id,p_to_stock_location_id,0) on conflict do nothing;
    perform 1 from public.stock_balances where inventory_item_id=p_inventory_item_id and stock_location_id=p_to_stock_location_id for update;
    update public.stock_balances set quantity=quantity+p_quantity,updated_at=now() where inventory_item_id=p_inventory_item_id and stock_location_id=p_to_stock_location_id;
  end if;
  select l.organization_id into v_org_id from public.locations l where l.id=p_location_id;
  select m.person_id into v_person_id from public.organization_memberships m where m.organization_id=v_org_id and m.user_id=(select auth.uid()) and m.status='active' limit 1;
  insert into public.stock_movements(id,location_id,inventory_item_id,type,from_stock_location_id,to_stock_location_id,quantity,unit,reason,note,booking_id,task_id,space_id,maintenance_issue_id,performed_by_person_id)
  values(v_id,p_location_id,p_inventory_item_id,p_type,p_from_stock_location_id,p_to_stock_location_id,p_quantity,p_unit,p_reason,p_note,p_booking_id,p_task_id,p_space_id,p_maintenance_issue_id,v_person_id);
  insert into public.activity_logs(organization_id,location_id,actor_user_id,actor_person_id,entity_type,entity_id,action,description)
  values(v_org_id,p_location_id,(select auth.uid()),v_person_id,'inventory',p_inventory_item_id,'STOCK_MOVEMENT_'||upper(p_type),'Stock movement recorded');
  return v_id;
end; $$;

revoke all on function public.create_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric) from public, anon;
grant execute on function public.create_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric) to authenticated;
revoke all on function public.set_booking_status(uuid,text) from public, anon;
grant execute on function public.set_booking_status(uuid,text) to authenticated;
revoke all on function public.record_stock_movement(uuid,uuid,text,numeric,text,uuid,uuid,text,text,uuid,uuid,uuid,uuid) from public, anon;
grant execute on function public.record_stock_movement(uuid,uuid,text,numeric,text,uuid,uuid,text,text,uuid,uuid,uuid,uuid) to authenticated;
revoke all on function private.has_location_role(uuid,text[]) from public;
grant execute on function private.has_location_role(uuid,text[]) to authenticated;
