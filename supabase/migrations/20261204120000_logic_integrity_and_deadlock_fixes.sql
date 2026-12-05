-- Logic Integrity, Concurrency Deadlock Fixes & Windowed Read Optimization (Phase 3):
-- 1. Unblock maintenance lifecycle when a location has no 'maintenance' role user (allow managers
--    to be assigned, start directly from reported/triaged, or close false-alarm reported/triaged issues)
--    and enforce consistent lock order (spaces -> maintenance_issues ORDER BY id) to prevent AB-BA deadlocks.
-- 2. Deduplicate and sort p_space_ids in booking create/update (prevents AB-BA deadlocks on spaces),
--    reopen booking_pre_arrival + reset its checklist when spaces/dates change before check-in,
--    forbid changing dates/spaces on terminal bookings, and forbid cancelling booking_pre_arrival on active bookings.
-- 3. Enforce canonical base_unit and active flags on inventory movements, and lock stock_balances
--    in deterministic ORDER BY stock_location_id to prevent opposite-transfer deadlocks.
-- 4. Push WHERE / LIMIT down into read_bookings_window_for_app and read_stock_movements_recent_for_app
--    so windowed reads no longer materialize full organization history into JSONB.

-- ---------------------------------------------------------------------------
-- 1. Maintenance lifecycle & lock-order hardening
-- ---------------------------------------------------------------------------

