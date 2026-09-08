-- Post-merge reproduced integrity regressions. No remote DDL is applied by this file.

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

  perform pg_advisory_xact_lock(180018);
  if exists (select 1 from public.organizations) then
    raise exception 'organization bootstrap already completed';
  end if;

  insert into public.organizations(name, code)
  values(trim(p_organization_name), lower(trim(p_organization_code)))
  returning id into v_org_id;

  insert into public.people(organization_id, name, email, phone, status)
  values(v_org_id, trim(p_person_name), nullif(trim(p_person_email), ''), nullif(trim(p_person_phone), ''), 'active')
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

create or replace function public.bootstrap_first_organization(p_organization_name text,p_organization_code text,p_person_name text,p_person_email text default null,p_person_phone text default null)
returns jsonb language sql security invoker set search_path='' as $$ select private.bootstrap_first_organization(p_organization_name,p_organization_code,p_person_name,p_person_email,p_person_phone); $$;
revoke all on function private.bootstrap_first_organization(text,text,text,text,text) from public,anon;
grant execute on function private.bootstrap_first_organization(text,text,text,text,text) to authenticated;
drop policy if exists organizations_bootstrap_insert on public.organizations;
drop policy if exists memberships_bootstrap_insert on public.organization_memberships;
revoke insert on public.organizations, public.organization_memberships from authenticated;

