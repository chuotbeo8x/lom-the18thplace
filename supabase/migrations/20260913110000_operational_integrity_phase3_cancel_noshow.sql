-- Operational Workflow Integrity - Phase 3: cancellation and no-show convergence.
-- Terminal Booking states release reservation authority and close obsolete generated
-- operational work without deleting Tasks or erasing completed historical work.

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

  -- A cancelled/no-show Booking must never manufacture fresh operational work.
  -- Existing incomplete generated work becomes terminal, while completed work,
  -- Task IDs, checklist/history and completion evidence are preserved.
  if v_booking.booking_status in ('cancelled','no_show') then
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

  if not private.has_location_role(v_booking.location_id,array['owner','admin','location_manager','reception']::text[]) then
    raise exception 'not authorized';
  end if;
  if v_booking.booking_status = p_status then return; end if;

  if p_status in ('checked_in','checked_out') then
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
    -- Serialize terminal convergence with any concurrent generated Task work.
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
    -- Do not manufacture vacancy over an already-occupied Space. Under the
    -- canonical state machine these terminal transitions occur before check-in;
    -- the predicate fails closed if legacy data is contradictory.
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

revoke all on function private.ensure_booking_operational_tasks(uuid) from public, anon;
revoke all on function private.set_booking_status_with_operations(uuid,text) from public, anon;
grant execute on function private.ensure_booking_operational_tasks(uuid) to authenticated;
grant execute on function private.set_booking_status_with_operations(uuid,text) to authenticated;
