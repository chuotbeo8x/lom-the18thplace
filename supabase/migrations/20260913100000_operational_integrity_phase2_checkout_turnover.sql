-- Operational Workflow Integrity - Phase 2: checkout and turnover integrity.
-- Booking checkout owns vacancy/dirty state. Booking-generated turnover work is
-- blocked before checkout and is the only path that may make those Spaces clean.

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

-- Existing generated turnover tasks created before this phase were exposed as
-- todo before departure, and managers could cancel them. Normalize only those
-- invalid generated lifecycle states; preserve completed work and task identity.
update public.tasks t
set status = case when b.booking_status = 'checked_out' then 'todo' else 'blocked' end,
    completed_at = null,
    updated_at = now()
from public.bookings b
where t.booking_id = b.id
  and t.system_key = 'booking_post_checkout'
  and t.status = 'cancelled';

update public.tasks t
set status = 'blocked', updated_at = now()
from public.bookings b
where t.booking_id = b.id
  and t.system_key = 'booking_post_checkout'
  and b.booking_status <> 'checked_out'
  and t.status in ('todo','in_progress');

create or replace function private.set_space_housekeeping_status(
  p_space_id uuid,
  p_status text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_space public.spaces%rowtype;
begin
  select * into v_space from public.spaces where id=p_space_id for update;
  if not found then raise exception 'space not found'; end if;
  if not private.has_location_role(v_space.location_id,array['owner','admin','location_manager','housekeeping']::text[]) then
    raise exception 'not authorized to change housekeeping status';
  end if;
  if p_status not in ('clean','dirty','inspecting') then raise exception 'invalid housekeeping status'; end if;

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

  if v_space.housekeeping_status=p_status then return; end if;
  update public.spaces set housekeeping_status=p_status,updated_at=now() where id=p_space_id;
end;
$$;

create or replace function private.update_task_core(
  p_task_id uuid,p_space_id uuid,p_booking_id uuid,p_asset_id uuid,p_maintenance_issue_id uuid,
  p_title text,p_description text,p_type text,p_priority text,p_assigned_to_person_id uuid,
  p_due_at timestamptz,p_status text
) returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_task public.tasks%rowtype; v_org_id uuid; v_person_id uuid;
  v_manager boolean; v_worker boolean; v_booking_status text;
begin
  select * into v_task from public.tasks where id=p_task_id for update;
  if not found then raise exception 'task not found'; end if;
  v_manager := private.is_task_manager(v_task.location_id);
  v_worker := private.can_work_task(p_task_id);
  if not v_manager and not v_worker then raise exception 'not authorized to update task'; end if;
  if v_task.status in ('completed','cancelled') then raise exception 'terminal task cannot be edited'; end if;
  if p_status='completed' then raise exception 'task completion must use complete_task_with_operations'; end if;
  if v_task.system_key is not null and (
    p_space_id is distinct from v_task.space_id or p_booking_id is distinct from v_task.booking_id or
    p_asset_id is distinct from v_task.asset_id or p_maintenance_issue_id is distinct from v_task.maintenance_issue_id or
    p_type is distinct from v_task.type
  ) then raise exception 'generated task linkage and type are immutable'; end if;

  if v_task.system_key = 'booking_post_checkout' then
    if p_status = 'cancelled' then raise exception 'booking turnover task cannot be cancelled'; end if;
    select booking_status into v_booking_status from public.bookings where id = v_task.booking_id;
    if v_booking_status is distinct from 'checked_out' and p_status <> 'blocked' then
      raise exception 'booking turnover task remains blocked until checkout';
    end if;
  end if;

  if not v_manager then
    if p_space_id is distinct from v_task.space_id or p_booking_id is distinct from v_task.booking_id or
       p_asset_id is distinct from v_task.asset_id or p_maintenance_issue_id is distinct from v_task.maintenance_issue_id or
       trim(p_title) is distinct from v_task.title or nullif(trim(p_description),'') is distinct from v_task.description or
       p_type is distinct from v_task.type or p_priority is distinct from v_task.priority or
       p_assigned_to_person_id is distinct from v_task.assigned_to_person_id or p_due_at is distinct from v_task.due_at
    then raise exception 'assigned worker may update task work state only'; end if;
    if p_status not in ('todo','in_progress','blocked') then raise exception 'assigned worker may not administer task lifecycle'; end if;
  end if;
  perform private.validate_task_refs(v_task.location_id,p_space_id,p_booking_id,p_asset_id,p_maintenance_issue_id,p_assigned_to_person_id);
  update public.tasks set
    space_id=p_space_id,booking_id=p_booking_id,asset_id=p_asset_id,maintenance_issue_id=p_maintenance_issue_id,
    title=trim(p_title),description=nullif(trim(p_description),''),type=p_type,priority=p_priority,
    assigned_to_person_id=p_assigned_to_person_id,due_at=p_due_at,status=p_status,updated_at=now()
  where id=p_task_id;
  select organization_id into v_org_id from public.locations where id=v_task.location_id;
  v_person_id := private.current_person_for_location(v_task.location_id);
  insert into public.activity_logs(organization_id,location_id,actor_user_id,actor_person_id,entity_type,entity_id,action,description)
  values(v_org_id,v_task.location_id,(select auth.uid()),v_person_id,'task',p_task_id,'TASK_UPDATED','Task updated');
end;
$$;

create or replace function private.set_task_checklist_item_completed(p_item_id uuid,p_completed boolean)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare v_task public.tasks%rowtype; v_booking_status text;
begin
  select t.* into v_task from public.tasks t join public.task_checklist_items i on i.task_id=t.id where i.id=p_item_id for update of t;
  if not found then raise exception 'checklist item not found'; end if;
  if not private.can_work_task(v_task.id) then raise exception 'not authorized to update task checklist'; end if;
  if v_task.status in ('completed','cancelled') then raise exception 'terminal task checklist cannot be edited'; end if;

  if v_task.system_key = 'booking_post_checkout' then
    select booking_status into v_booking_status from public.bookings where id = v_task.booking_id;
    if v_booking_status is distinct from 'checked_out' then
      raise exception 'booking must be checked out before turnover checklist work';
    end if;
    if v_task.status = 'blocked' then
      raise exception 'blocked booking turnover task cannot be worked';
    end if;
  end if;

  update public.task_checklist_items set completed=p_completed,updated_at=now() where id=p_item_id;
end;
$$;

create or replace function private.complete_task_with_operations(p_task_id uuid,p_note text default null)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_task public.tasks%rowtype;
  v_org_id uuid;
  v_person_id uuid;
  v_booking_status text;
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

  if v_task.system_key='booking_post_checkout' then
    select booking_status into v_booking_status from public.bookings where id=v_task.booking_id;
    if v_booking_status is distinct from 'checked_out' then
      raise exception 'booking must be checked out before turnover completion';
    end if;
    if v_task.status not in ('todo','in_progress') then
      raise exception 'booking turnover task must be active before completion';
    end if;
    if exists(
      select 1 from public.task_checklist_items
      where task_id=p_task_id and not completed
    ) then
      raise exception 'booking turnover checklist is incomplete';
    end if;

    perform 1
    from public.spaces s
    where s.id in (
      select r.space_id from public.space_reservations r
      where r.booking_id=v_task.booking_id and r.reservation_kind='booking'
    )
    order by s.id
    for update;

    if exists(
      select 1
      from public.spaces s
      join public.space_reservations r on r.space_id=s.id
      where r.booking_id=v_task.booking_id
        and r.reservation_kind='booking'
        and s.occupancy_status <> 'vacant'
    ) then
      raise exception 'booking turnover cannot complete while a booked space is occupied';
    end if;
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
    update public.spaces s
      set occupancy_status = 'vacant', updated_at = now()
    where s.id in (
      select r.space_id from public.space_reservations r
      where r.booking_id = p_booking_id and r.reservation_kind = 'booking'
    ) and s.occupancy_status <> 'occupied';
  end if;
end;
$$;

revoke all on function private.ensure_booking_operational_tasks(uuid) from public, anon;
revoke all on function private.set_space_housekeeping_status(uuid,text) from public, anon;
revoke all on function private.update_task_core(uuid,uuid,uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,text) from public, anon;
revoke all on function private.set_task_checklist_item_completed(uuid,boolean) from public, anon;
revoke all on function private.complete_task_with_operations(uuid,text) from public, anon;
revoke all on function private.set_booking_status_with_operations(uuid,text) from public, anon;
grant execute on function private.ensure_booking_operational_tasks(uuid) to authenticated;
grant execute on function private.set_space_housekeeping_status(uuid,text) to authenticated;
grant execute on function private.update_task_core(uuid,uuid,uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,text) to authenticated;
grant execute on function private.set_task_checklist_item_completed(uuid,boolean) to authenticated;
grant execute on function private.complete_task_with_operations(uuid,text) to authenticated;
grant execute on function private.set_booking_status_with_operations(uuid,text) to authenticated;