create or replace function private.create_maintenance_issue(
  p_location_id uuid, p_space_id uuid, p_asset_id uuid, p_reported_by_label text,
  p_assigned_to_person_id uuid, p_severity text, p_description text, p_images text[] default '{}'
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
  v_task_id uuid := gen_random_uuid();
  v_person_id uuid;
  v_org_id uuid;
  v_manager boolean;
  v_maintenance boolean;
  v_initial_status text;
  v_space_status text;
  v_restore_active boolean := false;
begin
  if not private.has_location_role(p_location_id, array['owner','admin','location_manager','reception','housekeeping','maintenance','security']::text[]) then
    raise exception 'not authorized to report maintenance issue';
  end if;
  if p_severity not in ('low','normal','high','critical') then
    raise exception 'invalid severity';
  end if;
  if p_space_id is not null and not exists(select 1 from public.spaces where id = p_space_id and location_id = p_location_id) then
    raise exception 'space does not belong to location';
  end if;
  if p_asset_id is not null and not exists(select 1 from public.assets where id = p_asset_id and location_id = p_location_id) then
    raise exception 'asset does not belong to location';
  end if;
  select organization_id into v_org_id from public.locations where id = p_location_id;
  if v_org_id is null then raise exception 'location not found'; end if;

  v_person_id := private.current_person_for_location(p_location_id);
  v_manager := private.has_location_role(p_location_id, array['owner','admin','location_manager']::text[]);
  v_maintenance := private.has_location_role(p_location_id, array['maintenance']::text[]);

  if p_assigned_to_person_id is not null then
    if not private.person_is_assignable_at_location(
      p_location_id,
      p_assigned_to_person_id,
      array['maintenance','owner','admin','location_manager']::text[]
    ) then
      raise exception 'maintenance assignee is not active at location';
    end if;
    if not v_manager and (not v_maintenance or p_assigned_to_person_id is distinct from v_person_id) then
      raise exception 'report-only role may not assign maintenance';
    end if;
  end if;

  if p_severity = 'critical' and p_space_id is not null then
    select operational_status into v_space_status
    from public.spaces where id = p_space_id for update;
    v_restore_active := v_space_status = 'active';
  end if;

  v_initial_status := case when p_assigned_to_person_id is null then 'reported' else 'assigned' end;
  insert into public.maintenance_issues(
    id, location_id, space_id, asset_id, reported_by_person_id, reported_by_label,
    assigned_to_person_id, severity, description, images, status, space_block_restore_active
  ) values (
    v_id, p_location_id, p_space_id, p_asset_id, v_person_id, nullif(trim(p_reported_by_label), ''),
    p_assigned_to_person_id, p_severity, p_description, coalesce(p_images, '{}'), v_initial_status, v_restore_active
  );

  if p_severity = 'critical' and p_space_id is not null then
    perform private.reserve_critical_maintenance_gaps(p_space_id, v_id);
    update public.spaces
      set operational_status = 'maintenance', updated_at = now()
    where id = p_space_id and operational_status = 'active';
  end if;

  insert into public.tasks(id, location_id, space_id, asset_id, maintenance_issue_id, title, description, type, priority, assigned_to_person_id, due_at, status)
  values(
    v_task_id, p_location_id, p_space_id, p_asset_id, v_id,
    'Khắc phục sự cố: ' || left(p_description, 40), p_description, 'maintenance',
    case p_severity when 'critical' then 'urgent' when 'high' then 'high' else 'normal' end,
    p_assigned_to_person_id, now() + interval '1 day', 'todo'
  );
  insert into public.task_checklist_items(task_id, text, completed, sort_order)
  values(v_task_id, 'Chẩn đoán sự cố & tiến hành sửa chữa', false, 0);

  insert into public.activity_logs(organization_id, location_id, actor_user_id, actor_person_id, entity_type, entity_id, action, description)
  values(v_org_id, p_location_id, (select auth.uid()), v_person_id, 'task', v_task_id, 'TASK_CREATED', 'Task created');
  insert into public.activity_logs(organization_id, location_id, actor_user_id, actor_person_id, entity_type, entity_id, action, description)
  values(v_org_id, p_location_id, (select auth.uid()), v_person_id, 'issue', v_id, 'ISSUE_REPORTED', 'Maintenance issue reported');
  return v_id;
end;
$$;

create or replace function private.assign_maintenance_issue(p_issue_id uuid, p_assigned_to_person_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_issue public.maintenance_issues%rowtype;
begin
  select * into v_issue from public.maintenance_issues where id = p_issue_id for update;
  if not found then raise exception 'maintenance issue not found'; end if;
  if not private.has_location_role(v_issue.location_id, array['owner','admin','location_manager']::text[]) then
    raise exception 'not authorized to assign maintenance';
  end if;
  if v_issue.status in ('resolved','closed') then
    raise exception 'terminal maintenance issue cannot be assigned';
  end if;
  if not private.person_is_assignable_at_location(
    v_issue.location_id,
    p_assigned_to_person_id,
    array['maintenance','owner','admin','location_manager']::text[]
  ) then
    raise exception 'maintenance assignee is not active at location';
  end if;

  update public.maintenance_issues set
    assigned_to_person_id = p_assigned_to_person_id,
    status = case when status in ('reported','triaged') then 'assigned' else status end,
    updated_at = now()
  where id = p_issue_id;

  update public.tasks set assigned_to_person_id = p_assigned_to_person_id, updated_at = now()
  where maintenance_issue_id = p_issue_id and type = 'maintenance' and status not in ('completed','cancelled');

  perform private.append_activity(
    (select organization_id from public.locations where id = v_issue.location_id),
    v_issue.location_id, 'issue', p_issue_id, 'ISSUE_ASSIGNED', 'Assigned maintenance issue'
  );
end;
$$;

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
  v_space_id uuid;
  v_severity text;
  v_issue public.maintenance_issues%rowtype;
  v_person_id uuid;
  v_manager boolean;
  v_technician boolean;
  v_allowed boolean := false;
  v_remaining_issue_id uuid;
begin
  -- Lock public.spaces BEFORE maintenance_issues (ORDER BY id) for critical space issues
  -- to maintain one global lock order with create_maintenance_issue and concurrent resolves.
  select space_id, severity into v_space_id, v_severity
  from public.maintenance_issues
  where id = p_issue_id;

  if not found then raise exception 'maintenance issue not found'; end if;
  if p_status not in ('reported','triaged','assigned','in_progress','resolved','closed') then
    raise exception 'invalid issue status';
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

  if not found then raise exception 'maintenance issue not found'; end if;

  v_person_id := private.current_person_for_location(v_issue.location_id);
  v_manager := private.has_location_role(v_issue.location_id, array['owner','admin','location_manager']::text[]);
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
-- 2. Booking space sorting/dedup, terminal immutability & pre-arrival integrity
-- ---------------------------------------------------------------------------

create or replace function private.create_booking_with_spaces(
  p_location_id uuid, p_space_ids uuid[], p_customer_name text, p_start_at timestamptz, p_end_at timestamptz,
  p_type text default 'overnight', p_guest_count integer default 1, p_customer_email text default null,
  p_customer_phone text default null, p_source text default null, p_notes text default null,
  p_special_requests text default null, p_base_amount numeric default 0, p_cleaning_fee numeric default 0,
  p_tax_amount numeric default 0, p_discount_amount numeric default 0, p_total_amount numeric default 0,
  p_currency text default 'VND', p_deposit_amount numeric default 0
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking_id uuid;
  v_space_ids uuid[];
  v_space_id uuid;
  v_person_id uuid;
  v_org_id uuid;
begin
  if not private.has_location_role(p_location_id, array['owner','admin','location_manager','reception']::text[]) then
    raise exception 'not authorized';
  end if;
  if p_start_at >= p_end_at then raise exception 'invalid booking interval'; end if;
  if p_space_ids is null or array_position(p_space_ids, null) is not null then
    raise exception 'booking requires at least one space';
  end if;

  -- Deduplicate and sort space IDs so space row locks in critical_maintenance_booking_reservation_guard
  -- are always acquired in deterministic ascending UUID order (prevents AB-BA deadlocks).
  select coalesce(array_agg(distinct s order by s), '{}'::uuid[]) into v_space_ids
  from unnest(p_space_ids) as s;

  if coalesce(cardinality(v_space_ids), 0) = 0 then
    raise exception 'booking requires at least one space';
  end if;

  select l.organization_id into v_org_id from public.locations l where l.id = p_location_id;
  select m.person_id into v_person_id
  from public.organization_memberships m
  where m.organization_id = v_org_id and m.user_id = (select auth.uid()) and m.status = 'active'
  limit 1;

  if exists(
    select 1 from unnest(v_space_ids) s(id)
    left join public.spaces sp on sp.id = s.id and sp.location_id = p_location_id
    where sp.id is null
  ) then
    raise exception 'space does not belong to location';
  end if;

  insert into public.bookings(
    location_id, customer_name, customer_email, customer_phone, guest_count,
    start_at, end_at, type, source, booking_status, payment_status,
    base_amount, cleaning_fee, tax_amount, discount_amount, total_amount,
    currency, deposit_amount, notes, special_requests, created_by_person_id
  ) values (
    p_location_id, p_customer_name, p_customer_email, p_customer_phone, p_guest_count,
    p_start_at, p_end_at, p_type, p_source, 'pending', 'unpaid',
    p_base_amount, p_cleaning_fee, p_tax_amount, p_discount_amount, p_total_amount,
    upper(p_currency)::char(3), p_deposit_amount, p_notes, p_special_requests, v_person_id
  ) returning id into v_booking_id;

  foreach v_space_id in array v_space_ids loop
    insert into public.space_reservations(location_id, space_id, booking_id, reservation_kind, during, active)
    values(p_location_id, v_space_id, v_booking_id, 'booking', tstzrange(p_start_at, p_end_at, '[)'), true);
  end loop;

  insert into public.activity_logs(organization_id, location_id, actor_user_id, actor_person_id, entity_type, entity_id, action, description)
  values(v_org_id, p_location_id, (select auth.uid()), v_person_id, 'booking', v_booking_id, 'BOOKING_CREATED', 'Booking created with reserved spaces');
  return v_booking_id;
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
  v_space_ids uuid[];
  v_space_id uuid;
  v_active boolean;
  v_reservations_changed boolean;
  v_pre_arrival_task_id uuid;
begin
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'booking not found'; end if;

  if not private.has_location_role(v_booking.location_id, array['owner','admin','location_manager','reception']::text[]) then
    raise exception 'not authorized';
  end if;

  if p_start_at >= p_end_at then raise exception 'invalid booking interval'; end if;
  if p_space_ids is null or array_position(p_space_ids, null) is not null then
    raise exception 'booking requires at least one space';
  end if;

  select coalesce(array_agg(distinct s order by s), '{}'::uuid[]) into v_space_ids
  from unnest(p_space_ids) as s;

  if coalesce(cardinality(v_space_ids), 0) = 0 then
    raise exception 'booking requires at least one space';
  end if;
  if p_booking_status <> v_booking.booking_status then
    raise exception 'booking status must be changed through set_booking_status';
  end if;
  if p_payment_status not in ('unpaid','partial','paid','refunded') then raise exception 'invalid payment status'; end if;
  if p_type not in ('overnight','day_use','event','internal','maintenance_block') then raise exception 'invalid booking type'; end if;
  if p_guest_count <= 0 then raise exception 'guest count must be positive'; end if;

  if exists(
    select 1
    from unnest(v_space_ids) s(id)
    left join public.spaces sp on sp.id = s.id and sp.location_id = v_booking.location_id
    where sp.id is null
  ) then
    raise exception 'space does not belong to booking location';
  end if;

  if v_booking.booking_status in ('checked_in','checked_out','cancelled','no_show') and
    v_space_ids is distinct from
    (select array_agg(space_id order by space_id) from public.space_reservations where booking_id = p_booking_id and reservation_kind = 'booking')
  then
    raise exception 'cannot reassign spaces after arrival or closure';
  end if;

  if v_booking.booking_status in ('checked_out','cancelled','no_show') and (
    p_start_at is distinct from v_booking.start_at
    or p_end_at is distinct from v_booking.end_at
    or p_type is distinct from v_booking.type
  ) then
    raise exception 'cannot modify stay dates or type on a closed booking';
  end if;

  v_active := v_booking.booking_status in ('pending','confirmed','checked_in');

  v_reservations_changed :=
    v_space_ids is distinct from
    (select array_agg(space_id order by space_id) from public.space_reservations
      where booking_id = p_booking_id and reservation_kind = 'booking')
    or exists(select 1 from public.space_reservations where booking_id = p_booking_id
      and reservation_kind = 'booking' and (
        during is distinct from tstzrange(p_start_at, p_end_at, '[)')
        or active is distinct from v_active or location_id <> v_booking.location_id
      ));

  if v_reservations_changed then
    delete from public.space_reservations
    where booking_id = p_booking_id and reservation_kind = 'booking';
  end if;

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

  if v_reservations_changed then
    foreach v_space_id in array v_space_ids loop
      insert into public.space_reservations(location_id, space_id, booking_id, reservation_kind, during, active)
      values(v_booking.location_id, v_space_id, p_booking_id, 'booking', tstzrange(p_start_at, p_end_at, '[)'), v_active);
    end loop;

    -- Changing spaces or stay dates before check-in invalidates a previously completed
    -- pre-arrival preparation task so the new space/schedule must be verified again.
    if v_booking.booking_status in ('draft','inquiry','pending','confirmed') then
      select id into v_pre_arrival_task_id
      from public.tasks
      where booking_id = p_booking_id and system_key = 'booking_pre_arrival'
      for update;

      if v_pre_arrival_task_id is not null then
        update public.tasks
        set status = 'todo', completed_at = null, updated_at = now()
        where id = v_pre_arrival_task_id and status = 'completed';

        update public.task_checklist_items
        set completed = false, updated_at = now()
        where task_id = v_pre_arrival_task_id and completed;
      end if;
    end if;
  end if;

  perform private.append_activity(
    (select organization_id from public.locations where id = v_booking.location_id),
    v_booking.location_id, 'booking', p_booking_id, 'BOOKING_UPDATED', 'Updated booking details'
  );
end;
$$;

create or replace function private.update_task_core(
  p_task_id uuid, p_space_id uuid, p_booking_id uuid, p_asset_id uuid, p_maintenance_issue_id uuid,
  p_title text, p_description text, p_type text, p_priority text, p_assigned_to_person_id uuid,
  p_due_at timestamptz, p_status text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks%rowtype;
  v_org_id uuid;
  v_person_id uuid;
  v_manager boolean;
  v_worker boolean;
  v_booking_status text;
begin
  select * into v_task from public.tasks where id = p_task_id for update;
  if not found then raise exception 'task not found'; end if;
  v_manager := private.is_task_manager(v_task.location_id);
  v_worker := private.can_work_task(p_task_id);
  if not v_manager and not v_worker then raise exception 'not authorized to update task'; end if;
  if v_task.status in ('completed','cancelled') then raise exception 'terminal task cannot be edited'; end if;
  if p_status = 'completed' then raise exception 'task completion must use complete_task_with_operations'; end if;

  if v_task.system_key is not null and (
    p_space_id is distinct from v_task.space_id or p_booking_id is distinct from v_task.booking_id or
    p_asset_id is distinct from v_task.asset_id or p_maintenance_issue_id is distinct from v_task.maintenance_issue_id or
    p_type is distinct from v_task.type
  ) then
    raise exception 'generated task linkage and type are immutable';
  end if;

  if v_task.system_key = 'booking_post_checkout' then
    if p_status = 'cancelled' then raise exception 'booking turnover task cannot be cancelled'; end if;
    select booking_status into v_booking_status from public.bookings where id = v_task.booking_id;
    if v_booking_status is distinct from 'checked_out' and p_status <> 'blocked' then
      raise exception 'booking turnover task remains blocked until checkout';
    end if;
  end if;

  if v_task.system_key = 'booking_pre_arrival' and p_status = 'cancelled' then
    select booking_status into v_booking_status from public.bookings where id = v_task.booking_id;
    if v_booking_status not in ('cancelled','no_show') then
      raise exception 'booking pre-arrival task cannot be cancelled while booking is active';
    end if;
  end if;

  if not v_manager then
    if p_space_id is distinct from v_task.space_id or p_booking_id is distinct from v_task.booking_id or
       p_asset_id is distinct from v_task.asset_id or p_maintenance_issue_id is distinct from v_task.maintenance_issue_id or
       trim(p_title) is distinct from v_task.title or nullif(trim(p_description), '') is distinct from v_task.description or
       p_type is distinct from v_task.type or p_priority is distinct from v_task.priority or
       p_assigned_to_person_id is distinct from v_task.assigned_to_person_id or p_due_at is distinct from v_task.due_at
    then
      raise exception 'assigned worker may update task work state only';
    end if;
    if p_status not in ('todo','in_progress','blocked') then
      raise exception 'assigned worker may not administer task lifecycle';
    end if;
  end if;

  perform private.validate_task_refs(v_task.location_id, p_space_id, p_booking_id, p_asset_id, p_maintenance_issue_id, p_assigned_to_person_id);

  update public.tasks set
    space_id = p_space_id,
    booking_id = p_booking_id,
    asset_id = p_asset_id,
    maintenance_issue_id = p_maintenance_issue_id,
    title = trim(p_title),
    description = nullif(trim(p_description), ''),
    type = p_type,
    priority = p_priority,
    assigned_to_person_id = p_assigned_to_person_id,
    due_at = p_due_at,
    status = p_status,
    updated_at = now()
  where id = p_task_id;

  select organization_id into v_org_id from public.locations where id = v_task.location_id;
  v_person_id := private.current_person_for_location(v_task.location_id);
  insert into public.activity_logs(organization_id, location_id, actor_user_id, actor_person_id, entity_type, entity_id, action, description)
  values(v_org_id, v_task.location_id, (select auth.uid()), v_person_id, 'task', p_task_id, 'TASK_UPDATED', 'Task updated');
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Inventory movement integrity (base_unit, active flags, ordered locking)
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
  v_base_unit text;
  v_item_active boolean;
  v_category_active boolean;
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
  if p_quantity is null or p_quantity <= 0 then raise exception 'quantity must be positive'; end if;
  if p_type = 'transfer' and (
    p_from_stock_location_id is null
    or p_to_stock_location_id is null
    or p_from_stock_location_id = p_to_stock_location_id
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
  where l.id = p_location_id;
  if v_org_id is null then raise exception 'location not found'; end if;

  if p_from_stock_location_id is not null and not exists(
    select 1 from public.stock_locations
    where id = p_from_stock_location_id and location_id = p_location_id and active
  ) then
    raise exception 'invalid source stock location';
  end if;
  if p_to_stock_location_id is not null and not exists(
    select 1 from public.stock_locations
    where id = p_to_stock_location_id and location_id = p_location_id and active
  ) then
    raise exception 'invalid destination stock location';
  end if;

  select i.base_unit, i.active, c.active
    into v_base_unit, v_item_active, v_category_active
  from public.inventory_items i
  join public.inventory_categories c on c.id = i.category_id
  where i.id = p_inventory_item_id and i.organization_id = v_org_id;

  if v_base_unit is null then
    raise exception 'inventory item not available to location organization';
  end if;
  if not v_item_active or not v_category_active then
    raise exception 'inventory item is inactive';
  end if;
  if nullif(trim(coalesce(p_unit, '')), '') is distinct from v_base_unit then
    raise exception 'movement unit must match inventory item base unit';
  end if;

  if p_booking_id is not null and not exists(
    select 1 from public.bookings where id = p_booking_id and location_id = p_location_id
  ) then raise exception 'booking reference does not belong to location'; end if;
  if p_task_id is not null and not exists(
    select 1 from public.tasks where id = p_task_id and location_id = p_location_id
  ) then raise exception 'task reference does not belong to location'; end if;
  if p_space_id is not null and not exists(
    select 1 from public.spaces where id = p_space_id and location_id = p_location_id
  ) then raise exception 'space reference does not belong to location'; end if;
  if p_maintenance_issue_id is not null and not exists(
    select 1 from public.maintenance_issues where id = p_maintenance_issue_id and location_id = p_location_id
  ) then raise exception 'maintenance issue reference does not belong to location'; end if;

  -- Ensure balance rows exist, then acquire FOR UPDATE locks in ascending stock_location_id order
  -- so concurrent opposite transfers (A -> B and B -> A) never AB-BA deadlock.
  if p_from_stock_location_id is not null then
    insert into public.stock_balances(inventory_item_id, stock_location_id, quantity)
    values(p_inventory_item_id, p_from_stock_location_id, 0)
    on conflict do nothing;
  end if;
  if p_to_stock_location_id is not null then
    insert into public.stock_balances(inventory_item_id, stock_location_id, quantity)
    values(p_inventory_item_id, p_to_stock_location_id, 0)
    on conflict do nothing;
  end if;

  perform 1
  from public.stock_balances
  where inventory_item_id = p_inventory_item_id
    and stock_location_id in (p_from_stock_location_id, p_to_stock_location_id)
  order by stock_location_id
  for update;

  if p_from_stock_location_id is not null then
    select quantity into v_from
    from public.stock_balances
    where inventory_item_id = p_inventory_item_id
      and stock_location_id = p_from_stock_location_id;

    if v_from < p_quantity then raise exception 'insufficient stock'; end if;
    update public.stock_balances
      set quantity = quantity - p_quantity, updated_at = now()
    where inventory_item_id = p_inventory_item_id
      and stock_location_id = p_from_stock_location_id;
  end if;

  if p_to_stock_location_id is not null then
    update public.stock_balances
      set quantity = quantity + p_quantity, updated_at = now()
    where inventory_item_id = p_inventory_item_id
      and stock_location_id = p_to_stock_location_id;
  end if;

  select m.person_id into v_person_id
  from public.organization_memberships m
  where m.organization_id = v_org_id
    and m.user_id = (select auth.uid())
    and m.status = 'active'
  limit 1;

  insert into public.stock_movements(
    id, location_id, inventory_item_id, type, from_stock_location_id, to_stock_location_id,
    quantity, unit, reason, note, booking_id, task_id, space_id, maintenance_issue_id, performed_by_person_id
  ) values (
    v_id, p_location_id, p_inventory_item_id, p_type, p_from_stock_location_id, p_to_stock_location_id,
    p_quantity, v_base_unit, p_reason, p_note, p_booking_id, p_task_id, p_space_id, p_maintenance_issue_id, v_person_id
  );

  insert into public.activity_logs(
    organization_id, location_id, actor_user_id, actor_person_id, entity_type, entity_id, action, description
  ) values (
    v_org_id, p_location_id, (select auth.uid()), v_person_id, 'inventory', p_inventory_item_id,
    'STOCK_MOVEMENT_' || upper(p_type), 'Stock movement recorded'
  );
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Push WHERE / LIMIT directly into windowed read RPCs (no full-history JSONB)
-- ---------------------------------------------------------------------------

create or replace function public.read_bookings_window_for_app(
  p_organization_id uuid,
  p_from timestamptz,
  p_to timestamptz
)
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
      and (
        (
          b.end_at >= coalesce(p_from, '-infinity'::timestamptz)
          and b.start_at <= coalesce(p_to, 'infinity'::timestamptz)
        )
        or b.booking_status = 'checked_in'
        or exists (
          select 1
          from public.tasks t
          where t.booking_id = b.id
            and t.status in ('todo', 'in_progress', 'blocked')
            and (v_is_admin or t.location_id = any(v_location_ids))
        )
      )
  ), '[]'::jsonb);
end;
$$;

create or replace function public.read_stock_movements_recent_for_app(
  p_organization_id uuid,
  p_limit integer
)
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
  v_limit integer := least(greatest(coalesce(p_limit, 200), 1), 100000);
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

  if v_roles is null or coalesce(cardinality(v_roles), 0) = 0 then return '[]'::jsonb; end if;
  v_is_admin := v_roles && array['owner','admin']::text[];
  v_full := v_roles && array['owner','admin','location_manager']::text[];

  return coalesce((
    select jsonb_agg(recent.payload order by recent.created_at desc, recent.id)
    from (
      select
        sm.created_at,
        sm.id,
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
        ) as payload
      from public.stock_movements sm
      join public.locations l on l.id = sm.location_id
      left join public.people performer on performer.id = sm.performed_by_person_id
      where l.organization_id = p_organization_id
        and (v_is_admin or sm.location_id = any(v_location_ids))
      order by sm.created_at desc, sm.id
      limit v_limit
    ) as recent
  ), '[]'::jsonb);
end;
$$;

-- Re-enforce least privilege for all replaced private/public functions.
revoke all on function private.create_maintenance_issue(uuid,uuid,uuid,text,uuid,text,text,text[]) from public, anon, authenticated;
revoke all on function private.assign_maintenance_issue(uuid,uuid) from public, anon, authenticated;
revoke all on function private.set_maintenance_issue_status(uuid,text,text) from public, anon, authenticated;
revoke all on function private.create_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric) from public, anon, authenticated;
revoke all on function private.update_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric,text,text) from public, anon, authenticated;
revoke all on function private.update_task_core(uuid,uuid,uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,text) from public, anon, authenticated;
revoke all on function private.record_stock_movement(uuid,uuid,text,numeric,text,uuid,uuid,text,text,uuid,uuid,uuid,uuid) from public, anon, authenticated;

revoke all on function public.read_bookings_window_for_app(uuid, timestamptz, timestamptz) from public, anon;
revoke all on function public.read_stock_movements_recent_for_app(uuid, integer) from public, anon;
grant execute on function public.read_bookings_window_for_app(uuid, timestamptz, timestamptz) to authenticated;
grant execute on function public.read_stock_movements_recent_for_app(uuid, integer) to authenticated;
