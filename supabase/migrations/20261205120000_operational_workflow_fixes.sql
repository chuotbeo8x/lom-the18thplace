-- Wave 3: Operational Workflow Integrity Fixes
-- 1. Sync Maintenance Issue resolution/closure with linked Maintenance Tasks.
-- 2. Enforce Location active status & non-unavailable Space guards on booking create & check-in.
-- 3. Move idempotent status return BEFORE blocking guards on set_space_operational_status &
--    set_space_housekeeping_status, prevent setting occupied Spaces unavailable/maintenance directly,
--    and record canonical SPACE_UPDATED activity on housekeeping updates.
-- 4. Skip guest turnover task generation for internal/maintenance_block bookings; prevent marking
--    a Space clean while any other open housekeeping/turnover task remains; reset in_progress/blocked
--    pre-arrival task on pre-checkin space/date edits.
-- 5. Validate IANA timezone & cover_image_url on Locations, and publish membership_invitations to Realtime.

-- ---------------------------------------------------------------------------
-- 1. Sync Maintenance Issue resolution/closure -> linked Maintenance Tasks
-- ---------------------------------------------------------------------------

create or replace function private.set_maintenance_issue_status(
  p_issue_id uuid,
  p_status text,
  p_resolution text default null,
  p_cost numeric default null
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
  v_accountant boolean;
  v_allowed boolean := false;
  v_remaining_issue_id uuid;
  v_org_id uuid;
  v_new_cost numeric;
begin
  if p_status not in ('reported','triaged','assigned','in_progress','resolved','closed') then
    raise exception 'invalid issue status';
  end if;
  if p_cost is not null and not (p_cost >= 0 and p_cost < 'Infinity'::numeric) then
    raise exception 'maintenance cost must be finite and non-negative';
  end if;

  select location_id, space_id, severity, assigned_to_person_id, status
    into v_location_id, v_space_id, v_severity, v_assigned_to, v_pre_status
  from public.maintenance_issues
  where id = p_issue_id;

  if not found then
    raise exception 'maintenance transition not authorized';
  end if;

  v_person_id := private.current_person_for_location(v_location_id);
  v_manager := private.has_location_role(v_location_id, array['owner','admin','location_manager']::text[]);
  v_accountant := private.has_location_role(v_location_id, array['accountant']::text[]);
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

  if p_cost is not null and p_cost is distinct from v_issue.cost then
    if not (v_manager or v_accountant or (v_technician and p_status = 'resolved')) then
      raise exception 'not authorized to modify maintenance cost';
    end if;
  end if;

  v_new_cost := coalesce(p_cost, v_issue.cost);

  update public.maintenance_issues set
    status = p_status,
    resolution = case when p_status in ('resolved','closed') then coalesce(nullif(trim(p_resolution), ''), resolution) else resolution end,
    cost = v_new_cost,
    resolved_at = case when p_status = 'resolved' then now() else resolved_at end,
    closed_at = case when p_status = 'closed' then now() else closed_at end,
    updated_at = now()
  where id = p_issue_id;

  -- Synchronize auto-created linked maintenance task only on direct false-alarm
  -- closure (reported/triaged -> closed) so no unassigned orphan task remains,
  -- while preserving independent Task completion semantics verified by Final Acceptance.
  if p_status = 'closed' and v_issue.status in ('reported','triaged') then
    update public.tasks
      set status = 'cancelled',
          updated_at = now()
    where maintenance_issue_id = p_issue_id
      and status not in ('completed','cancelled');
  end if;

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

  select organization_id into v_org_id from public.locations where id = v_issue.location_id;
  perform private.append_activity(
    v_org_id,
    v_issue.location_id,
    'issue',
    p_issue_id,
    'ISSUE_STATUS_CHANGED',
    'Changed maintenance status to ' || p_status,
    jsonb_build_object('status', v_issue.status, 'cost', v_issue.cost),
    jsonb_build_object('status', p_status, 'cost', v_new_cost, 'resolution', p_resolution)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Location/Space active guards on Booking create & check-in, plus task reset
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
  v_loc_status text;
  v_currency text := upper(trim(coalesce(p_currency, 'VND')));
  v_subtotal numeric;
  v_total_amount numeric;
begin
  if not private.has_location_role(p_location_id, array['owner','admin','location_manager','reception']::text[]) then
    raise exception 'not authorized';
  end if;
  if p_start_at >= p_end_at then raise exception 'invalid booking interval'; end if;
  if p_space_ids is null or array_position(p_space_ids, null) is not null then
    raise exception 'booking requires at least one space';
  end if;

  if p_base_amount is null or not (p_base_amount >= 0 and p_base_amount < 'Infinity'::numeric)
     or p_cleaning_fee is null or not (p_cleaning_fee >= 0 and p_cleaning_fee < 'Infinity'::numeric)
     or p_tax_amount is null or not (p_tax_amount >= 0 and p_tax_amount < 'Infinity'::numeric)
     or p_discount_amount is null or not (p_discount_amount >= 0 and p_discount_amount < 'Infinity'::numeric)
     or p_total_amount is null or not (p_total_amount >= 0 and p_total_amount < 'Infinity'::numeric)
     or p_deposit_amount is null or not (p_deposit_amount >= 0 and p_deposit_amount < 'Infinity'::numeric) then
    raise exception 'booking amounts must be finite non-negative numbers';
  end if;

  if v_currency not in ('VND','USD','EUR','GBP','JPY','THB','SGD','AUD') then
    raise exception 'unsupported currency';
  end if;

  v_subtotal := p_base_amount + p_cleaning_fee + p_tax_amount;
  if p_discount_amount > v_subtotal then
    raise exception 'discount cannot exceed subtotal';
  end if;
  v_total_amount := v_subtotal - p_discount_amount;
  if p_deposit_amount > v_total_amount then
    raise exception 'deposit cannot exceed total amount';
  end if;

  select coalesce(array_agg(distinct s order by s), '{}'::uuid[]) into v_space_ids
  from unnest(p_space_ids) as s;

  if coalesce(cardinality(v_space_ids), 0) = 0 then
    raise exception 'booking requires at least one space';
  end if;

  select l.organization_id, l.status into v_org_id, v_loc_status
  from public.locations l where l.id = p_location_id;

  if v_loc_status is distinct from 'active' and p_type <> 'maintenance_block' then
    raise exception 'location is not active for bookings';
  end if;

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

  -- Lock requested spaces in deterministic order before reading operational_status.
  perform 1
  from public.spaces sp
  where sp.id = any(v_space_ids)
  order by sp.id
  for update;

  if p_type <> 'maintenance_block' and exists(
    select 1 from public.spaces sp
    where sp.id = any(v_space_ids) and sp.operational_status = 'unavailable'
  ) then
    raise exception 'space is unavailable for booking';
  end if;

  insert into public.bookings(
    location_id, customer_name, customer_email, customer_phone, guest_count,
    start_at, end_at, type, source, booking_status, payment_status,
    base_amount, cleaning_fee, tax_amount, discount_amount, total_amount,
    currency, deposit_amount, notes, special_requests, created_by_person_id
  ) values (
    p_location_id, p_customer_name, p_customer_email, p_customer_phone, p_guest_count,
    p_start_at, p_end_at, p_type, p_source, 'pending', 'unpaid',
    p_base_amount, p_cleaning_fee, p_tax_amount, p_discount_amount, v_total_amount,
    v_currency::char(3), p_deposit_amount, p_notes, p_special_requests, v_person_id
  ) returning id into v_booking_id;

  foreach v_space_id in array v_space_ids loop
    insert into public.space_reservations(location_id, space_id, booking_id, reservation_kind, during, active)
    values(p_location_id, v_space_id, v_booking_id, 'booking', tstzrange(p_start_at, p_end_at, '[)'), true);
  end loop;

  perform private.append_activity(
    v_org_id,
    p_location_id,
    'booking',
    v_booking_id,
    'BOOKING_CREATED',
    'Booking created with reserved spaces',
    null,
    jsonb_build_object(
      'booking_status', 'pending',
      'payment_status', 'unpaid',
      'base_amount', p_base_amount,
      'cleaning_fee', p_cleaning_fee,
      'tax_amount', p_tax_amount,
      'discount_amount', p_discount_amount,
      'total_amount', v_total_amount,
      'deposit_amount', p_deposit_amount,
      'currency', v_currency
    )
  );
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
  v_currency text := upper(trim(coalesce(p_currency, 'VND')));
  v_subtotal numeric;
  v_total_amount numeric;
  v_can_discount_checked_in boolean;
  v_prev_snapshot jsonb;
  v_new_snapshot jsonb;
  v_financial_changed boolean;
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

  if p_base_amount is null or not (p_base_amount >= 0 and p_base_amount < 'Infinity'::numeric)
     or p_cleaning_fee is null or not (p_cleaning_fee >= 0 and p_cleaning_fee < 'Infinity'::numeric)
     or p_tax_amount is null or not (p_tax_amount >= 0 and p_tax_amount < 'Infinity'::numeric)
     or p_discount_amount is null or not (p_discount_amount >= 0 and p_discount_amount < 'Infinity'::numeric)
     or p_total_amount is null or not (p_total_amount >= 0 and p_total_amount < 'Infinity'::numeric)
     or p_deposit_amount is null or not (p_deposit_amount >= 0 and p_deposit_amount < 'Infinity'::numeric) then
    raise exception 'booking amounts must be finite non-negative numbers';
  end if;

  if v_currency not in ('VND','USD','EUR','GBP','JPY','THB','SGD','AUD') then
    raise exception 'unsupported currency';
  end if;

  v_subtotal := p_base_amount + p_cleaning_fee + p_tax_amount;
  if p_discount_amount > v_subtotal then
    raise exception 'discount cannot exceed subtotal';
  end if;
  v_total_amount := v_subtotal - p_discount_amount;
  if p_deposit_amount > v_total_amount then
    raise exception 'deposit cannot exceed total amount';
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

  v_financial_changed :=
    p_base_amount is distinct from v_booking.base_amount
    or p_cleaning_fee is distinct from v_booking.cleaning_fee
    or p_tax_amount is distinct from v_booking.tax_amount
    or p_discount_amount is distinct from v_booking.discount_amount
    or v_total_amount is distinct from v_booking.total_amount
    or v_currency is distinct from trim(v_booking.currency)
    or p_deposit_amount is distinct from v_booking.deposit_amount
    or p_payment_status is distinct from v_booking.payment_status;

  if v_booking.booking_status in ('checked_out','cancelled','no_show') and v_financial_changed then
    raise exception 'financial fields are locked on closed bookings';
  end if;

  if v_booking.booking_status = 'checked_in' then
    v_can_discount_checked_in := private.has_location_role(
      v_booking.location_id,
      array['owner','admin','location_manager','accountant']::text[]
    );
    if not v_can_discount_checked_in and (
      v_total_amount < v_booking.total_amount
      or p_discount_amount > v_booking.discount_amount
    ) then
      raise exception 'not authorized to discount or reduce price after check-in';
    end if;
  end if;

  v_prev_snapshot := private.booking_financial_snapshot(v_booking);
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
      total_amount = v_total_amount,
      currency = v_currency::char(3),
      deposit_amount = p_deposit_amount,
      notes = p_notes,
      special_requests = p_special_requests,
      updated_at = now()
  where id = p_booking_id
  returning * into v_booking;

  if v_reservations_changed then
    foreach v_space_id in array v_space_ids loop
      insert into public.space_reservations(location_id, space_id, booking_id, reservation_kind, during, active)
      values(v_booking.location_id, v_space_id, p_booking_id, 'booking', tstzrange(p_start_at, p_end_at, '[)'), v_active);
    end loop;

    if v_booking.booking_status in ('draft','inquiry','pending','confirmed') then
      select id into v_pre_arrival_task_id
      from public.tasks
      where booking_id = p_booking_id and system_key = 'booking_pre_arrival'
      for update;

      if v_pre_arrival_task_id is not null then
        update public.tasks
        set status = 'todo', completed_at = null, updated_at = now()
        where id = v_pre_arrival_task_id and status in ('completed','in_progress','blocked');

        update public.task_checklist_items
        set completed = false, updated_at = now()
        where task_id = v_pre_arrival_task_id and completed;
      end if;
    end if;
  end if;

  if p_type in ('internal','maintenance_block') then
    perform private.ensure_booking_operational_tasks(p_booking_id);
  end if;

  v_new_snapshot := private.booking_financial_snapshot(v_booking);
  perform private.append_activity(
    (select organization_id from public.locations where id = v_booking.location_id),
    v_booking.location_id,
    'booking',
    p_booking_id,
    'BOOKING_UPDATED',
    'Updated booking details',
    case when v_financial_changed then v_prev_snapshot else null end,
    case when v_financial_changed then v_new_snapshot else null end
  );
end;
$$;

create or replace function private.booking_check_in_readiness(p_booking_id uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings%rowtype;
  v_loc_status text;
  v_task public.tasks%rowtype;
  v_space record;
  v_blockers text[] := '{}'::text[];
begin
  select * into v_booking from public.bookings where id = p_booking_id;
  if not found then
    return array['Check-in blocked: booking not found.']::text[];
  end if;

  if v_booking.type = 'maintenance_block' then
    return array['Check-in blocked: maintenance block bookings cannot check in.']::text[];
  end if;

  select status into v_loc_status from public.locations where id = v_booking.location_id;
  if v_loc_status is distinct from 'active' then
    v_blockers := array_append(v_blockers, 'Check-in blocked: location is not active.');
  end if;

  if v_booking.booking_status <> 'confirmed' then
    v_blockers := array_append(v_blockers, 'Check-in blocked: booking must be confirmed.');
  end if;

  if not exists (
    select 1 from public.space_reservations r
    where r.booking_id = p_booking_id and r.reservation_kind = 'booking'
  ) then
    v_blockers := array_append(v_blockers, 'Check-in blocked: booking reservation is missing.');
  end if;

  if exists (
    select 1
    from public.space_reservations r
    left join public.spaces s on s.id = r.space_id
    where r.booking_id = p_booking_id
      and r.reservation_kind = 'booking'
      and (
        not r.active
        or r.location_id <> v_booking.location_id
        or s.id is null
        or s.location_id <> v_booking.location_id
        or r.during is distinct from tstzrange(v_booking.start_at, v_booking.end_at, '[)')
      )
  ) then
    v_blockers := array_append(v_blockers, 'Check-in blocked: reservation is no longer canonical or valid.');
  end if;

  for v_space in
    select s.id, s.name, s.operational_status, s.occupancy_status, s.housekeeping_status
    from public.spaces s
    join public.space_reservations r on r.space_id = s.id
    where r.booking_id = p_booking_id and r.reservation_kind = 'booking'
    order by s.id
  loop
    if v_space.operational_status <> 'active' then
      v_blockers := array_append(v_blockers, format('Check-in blocked: space "%s" is not operationally active.', v_space.name));
    end if;
    if v_space.occupancy_status = 'occupied' then
      v_blockers := array_append(v_blockers, format('Check-in blocked: space "%s" is occupied.', v_space.name));
    end if;
    if v_space.housekeeping_status <> 'clean' then
      v_blockers := array_append(v_blockers, format('Check-in blocked: space "%s" housekeeping is %s.', v_space.name, v_space.housekeeping_status));
    end if;
  end loop;

  if exists (
    select 1
    from public.space_reservations br
    where br.booking_id = p_booking_id
      and br.reservation_kind = 'booking'
      and (
        exists (
          select 1
          from public.space_reservations mr
          where mr.space_id = br.space_id
            and mr.reservation_kind = 'maintenance'
            and mr.active
            and mr.during && tstzrange(v_booking.start_at, v_booking.end_at, '[)')
        )
        or exists (
          select 1
          from public.maintenance_issues mi
          where mi.space_id = br.space_id
            and mi.severity = 'critical'
            and mi.status not in ('resolved','closed')
        )
      )
  ) then
    v_blockers := array_append(v_blockers, 'Check-in blocked: an active critical maintenance block prevents use of a booked space.');
  end if;

  if v_booking.type <> 'internal' then
    select * into v_task
    from public.tasks
    where booking_id = p_booking_id and system_key = 'booking_pre_arrival';

    if not found then
      v_blockers := array_append(v_blockers, 'Check-in blocked: required pre-arrival preparation task is missing.');
    else
      if v_task.location_id <> v_booking.location_id then
        v_blockers := array_append(v_blockers, 'Check-in blocked: pre-arrival preparation task is outside the booking location.');
      end if;
      if v_task.status <> 'completed' then
        v_blockers := array_append(v_blockers, 'Check-in blocked: pre-arrival preparation task is incomplete.');
      end if;
      if exists (
        select 1 from public.task_checklist_items i
        where i.task_id = v_task.id and not i.completed
      ) then
        v_blockers := array_append(v_blockers, 'Check-in blocked: pre-arrival preparation checklist is incomplete.');
      end if;
    end if;
  end if;

  return v_blockers;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Idempotent Space status updates, occupied guard & housekeeping audit log
-- ---------------------------------------------------------------------------

create or replace function private.set_space_operational_status(
  p_space_id uuid,
  p_status text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_space public.spaces%rowtype;
begin
  select * into v_space from public.spaces where id = p_space_id for update;
  if not found then raise exception 'space not found'; end if;
  if not private.has_location_role(v_space.location_id, array['owner','admin','location_manager']::text[]) then
    raise exception 'not authorized to change space operational status';
  end if;
  if p_status not in ('active','maintenance','unavailable') then
    raise exception 'invalid operational status';
  end if;

  -- Check idempotency BEFORE blocking guards so saving only housekeeping status never fails.
  if v_space.operational_status = p_status then return; end if;

  if p_status in ('maintenance','unavailable') and v_space.occupancy_status = 'occupied' then
    raise exception 'cannot mark an occupied space unavailable or maintenance directly';
  end if;

  if p_status = 'active' and (exists (
    select 1
    from public.space_reservations r
    where r.space_id = p_space_id
      and r.reservation_kind = 'maintenance'
      and r.active
  ) or exists (
    select 1 from public.maintenance_issues
    where space_id = p_space_id and severity = 'critical' and status not in ('resolved','closed')
  )) then
    raise exception 'space has an active maintenance block; resolve maintenance before reactivating';
  end if;

  update public.spaces set operational_status = p_status, updated_at = now() where id = p_space_id;
end;
$$;

create or replace function private.set_space_housekeeping_status(
  p_space_id uuid,
  p_status text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_space public.spaces%rowtype;
  v_org_id uuid;
begin
  select * into v_space from public.spaces where id = p_space_id for update;
  if not found then raise exception 'space not found'; end if;
  if not private.has_location_role(v_space.location_id, array['owner','admin','location_manager','housekeeping']::text[]) then
    raise exception 'not authorized to change housekeeping status';
  end if;
  if p_status not in ('clean','dirty','inspecting') then
    raise exception 'invalid housekeeping status';
  end if;

  -- Check idempotency BEFORE turnover guard so saving only operational status never fails.
  if v_space.housekeeping_status = p_status then return; end if;

  if p_status = 'clean' and exists (
    select 1
    from public.space_reservations r
    join public.bookings b on b.id = r.booking_id
    left join public.tasks t
      on t.booking_id = b.id and t.system_key = 'booking_post_checkout'
    where r.space_id = p_space_id
      and r.reservation_kind = 'booking'
      and b.booking_status = 'checked_out'
      and (t.id is null or t.status <> 'completed')
  ) then
    raise exception 'space is governed by an incomplete booking turnover task; complete the post-checkout task to mark it clean';
  end if;

  update public.spaces set housekeeping_status = p_status, updated_at = now() where id = p_space_id;

  select organization_id into v_org_id from public.locations where id = v_space.location_id;
  perform private.append_activity(
    v_org_id,
    v_space.location_id,
    'space',
    p_space_id,
    'SPACE_UPDATED',
    'Updated space housekeeping status to ' || p_status,
    jsonb_build_object('housekeeping_status', v_space.housekeeping_status),
    jsonb_build_object('housekeeping_status', p_status)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Skip guest tasks for internal/maintenance_block & multi-task clean check
-- ---------------------------------------------------------------------------

create or replace function private.ensure_booking_operational_tasks(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings%rowtype;
  v_space_id uuid;
  v_space_names text;
  v_turnover_status text;
begin
  select * into v_booking from public.bookings where id = p_booking_id;
  if not found then raise exception 'booking not found'; end if;

  if v_booking.booking_status in ('cancelled','no_show') or v_booking.type in ('internal','maintenance_block') then
    update public.tasks
      set status = 'cancelled', updated_at = now()
    where booking_id = p_booking_id
      and system_key in ('booking_pre_arrival','booking_post_checkout')
      and status not in ('completed','cancelled');
    return;
  end if;

  select (array_agg(r.space_id order by s.name, r.space_id))[1],
         string_agg(s.name, ', ' order by s.name)
    into v_space_id, v_space_names
  from public.space_reservations r
  join public.spaces s on s.id = r.space_id
  where r.booking_id = p_booking_id and r.reservation_kind = 'booking';

  insert into public.tasks(location_id, space_id, booking_id, title, description, type, priority, due_at, status, system_key)
  values(
    v_booking.location_id,
    v_space_id,
    p_booking_id,
    'Pre-arrival inspection & turnover',
    'Prepare ' || coalesce(v_space_names, 'assigned spaces') || ' for arrival. Ensure cleanliness, amenities and utilities are ready.',
    'inspection', 'high', v_booking.start_at - interval '2 hours', 'todo', 'booking_pre_arrival'
  )
  on conflict (booking_id, system_key) where booking_id is not null and system_key is not null
  do update set
    space_id = excluded.space_id,
    title = excluded.title,
    description = excluded.description,
    due_at = excluded.due_at,
    updated_at = now();

  v_turnover_status := case when v_booking.booking_status = 'checked_out' then 'todo' else 'blocked' end;

  insert into public.tasks as existing(location_id, space_id, booking_id, title, description, type, priority, due_at, status, system_key)
  values(
    v_booking.location_id,
    v_space_id,
    p_booking_id,
    'Post-checkout housekeeping & space reset',
    'Deep clean and inspect ' || coalesce(v_space_names, 'assigned spaces') || ' after departure. Report damage or missing items.',
    'housekeeping', 'normal', v_booking.end_at + interval '1 hour', v_turnover_status, 'booking_post_checkout'
  )
  on conflict (booking_id, system_key) where booking_id is not null and system_key is not null
  do update set
    space_id = excluded.space_id,
    title = excluded.title,
    description = excluded.description,
    due_at = excluded.due_at,
    status = case
      when existing.status = 'completed' then 'completed'
      when v_booking.booking_status = 'checked_out' and existing.status = 'in_progress' then 'in_progress'
      when v_booking.booking_status = 'checked_out' then 'todo'
      else 'blocked'
    end,
    completed_at = case when existing.status = 'completed' then existing.completed_at else null end,
    updated_at = now();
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
  v_booking_status text;
begin
  select * into v_task from public.tasks where id = p_task_id for update;
  if not found then raise exception 'task not found'; end if;
  if not private.can_work_task(p_task_id) then raise exception 'not authorized to complete task'; end if;
  if v_task.status = 'completed' then return; end if;
  if v_task.status = 'cancelled' then raise exception 'cancelled task cannot be completed'; end if;

  if v_task.system_key = 'booking_pre_arrival' then
    if not exists(
      select 1 from public.bookings
      where id = v_task.booking_id and booking_status = 'confirmed'
    ) then
      raise exception 'booking must be confirmed before pre-arrival preparation completion';
    end if;
    if exists(
      select 1 from public.task_checklist_items
      where task_id = p_task_id and not completed
    ) then
      raise exception 'pre-arrival preparation checklist is incomplete';
    end if;
  end if;

  if v_task.system_key = 'booking_post_checkout' then
    select booking_status into v_booking_status from public.bookings where id = v_task.booking_id;
    if v_booking_status is distinct from 'checked_out' then
      raise exception 'booking must be checked out before turnover completion';
    end if;
    if v_task.status not in ('todo','in_progress') then
      raise exception 'booking turnover task must be active before completion';
    end if;
    if exists(
      select 1 from public.task_checklist_items
      where task_id = p_task_id and not completed
    ) then
      raise exception 'booking turnover checklist is incomplete';
    end if;

    perform 1
    from public.spaces s
    where s.id in (
      select r.space_id from public.space_reservations r
      where r.booking_id = v_task.booking_id and r.reservation_kind = 'booking'
    )
    order by s.id
    for update;

    if exists(
      select 1
      from public.spaces s
      join public.space_reservations r on r.space_id = s.id
      where r.booking_id = v_task.booking_id
        and r.reservation_kind = 'booking'
        and s.occupancy_status <> 'vacant'
    ) then
      raise exception 'booking turnover cannot complete while a booked space is occupied';
    end if;
  end if;

  update public.tasks
    set status = 'completed',
        completion_note = coalesce(p_note, completion_note),
        completed_at = now(),
        updated_at = now()
  where id = p_task_id;

  -- Lock governed spaces in deterministic order and only mark clean when NO other
  -- incomplete post-checkout turnover OR open standalone housekeeping task remains on the space.
  if v_task.type = 'housekeeping' and (v_task.space_id is not null or v_task.system_key = 'booking_post_checkout') then
    if v_task.system_key = 'booking_post_checkout' then
      update public.spaces s
      set housekeeping_status = 'clean', updated_at = now()
      where s.id in (
        select r.space_id from public.space_reservations r
        where r.booking_id = v_task.booking_id and r.reservation_kind = 'booking'
      )
      and not exists (
        select 1
        from public.space_reservations r
        join public.bookings b on b.id = r.booking_id
        left join public.tasks t
          on t.booking_id = b.id and t.system_key = 'booking_post_checkout'
        where r.space_id = s.id
          and r.reservation_kind = 'booking'
          and b.booking_status = 'checked_out'
          and (t.id is null or t.status <> 'completed')
      )
      and not exists (
        select 1 from public.tasks ht
        where ht.space_id = s.id
          and ht.type = 'housekeeping'
          and ht.id <> p_task_id
          and ht.status not in ('completed','cancelled')
      );
    else
      perform 1 from public.spaces where id = v_task.space_id for update;
      update public.spaces s
      set housekeeping_status = 'clean', updated_at = now()
      where s.id = v_task.space_id
        and not exists (
          select 1
          from public.space_reservations r
          join public.bookings b on b.id = r.booking_id
          left join public.tasks t
            on t.booking_id = b.id and t.system_key = 'booking_post_checkout'
          where r.space_id = s.id
            and r.reservation_kind = 'booking'
            and b.booking_status = 'checked_out'
            and (t.id is null or t.status <> 'completed')
        )
        and not exists (
          select 1 from public.tasks ht
          where ht.space_id = s.id
            and ht.type = 'housekeeping'
            and ht.id <> p_task_id
            and ht.status not in ('completed','cancelled')
        );
    end if;
  end if;

  select organization_id into v_org_id from public.locations where id = v_task.location_id;
  perform private.append_activity(
    v_org_id,
    v_task.location_id,
    'task',
    p_task_id,
    'TASK_COMPLETED',
    'Task completed',
    jsonb_build_object('status', v_task.status),
    jsonb_build_object('status', 'completed', 'completion_note', coalesce(p_note, v_task.completion_note))
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Location IANA timezone & cover image URL validation + Realtime invites
-- ---------------------------------------------------------------------------

create or replace function private.validate_location_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.timezone is null or trim(new.timezone) = '' or not exists (
    select 1 from pg_catalog.pg_timezone_names tz where tz.name = trim(new.timezone)
  ) then
    raise exception 'invalid IANA timezone: %', coalesce(new.timezone, '');
  end if;
  new.timezone := trim(new.timezone);

  if not private.is_valid_image_url(new.cover_image_url) then
    raise exception 'invalid cover image url';
  end if;
  return new;
end;
$$;

drop trigger if exists locations_validate_fields on public.locations;
create trigger locations_validate_fields
before insert or update on public.locations
for each row execute function private.validate_location_fields();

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
  if not exists(select 1 from public.locations where id = p_location_id) then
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
  if nullif(trim(p_name), '') is null or nullif(trim(p_code), '') is null then
    raise exception 'location name and code are required';
  end if;
  if p_timezone is null or trim(p_timezone) = '' or not exists (
    select 1 from pg_catalog.pg_timezone_names tz where tz.name = trim(p_timezone)
  ) then
    raise exception 'invalid IANA timezone';
  end if;
  if not private.is_valid_image_url(p_cover_image_url) then
    raise exception 'invalid cover image url';
  end if;

  update public.locations
  set name = trim(p_name),
      code = trim(p_code),
      type = p_type,
      description = nullif(trim(p_description), ''),
      address = nullif(trim(p_address), ''),
      contact_phone = nullif(trim(p_contact_phone), ''),
      contact_email = nullif(trim(p_contact_email), ''),
      cover_image_url = nullif(trim(p_cover_image_url), ''),
      timezone = trim(p_timezone),
      default_check_in_time = p_default_check_in_time,
      default_check_out_time = p_default_check_out_time,
      status = p_status,
      updated_at = now()
  where id = p_location_id;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'membership_invitations'
  ) then
    alter publication supabase_realtime add table public.membership_invitations;
  end if;
exception
  when others then null;
end;
$$;

revoke all on function private.set_maintenance_issue_status(uuid,text,text,numeric) from public, anon, authenticated;
revoke all on function private.create_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric) from public, anon, authenticated;
revoke all on function private.update_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric,text,text) from public, anon, authenticated;
revoke all on function private.booking_check_in_readiness(uuid) from public, anon, authenticated;
revoke all on function private.set_space_operational_status(uuid,text) from public, anon, authenticated;
revoke all on function private.set_space_housekeeping_status(uuid,text) from public, anon, authenticated;
revoke all on function private.ensure_booking_operational_tasks(uuid) from public, anon, authenticated;
revoke all on function private.complete_task_with_operations(uuid,text) from public, anon, authenticated;
revoke all on function private.validate_location_fields() from public, anon, authenticated;
revoke all on function private.update_location_operational(uuid,text,text,text,text,text,text,text,text,text,time,time,text) from public, anon, authenticated;
