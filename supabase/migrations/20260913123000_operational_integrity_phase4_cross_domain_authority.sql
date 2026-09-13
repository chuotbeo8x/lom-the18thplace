-- Operational Workflow Integrity - Phase 4: cross-domain lifecycle authority.
-- Keep canonical lifecycle side effects inside their owning trusted paths.

-- A generic Space operation may not clear a Maintenance-owned critical block.
-- Preserve legitimate standalone Space operational states otherwise.
create or replace function private.set_space_operational_status(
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
  if not private.has_location_role(v_space.location_id,array['owner','admin','location_manager']::text[]) then
    raise exception 'not authorized to change space operational status';
  end if;
  if p_status not in ('active','maintenance','unavailable') then raise exception 'invalid operational status'; end if;

  if p_status = 'active' and exists (
    select 1
    from public.space_reservations r
    where r.space_id = p_space_id
      and r.reservation_kind = 'maintenance'
      and r.active
  ) then
    raise exception 'space has an active maintenance block; resolve maintenance before reactivating';
  end if;

  if v_space.operational_status=p_status then return; end if;
  update public.spaces set operational_status=p_status,updated_at=now() where id=p_space_id;
end;
$$;

-- Critical Maintenance may add its own block, but must not erase a more
-- restrictive standalone Space state such as unavailable.
create or replace function private.create_maintenance_issue(
  p_location_id uuid,p_space_id uuid,p_asset_id uuid,p_reported_by_label text,
  p_assigned_to_person_id uuid,p_severity text,p_description text,p_images text[] default '{}'
) returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  v_id uuid := gen_random_uuid(); v_task_id uuid := gen_random_uuid();
  v_person_id uuid; v_org_id uuid; v_manager boolean; v_maintenance boolean; v_initial_status text;
begin
  if not private.has_location_role(p_location_id,array['owner','admin','location_manager','reception','housekeeping','maintenance','security']::text[]) then raise exception 'not authorized to report maintenance issue'; end if;
  if p_severity not in ('low','normal','high','critical') then raise exception 'invalid severity'; end if;
  if p_space_id is not null and not exists(select 1 from public.spaces where id=p_space_id and location_id=p_location_id) then raise exception 'space does not belong to location'; end if;
  if p_asset_id is not null and not exists(select 1 from public.assets where id=p_asset_id and location_id=p_location_id) then raise exception 'asset does not belong to location'; end if;
  select organization_id into v_org_id from public.locations where id=p_location_id;
  if v_org_id is null then raise exception 'location not found'; end if;
  v_person_id := private.current_person_for_location(p_location_id);
  v_manager := private.has_location_role(p_location_id,array['owner','admin','location_manager']::text[]);
  v_maintenance := private.has_location_role(p_location_id,array['maintenance']::text[]);
  if p_assigned_to_person_id is not null then
    if not private.person_is_assignable_at_location(p_location_id,p_assigned_to_person_id,array['maintenance']::text[]) then raise exception 'maintenance assignee is not active at location'; end if;
    if not v_manager and (not v_maintenance or p_assigned_to_person_id is distinct from v_person_id) then raise exception 'report-only role may not assign maintenance'; end if;
  end if;
  v_initial_status := case when p_assigned_to_person_id is null then 'reported' else 'assigned' end;
  insert into public.maintenance_issues(id,location_id,space_id,asset_id,reported_by_person_id,reported_by_label,assigned_to_person_id,severity,description,images,status)
  values(v_id,p_location_id,p_space_id,p_asset_id,v_person_id,nullif(trim(p_reported_by_label),''),p_assigned_to_person_id,p_severity,p_description,coalesce(p_images,'{}'),v_initial_status);
  if p_severity='critical' and p_space_id is not null then
    insert into public.space_reservations(location_id,space_id,maintenance_issue_id,reservation_kind,during,active,note)
    values(p_location_id,p_space_id,v_id,'maintenance',tstzrange(now(),'infinity','[)'),true,'Critical maintenance block');
    update public.spaces
      set operational_status='maintenance',updated_at=now()
    where id=p_space_id and operational_status='active';
  end if;
  insert into public.tasks(id,location_id,space_id,asset_id,maintenance_issue_id,title,description,type,priority,assigned_to_person_id,due_at,status)
  values(v_task_id,p_location_id,p_space_id,p_asset_id,v_id,'Khắc phục sự cố: '||left(p_description,40),p_description,'maintenance',
    case p_severity when 'critical' then 'urgent' when 'high' then 'high' else 'normal' end,
    p_assigned_to_person_id,now()+interval '1 day','todo');
  insert into public.task_checklist_items(task_id,text,completed,sort_order)
  values(v_task_id,'Chẩn đoán sự cố & tiến hành sửa chữa',false,0);
  insert into public.activity_logs(organization_id,location_id,actor_user_id,actor_person_id,entity_type,entity_id,action,description)
  values(v_org_id,p_location_id,(select auth.uid()),v_person_id,'task',v_task_id,'TASK_CREATED','Task created');
  insert into public.activity_logs(organization_id,location_id,actor_user_id,actor_person_id,entity_type,entity_id,action,description)
  values(v_org_id,p_location_id,(select auth.uid()),v_person_id,'issue',v_id,'ISSUE_REPORTED','Maintenance issue reported');
  return v_id;
end;
$$;

-- Task completion owns only Task completion. A standalone housekeeping Task may
-- complete, but it may not manufacture a clean Space while Booking turnover is
-- still the canonical owner of post-checkout housekeeping state.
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
    if v_task.system_key='booking_post_checkout' then
      update public.spaces
      set housekeeping_status='clean',updated_at=now()
      where id in (
        select space_id from public.space_reservations
        where booking_id=v_task.booking_id and reservation_kind='booking'
      );
    else
      -- Serialize with checkout/turnover Space transitions first. The governance
      -- query below is a separate statement so READ COMMITTED sees a checkout
      -- that may have committed while this standalone Task was waiting.
      perform 1 from public.spaces where id=v_task.space_id for update;
      update public.spaces s
      set housekeeping_status='clean',updated_at=now()
      where s.id=v_task.space_id
        and not exists (
          select 1
          from public.space_reservations r
          join public.bookings b on b.id=r.booking_id
          left join public.tasks t
            on t.booking_id=b.id and t.system_key='booking_post_checkout'
          where r.space_id=s.id
            and r.reservation_kind='booking'
            and b.booking_status='checked_out'
            and (t.id is null or t.status <> 'completed')
        );
    end if;
  end if;

  select organization_id into v_org_id from public.locations where id=v_task.location_id;
  v_person_id := private.current_person_for_location(v_task.location_id);
  insert into public.activity_logs(organization_id,location_id,actor_user_id,actor_person_id,entity_type,entity_id,action,description)
  values(v_org_id,v_task.location_id,(select auth.uid()),v_person_id,'task',p_task_id,'TASK_COMPLETED','Task completed');
end;
$$;

revoke all on function private.set_space_operational_status(uuid,text) from public,anon;
revoke all on function private.create_maintenance_issue(uuid,uuid,uuid,text,uuid,text,text,text[]) from public,anon;
revoke all on function private.complete_task_with_operations(uuid,text) from public,anon;
grant execute on function private.set_space_operational_status(uuid,text) to authenticated;
grant execute on function private.create_maintenance_issue(uuid,uuid,uuid,text,uuid,text,text,text[]) to authenticated;
grant execute on function private.complete_task_with_operations(uuid,text) to authenticated;