create or replace function private.set_booking_status_with_operations(p_booking_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings%rowtype;
begin
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'booking not found'; end if;

  if not private.has_location_role(v_booking.location_id,array['owner','admin','location_manager','reception']::text[]) then raise exception 'not authorized'; end if;
  if v_booking.booking_status = p_status then return; end if;
  if p_status = 'checked_in' and exists (
    select 1 from public.spaces s join public.space_reservations r on r.space_id=s.id
    where r.booking_id=p_booking_id and (s.operational_status <> 'active' or s.occupancy_status='occupied')
  ) then raise exception 'space is not ready for check-in'; end if;
  perform private.set_booking_status(p_booking_id, p_status);

  if p_status = 'checked_in' then
    update public.spaces s
      set occupancy_status = 'occupied', updated_at = now()
    where s.id in (select r.space_id from public.space_reservations r where r.booking_id = p_booking_id and r.reservation_kind = 'booking');
  elsif p_status = 'checked_out' then
    update public.spaces s
      set occupancy_status = 'vacant', housekeeping_status = 'dirty', updated_at = now()
    where s.id in (select r.space_id from public.space_reservations r where r.booking_id = p_booking_id and r.reservation_kind = 'booking');
    perform private.ensure_booking_operational_tasks(p_booking_id);
    update public.tasks set status = 'todo', completed_at = null, updated_at = now()
      where booking_id = p_booking_id and system_key = 'booking_post_checkout';
  elsif p_status in ('cancelled','no_show') then
    update public.spaces s
      set occupancy_status = 'vacant', updated_at = now()
    where s.id in (select r.space_id from public.space_reservations r where r.booking_id = p_booking_id and r.reservation_kind = 'booking')
      and s.occupancy_status <> 'occupied';
  end if;
end;
$$;

create or replace function private.complete_task_with_operations(p_task_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks%rowtype;
  v_org_id uuid;
  v_person_id uuid;
begin
  select * into v_task from public.tasks where id=p_task_id for update;
  if not found then raise exception 'task not found'; end if;
  if not private.has_location_role(v_task.location_id,array['owner','admin','location_manager','reception','housekeeping','maintenance','security','collaborator']::text[]) then raise exception 'not authorized'; end if;

  if v_task.status='completed' then return; end if;
  if v_task.status='cancelled' then raise exception 'cancelled task cannot be completed'; end if;
  if v_task.system_key='booking_post_checkout' and not exists(select 1 from public.bookings where id=v_task.booking_id and booking_status='checked_out') then raise exception 'booking must be checked out before turnover completion'; end if;

  update public.tasks
    set status='completed', completion_note=coalesce(p_note,completion_note), completed_at=now(), updated_at=now()
  where id=p_task_id;

  if v_task.type='housekeeping' and v_task.space_id is not null then
    update public.spaces set housekeeping_status='clean',updated_at=now()
    where id=v_task.space_id or (v_task.system_key='booking_post_checkout' and id in
      (select space_id from public.space_reservations where booking_id=v_task.booking_id and reservation_kind='booking'));
  end if;

  select organization_id into v_org_id from public.locations where id=v_task.location_id;
  select person_id into v_person_id from public.organization_memberships where organization_id=v_org_id and user_id=(select auth.uid()) and status='active' limit 1;
  insert into public.activity_logs(organization_id,location_id,actor_user_id,actor_person_id,entity_type,entity_id,action,description)
  values(v_org_id,v_task.location_id,(select auth.uid()),v_person_id,'task',p_task_id,'TASK_COMPLETED','Task completed');
end;
$$;

create or replace function private.update_task_core(
  p_task_id uuid,
  p_space_id uuid,
  p_booking_id uuid,
  p_asset_id uuid,
  p_maintenance_issue_id uuid,
  p_title text,
  p_description text,
  p_type text,
  p_priority text,
  p_assigned_to_person_id uuid,
  p_due_at timestamptz,
  p_status text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks%rowtype;
  v_org_id uuid;
  v_person_id uuid;
begin
  select * into v_task from public.tasks where id=p_task_id for update;
  if not found then raise exception 'task not found'; end if;
  if not private.has_location_role(v_task.location_id,array['owner','admin','location_manager','reception','housekeeping','maintenance','security','collaborator']::text[]) then raise exception 'not authorized'; end if;
  if v_task.status in ('completed','cancelled') then raise exception 'terminal task cannot be edited'; end if;
  if v_task.system_key is not null and (p_space_id is distinct from v_task.space_id or p_booking_id is distinct from v_task.booking_id or p_type is distinct from v_task.type) then raise exception 'generated task linkage and type are immutable'; end if;
  if p_status = 'completed' then raise exception 'task completion must use complete_task_with_operations'; end if;
  perform private.validate_task_refs(v_task.location_id,p_space_id,p_booking_id,p_asset_id,p_maintenance_issue_id,p_assigned_to_person_id);

  update public.tasks set
    space_id=p_space_id,
    booking_id=p_booking_id,
    asset_id=p_asset_id,
    maintenance_issue_id=p_maintenance_issue_id,
    title=trim(p_title),
    description=nullif(trim(p_description),''),
    type=p_type,
    priority=p_priority,
    assigned_to_person_id=p_assigned_to_person_id,
    due_at=p_due_at,
    status=p_status,
    updated_at=now()
  where id=p_task_id;

  select organization_id into v_org_id from public.locations where id=v_task.location_id;
  select person_id into v_person_id from public.organization_memberships where organization_id=v_org_id and user_id=(select auth.uid()) and status='active' limit 1;
  insert into public.activity_logs(organization_id,location_id,actor_user_id,actor_person_id,entity_type,entity_id,action,description)
  values(v_org_id,v_task.location_id,(select auth.uid()),v_person_id,'task',p_task_id,'TASK_UPDATED','Task updated');
end;
$$;

create or replace function private.set_maintenance_issue_status(p_issue_id uuid,p_status text,p_resolution text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_issue public.maintenance_issues%rowtype;
begin
  select * into v_issue from public.maintenance_issues where id=p_issue_id for update;
  if not found then raise exception 'maintenance issue not found'; end if;
  if not private.has_location_role(v_issue.location_id,array['owner','admin','location_manager','reception','housekeeping','maintenance','security']::text[]) then raise exception 'not authorized'; end if;
  if p_status not in ('reported','triaged','assigned','in_progress','resolved','closed') then raise exception 'invalid issue status'; end if;

  if v_issue.status=p_status then return; end if;
  if v_issue.status='closed' or (v_issue.status='resolved' and p_status <> 'closed') then raise exception 'terminal maintenance issue cannot be reopened'; end if;
  update public.maintenance_issues
    set status=p_status,
        resolution=coalesce(p_resolution,resolution),
        resolved_at=case when p_status='resolved' then now() else resolved_at end,
        closed_at=case when p_status='closed' then now() else closed_at end,
        updated_at=now()
  where id=p_issue_id;

  if p_status in ('resolved','closed') then
    update public.space_reservations set active=false,updated_at=now() where maintenance_issue_id=p_issue_id and reservation_kind='maintenance';
    if v_issue.space_id is not null and not exists(
      select 1 from public.space_reservations r
      where r.space_id=v_issue.space_id and r.reservation_kind='maintenance' and r.active and r.maintenance_issue_id<>p_issue_id
    ) then
      update public.spaces set operational_status='active',updated_at=now() where id=v_issue.space_id and operational_status='maintenance';
    end if;
  end if;
  perform private.append_activity((select organization_id from public.locations where id=v_issue.location_id),v_issue.location_id,'issue',p_issue_id,'ISSUE_STATUS_CHANGED','Changed maintenance status to '||p_status);
end;
$$;

create or replace function private.create_maintenance_issue(
  p_location_id uuid,
  p_space_id uuid,
  p_asset_id uuid,
  p_reported_by_label text,
  p_assigned_to_person_id uuid,
  p_severity text,
  p_description text,
  p_images text[] default '{}'
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
  v_person_id uuid;
  v_org_id uuid;
begin
  if not private.has_location_role(p_location_id,array['owner','admin','location_manager','reception','housekeeping','maintenance','security']::text[]) then raise exception 'not authorized'; end if;
  if p_severity not in ('low','normal','high','critical') then raise exception 'invalid severity'; end if;
  if p_space_id is not null and not exists(select 1 from public.spaces where id=p_space_id and location_id=p_location_id) then raise exception 'space does not belong to location'; end if;
  if p_asset_id is not null and not exists(select 1 from public.assets where id=p_asset_id and location_id=p_location_id) then raise exception 'asset does not belong to location'; end if;

  select organization_id into v_org_id from public.locations where id=p_location_id;
  if p_assigned_to_person_id is not null and not exists(select 1 from public.people where id=p_assigned_to_person_id and organization_id=v_org_id) then raise exception 'assignee does not belong to organization'; end if;
  select person_id into v_person_id from public.organization_memberships where organization_id=v_org_id and user_id=(select auth.uid()) and status='active' limit 1;

  insert into public.maintenance_issues(id,location_id,space_id,asset_id,reported_by_person_id,reported_by_label,assigned_to_person_id,severity,description,images,status)
  values(v_id,p_location_id,p_space_id,p_asset_id,v_person_id,nullif(trim(p_reported_by_label),''),p_assigned_to_person_id,p_severity,p_description,coalesce(p_images,'{}'),'reported');

  if p_severity='critical' and p_space_id is not null then
    insert into public.space_reservations(location_id,space_id,maintenance_issue_id,reservation_kind,during,active,note)
    values(p_location_id,p_space_id,v_id,'maintenance',tstzrange(now(),'infinity','[)'),true,'Critical maintenance block');
    update public.spaces set operational_status='maintenance',updated_at=now() where id=p_space_id;
  end if;

  -- Preserve the existing automatically generated repair task, atomically with
  -- issue/reservation creation. The browser must not create a second task.
  perform private.create_task_with_checklist(p_location_id,p_space_id,null,p_asset_id,v_id,
    'Khắc phục sự cố: '||left(p_description,40),p_description,'maintenance',
    case p_severity when 'critical' then 'urgent' when 'high' then 'high' else 'normal' end,
    p_assigned_to_person_id,now()+interval '1 day','todo',
    '[{"text":"Chẩn đoán sự cố & tiến hành sửa chữa","completed":false}]'::jsonb);
  insert into public.activity_logs(organization_id,location_id,actor_user_id,actor_person_id,entity_type,entity_id,action,description)
  values(v_org_id,p_location_id,(select auth.uid()),v_person_id,'issue',v_id,'ISSUE_REPORTED','Maintenance issue reported');
  return v_id;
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
  if p_type in ('adjustment_in','adjustment_out') and not private.has_location_role(p_location_id,array['owner','admin','location_manager']::text[]) then raise exception 'not authorized to adjust stock'; end if;
  if p_type in ('stock_in','adjustment_in') and p_from_stock_location_id is not null then raise exception 'incoming movement cannot have source'; end if;
  if p_type in ('stock_out','consumption','adjustment_out','damaged','lost') and p_to_stock_location_id is not null then raise exception 'outgoing movement cannot have destination'; end if;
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

  if v_booking.booking_status in ('checked_in','checked_out','cancelled','no_show') and
    (select array_agg(x order by x) from unnest(p_space_ids) x) is distinct from
    (select array_agg(space_id order by space_id) from public.space_reservations where booking_id=p_booking_id and reservation_kind='booking')
  then raise exception 'cannot reassign spaces after arrival or closure'; end if;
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
  perform private.append_activity((select organization_id from public.locations where id=v_booking.location_id),v_booking.location_id,'booking',p_booking_id,'BOOKING_UPDATED','Updated booking details');
end;
$$;

-- Validate references on legitimate RLS-controlled CRUD; do not broaden grants.
create or replace function private.validate_crud_scope() returns trigger language plpgsql security definer set search_path='' as $$
declare v_org uuid;
begin
  if tg_table_name in ('assets','stock_locations') then
    if new.space_id is not null and not exists(select 1 from public.spaces where id=new.space_id and location_id=new.location_id) then raise exception 'space reference does not belong to location'; end if;
  elsif tg_table_name='inventory_items' then
    if not exists(select 1 from public.inventory_categories where id=new.category_id and organization_id=new.organization_id) then raise exception 'category does not belong to organization'; end if;
  elsif tg_table_name='location_inventory_settings' then
    select organization_id into v_org from public.locations where id=new.location_id;
    if not exists(select 1 from public.inventory_items where id=new.inventory_item_id and organization_id=v_org) then raise exception 'item does not belong to organization'; end if;
  end if;
  return new;
end; $$;
revoke all on function private.validate_crud_scope() from public,anon,authenticated;
create trigger assets_validate_scope before insert or update on public.assets for each row execute function private.validate_crud_scope();
create trigger stock_locations_validate_scope before insert or update on public.stock_locations for each row execute function private.validate_crud_scope();
create trigger inventory_items_validate_scope before insert or update on public.inventory_items for each row execute function private.validate_crud_scope();
create trigger inventory_settings_validate_scope before insert or update on public.location_inventory_settings for each row execute function private.validate_crud_scope();

-- Profile + invitation/access changes are one transaction; rejected role changes
-- cannot leave a new profile behind or partially edit an existing one.
create or replace function private.save_person_profile(
  p_organization_id uuid,p_person_id uuid,p_name text,p_email text,p_phone text,
  p_avatar_url text,p_status text,p_availability_note text,p_roles text[],p_location_ids uuid[]
) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
  if not private.is_org_admin(p_organization_id) then raise exception 'not authorized'; end if;
  if p_person_id is null then
    insert into public.people(organization_id,name,email,phone,avatar_url,status,availability_note)
    values(p_organization_id,p_name,nullif(lower(trim(p_email)),''),p_phone,p_avatar_url,p_status,p_availability_note) returning id into v_id;
  else
    select id into v_id from public.people where id=p_person_id and organization_id=p_organization_id for update;
    if not found then raise exception 'person not found'; end if;
    update public.people set name=p_name,email=nullif(lower(trim(p_email)),''),phone=p_phone,avatar_url=p_avatar_url,status=p_status,availability_note=p_availability_note,updated_at=now() where id=v_id;
  end if;
  if nullif(trim(p_email),'') is not null and coalesce(cardinality(p_roles),0)>0 then
    perform private.set_person_access(v_id,p_email,p_roles,p_location_ids);
  end if;
  perform private.append_activity(p_organization_id,null,'person',v_id,case when p_person_id is null then 'PERSON_ADDED' else 'PERSON_UPDATED' end,'Saved person profile and access');
  return v_id;
end; $$;
create or replace function public.save_person_profile(
  p_organization_id uuid,p_person_id uuid,p_name text,p_email text,p_phone text,
  p_avatar_url text,p_status text,p_availability_note text,p_roles text[],p_location_ids uuid[]
) returns uuid language sql security invoker set search_path='' as $$
 select private.save_person_profile(p_organization_id,p_person_id,p_name,p_email,p_phone,p_avatar_url,p_status,p_availability_note,p_roles,p_location_ids);
$$;
revoke all on function private.save_person_profile(uuid,uuid,text,text,text,text,text,text,text[],uuid[]) from public,anon;
revoke all on function public.save_person_profile(uuid,uuid,text,text,text,text,text,text,text[],uuid[]) from public,anon;
grant execute on function private.save_person_profile(uuid,uuid,text,text,text,text,text,text,text[],uuid[]) to authenticated;
grant execute on function public.save_person_profile(uuid,uuid,text,text,text,text,text,text,text[],uuid[]) to authenticated;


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
  if not private.caller_is_owner(v_org_id) and exists (
    select 1 from public.organization_memberships where person_id=p_person_id and organization_id=v_org_id and status='active' and roles && array['owner','admin']::text[]
  ) then raise exception 'only owner can change owner/admin access'; end if;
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

create or replace function private.prevent_scope_reassignment() returns trigger language plpgsql set search_path='' as $$
begin
  if (to_jsonb(new)->'location_id') is distinct from (to_jsonb(old)->'location_id') or
     (to_jsonb(new)->'organization_id') is distinct from (to_jsonb(old)->'organization_id')
  then raise exception 'canonical scope cannot be reassigned'; end if;
  return new;
end; $$;
revoke all on function private.prevent_scope_reassignment() from public,anon,authenticated;
create trigger spaces_preserve_scope before update on public.spaces for each row execute function private.prevent_scope_reassignment();
create trigger assets_preserve_scope before update on public.assets for each row execute function private.prevent_scope_reassignment();
create trigger stock_locations_preserve_scope before update on public.stock_locations for each row execute function private.prevent_scope_reassignment();
create trigger locations_preserve_scope before update on public.locations for each row execute function private.prevent_scope_reassignment();
create trigger inventory_items_preserve_scope before update on public.inventory_items for each row execute function private.prevent_scope_reassignment();
create trigger inventory_categories_preserve_scope before update on public.inventory_categories for each row execute function private.prevent_scope_reassignment();
create trigger people_preserve_scope before update on public.people for each row execute function private.prevent_scope_reassignment();

create or replace function private.create_booking_with_details(
  p_location_id uuid, p_space_ids uuid[], p_customer_name text, p_start_at timestamptz, p_end_at timestamptz,
  p_type text default 'overnight', p_guest_count integer default 1, p_customer_email text default null,
  p_customer_phone text default null, p_source text default null, p_notes text default null,
  p_special_requests text default null, p_base_amount numeric default 0, p_cleaning_fee numeric default 0,
  p_tax_amount numeric default 0, p_discount_amount numeric default 0, p_total_amount numeric default 0,
  p_currency text default 'VND', p_deposit_amount numeric default 0, p_customer_identification text default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  v_id := private.create_booking_with_spaces(p_location_id,p_space_ids,p_customer_name,p_start_at,p_end_at,p_type,p_guest_count,p_customer_email,p_customer_phone,p_source,p_notes,p_special_requests,p_base_amount,p_cleaning_fee,p_tax_amount,p_discount_amount,p_total_amount,p_currency,p_deposit_amount);
  update public.bookings set customer_identification=nullif(trim(p_customer_identification),'') where id=v_id;
  perform private.ensure_booking_operational_tasks(v_id);
  return v_id;
end;
$$;
drop function public.create_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric);
create or replace function public.create_booking_with_spaces(
  p_location_id uuid, p_space_ids uuid[], p_customer_name text, p_start_at timestamptz, p_end_at timestamptz,
  p_type text default 'overnight', p_guest_count integer default 1, p_customer_email text default null,
  p_customer_phone text default null, p_source text default null, p_notes text default null,
  p_special_requests text default null, p_base_amount numeric default 0, p_cleaning_fee numeric default 0,
  p_tax_amount numeric default 0, p_discount_amount numeric default 0, p_total_amount numeric default 0,
  p_currency text default 'VND', p_deposit_amount numeric default 0, p_customer_identification text default null
) returns uuid language sql security invoker set search_path='' as $$ select private.create_booking_with_details(p_location_id,p_space_ids,p_customer_name,p_start_at,p_end_at,p_type,p_guest_count,p_customer_email,p_customer_phone,p_source,p_notes,p_special_requests,p_base_amount,p_cleaning_fee,p_tax_amount,p_discount_amount,p_total_amount,p_currency,p_deposit_amount,p_customer_identification); $$;
revoke all on function private.create_booking_with_details(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric,text) from public,anon;
grant execute on function private.create_booking_with_details(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric,text) to authenticated;
revoke all on function public.create_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric,text) from public,anon;
grant execute on function public.create_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric,text) to authenticated;

create or replace function private.set_task_checklist_item_completed(p_item_id uuid,p_completed boolean)
returns void language plpgsql security definer set search_path='' as $$
declare v_task public.tasks%rowtype;
begin
  select t.* into v_task from public.tasks t join public.task_checklist_items i on i.task_id=t.id where i.id=p_item_id for update of t;
  if not found then raise exception 'checklist item not found'; end if;
  if not private.has_location_role(v_task.location_id,array['owner','admin','location_manager','reception','housekeeping','maintenance','security','collaborator']::text[]) then raise exception 'not authorized'; end if;
  if v_task.status in ('completed','cancelled') then raise exception 'terminal task checklist cannot be edited'; end if;
  update public.task_checklist_items set completed=p_completed,updated_at=now() where id=p_item_id;
end; $$;
