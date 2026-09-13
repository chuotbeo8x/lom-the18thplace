-- Operational Workflow Integrity - Phase 1: Booking readiness and check-in integrity.
-- Readiness is derived from canonical Booking, reservation, Space, Maintenance and Task state.

create or replace function private.booking_check_in_readiness(p_booking_id uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings%rowtype;
  v_task public.tasks%rowtype;
  v_space record;
  v_blockers text[] := '{}'::text[];
begin
  select * into v_booking from public.bookings where id = p_booking_id;
  if not found then
    return array['Check-in blocked: booking not found.']::text[];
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

  return v_blockers;
end;
$$;

revoke all on function private.booking_check_in_readiness(uuid) from public, anon, authenticated;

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

  if p_status = 'checked_in' then
    -- Lock the canonical reservation, Space and preparation Task rows before deriving readiness.
    -- Booking edits already serialize on the Booking row; these locks prevent a concurrent
    -- Space/Task mutation from changing readiness between evaluation and occupancy update.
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

    perform 1
    from public.tasks t
    where t.booking_id = p_booking_id and t.system_key = 'booking_pre_arrival'
    order by t.id
    for update;

    v_blockers := private.booking_check_in_readiness(p_booking_id);
    if cardinality(v_blockers) > 0 then
      raise exception '%', array_to_string(v_blockers, '; ');
    end if;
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
    update public.tasks set status = 'todo', completed_at = null, updated_at = now()
      where booking_id = p_booking_id and system_key = 'booking_post_checkout';
  elsif p_status in ('cancelled','no_show') then
    update public.spaces s
      set occupancy_status = 'vacant', updated_at = now()
    where s.id in (
      select r.space_id from public.space_reservations r
      where r.booking_id = p_booking_id and r.reservation_kind = 'booking'
    ) and s.occupancy_status <> 'occupied';
  end if;
end;
$$;

revoke all on function private.set_booking_status_with_operations(uuid,text) from public, anon;
grant execute on function private.set_booking_status_with_operations(uuid,text) to authenticated;

create or replace function private.complete_task_with_operations(p_task_id uuid,p_note text default null)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare v_task public.tasks%rowtype; v_org_id uuid; v_person_id uuid;
begin
  select * into v_task from public.tasks where id=p_task_id for update;
  if not found then raise exception 'task not found'; end if;
  if not private.can_work_task(p_task_id) then raise exception 'not authorized to complete task'; end if;
  if v_task.status='completed' then return; end if;
  if v_task.status='cancelled' then raise exception 'cancelled task cannot be completed'; end if;

  if v_task.system_key='booking_pre_arrival' then
    if not exists(
      select 1 from public.bookings
      where id=v_task.booking_id and booking_status='confirmed'
    ) then
      raise exception 'booking must be confirmed before pre-arrival preparation completion';
    end if;
    if exists(
      select 1 from public.task_checklist_items
      where task_id=p_task_id and not completed
    ) then
      raise exception 'pre-arrival preparation checklist is incomplete';
    end if;
  end if;

  if v_task.system_key='booking_post_checkout' and not exists(
    select 1 from public.bookings where id=v_task.booking_id and booking_status='checked_out'
  ) then
    raise exception 'booking must be checked out before turnover completion';
  end if;

  update public.tasks
    set status='completed',completion_note=coalesce(p_note,completion_note),completed_at=now(),updated_at=now()
  where id=p_task_id;

  if v_task.type='housekeeping' and v_task.space_id is not null then
    update public.spaces set housekeeping_status='clean',updated_at=now()
    where id=v_task.space_id or (v_task.system_key='booking_post_checkout' and id in
      (select space_id from public.space_reservations where booking_id=v_task.booking_id and reservation_kind='booking'));
  end if;

  select organization_id into v_org_id from public.locations where id=v_task.location_id;
  v_person_id := private.current_person_for_location(v_task.location_id);
  insert into public.activity_logs(organization_id,location_id,actor_user_id,actor_person_id,entity_type,entity_id,action,description)
  values(v_org_id,v_task.location_id,(select auth.uid()),v_person_id,'task',p_task_id,'TASK_COMPLETED','Task completed');
end;
$$;

revoke all on function private.complete_task_with_operations(uuid,text) from public,anon;
grant execute on function private.complete_task_with_operations(uuid,text) to authenticated;
