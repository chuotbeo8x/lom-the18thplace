-- Authorization Hardening Phase 2: action and lifecycle boundaries.
-- Organization remains the ownership boundary; Location remains the operational boundary.
-- Frontend capability checks are UX only. These trusted functions are authoritative.

create or replace function private.current_person_for_location(p_location_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.person_id
  from public.locations l
  join public.organization_memberships m
    on m.organization_id = l.organization_id
   and m.user_id = (select auth.uid())
   and m.status = 'active'
  where l.id = p_location_id
    and (
      m.roles && array['owner','admin']::text[]
      or exists (
        select 1 from public.membership_locations ml
        where ml.membership_id = m.id and ml.location_id = l.id
      )
    )
  limit 1;
$$;

create or replace function private.person_is_assignable_at_location(
  p_location_id uuid,
  p_person_id uuid,
  p_required_roles text[] default null
) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_person_id is not null and exists (
    select 1
    from public.locations l
    join public.organization_memberships m
      on m.organization_id = l.organization_id
     and m.person_id = p_person_id
     and m.status = 'active'
    where l.id = p_location_id
      and (
        m.roles && array['owner','admin']::text[]
        or exists (
          select 1 from public.membership_locations ml
          where ml.membership_id = m.id and ml.location_id = l.id
        )
      )
      and (p_required_roles is null or m.roles && p_required_roles)
  );
$$;

create or replace function private.is_task_manager(p_location_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_location_role(
    p_location_id,
    array['owner','admin','location_manager']::text[]
  );
$$;

create or replace function private.can_work_task(p_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.tasks t
    where t.id = p_task_id
      and (
        private.is_task_manager(t.location_id)
        or (
          private.has_location_role(
            t.location_id,
            array['reception','housekeeping','maintenance','security','collaborator']::text[]
          )
          and t.assigned_to_person_id is not null
          and t.assigned_to_person_id = private.current_person_for_location(t.location_id)
        )
      )
  );
$$;

revoke all on function private.current_person_for_location(uuid) from public, anon;
revoke all on function private.person_is_assignable_at_location(uuid,uuid,text[]) from public, anon;
revoke all on function private.is_task_manager(uuid) from public, anon;
revoke all on function private.can_work_task(uuid) from public, anon;
grant execute on function private.current_person_for_location(uuid) to authenticated;
grant execute on function private.person_is_assignable_at_location(uuid,uuid,text[]) to authenticated;
grant execute on function private.is_task_manager(uuid) to authenticated;
grant execute on function private.can_work_task(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Space: structural definition, operational state and housekeeping state are
-- separate actions. Occupancy remains Booking lifecycle-owned.
-- ---------------------------------------------------------------------------

create or replace function private.create_space(
  p_location_id uuid,
  p_name text,
  p_code text,
  p_type text,
  p_description text default null,
  p_capacity integer default 1,
  p_floor_zone text default null,
  p_images text[] default '{}',
  p_amenities text[] default '{}',
  p_operational_status text default 'active',
  p_housekeeping_status text default 'clean'
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid := gen_random_uuid();
begin
  if not private.has_location_role(p_location_id,array['owner','admin','location_manager']::text[]) then
    raise exception 'not authorized to manage space definition';
  end if;
  insert into public.spaces(
    id,location_id,name,code,type,description,capacity,floor_zone,images,amenities,
    operational_status,occupancy_status,housekeeping_status
  ) values (
    v_id,p_location_id,trim(p_name),trim(p_code),p_type,nullif(trim(p_description),''),p_capacity,
    nullif(trim(p_floor_zone),''),coalesce(p_images,'{}'),coalesce(p_amenities,'{}'),
    p_operational_status,'vacant',p_housekeeping_status
  );
  return v_id;
end;
$$;

create or replace function private.update_space_definition(
  p_space_id uuid,
  p_name text,
  p_code text,
  p_type text,
  p_description text default null,
  p_capacity integer default 1,
  p_floor_zone text default null,
  p_images text[] default '{}',
  p_amenities text[] default '{}'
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
    raise exception 'not authorized to manage space definition';
  end if;
  update public.spaces set
    name=trim(p_name), code=trim(p_code), type=p_type,
    description=nullif(trim(p_description),''), capacity=p_capacity,
    floor_zone=nullif(trim(p_floor_zone),''), images=coalesce(p_images,'{}'),
    amenities=coalesce(p_amenities,'{}'), updated_at=now()
  where id=p_space_id;
end;
$$;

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
  if v_space.operational_status=p_status then return; end if;
  update public.spaces set operational_status=p_status,updated_at=now() where id=p_space_id;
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
declare v_space public.spaces%rowtype;
begin
  select * into v_space from public.spaces where id=p_space_id for update;
  if not found then raise exception 'space not found'; end if;
  if not private.has_location_role(v_space.location_id,array['owner','admin','location_manager','housekeeping']::text[]) then
    raise exception 'not authorized to change housekeeping status';
  end if;
  if p_status not in ('clean','dirty','inspecting') then raise exception 'invalid housekeeping status'; end if;
  if v_space.housekeeping_status=p_status then return; end if;
  update public.spaces set housekeeping_status=p_status,updated_at=now() where id=p_space_id;
end;
$$;

create or replace function public.create_space(
  p_location_id uuid,
  p_name text,
  p_code text,
  p_type text,
  p_description text default null,
  p_capacity integer default 1,
  p_floor_zone text default null,
  p_images text[] default '{}',
  p_amenities text[] default '{}',
  p_operational_status text default 'active',
  p_housekeeping_status text default 'clean'
) returns uuid language sql security invoker set search_path='' as $$
  select private.create_space(p_location_id,p_name,p_code,p_type,p_description,p_capacity,p_floor_zone,p_images,p_amenities,p_operational_status,p_housekeeping_status);
$$;
create or replace function public.update_space_definition(
  p_space_id uuid,p_name text,p_code text,p_type text,p_description text default null,
  p_capacity integer default 1,p_floor_zone text default null,p_images text[] default '{}',p_amenities text[] default '{}'
) returns void language sql security invoker set search_path='' as $$
  select private.update_space_definition(p_space_id,p_name,p_code,p_type,p_description,p_capacity,p_floor_zone,p_images,p_amenities);
$$;
create or replace function public.set_space_operational_status(p_space_id uuid,p_status text)
returns void language sql security invoker set search_path='' as $$
  select private.set_space_operational_status(p_space_id,p_status);
$$;
create or replace function public.set_space_housekeeping_status(p_space_id uuid,p_status text)
returns void language sql security invoker set search_path='' as $$
  select private.set_space_housekeeping_status(p_space_id,p_status);
$$;

revoke insert, update on public.spaces from authenticated;
drop policy if exists spaces_manager_insert on public.spaces;
drop policy if exists spaces_manager_update on public.spaces;

revoke all on function private.create_space(uuid,text,text,text,text,integer,text,text[],text[],text,text) from public,anon;
revoke all on function private.update_space_definition(uuid,text,text,text,text,integer,text,text[],text[]) from public,anon;
revoke all on function private.set_space_operational_status(uuid,text) from public,anon;
revoke all on function private.set_space_housekeeping_status(uuid,text) from public,anon;
grant execute on function private.create_space(uuid,text,text,text,text,integer,text,text[],text[],text,text) to authenticated;
grant execute on function private.update_space_definition(uuid,text,text,text,text,integer,text,text[],text[]) to authenticated;
grant execute on function private.set_space_operational_status(uuid,text) to authenticated;
grant execute on function private.set_space_housekeeping_status(uuid,text) to authenticated;
revoke all on function public.create_space(uuid,text,text,text,text,integer,text,text[],text[],text,text) from public,anon;
revoke all on function public.update_space_definition(uuid,text,text,text,text,integer,text,text[],text[]) from public,anon;
revoke all on function public.set_space_operational_status(uuid,text) from public,anon;
revoke all on function public.set_space_housekeeping_status(uuid,text) from public,anon;
grant execute on function public.create_space(uuid,text,text,text,text,integer,text,text[],text[],text,text) to authenticated;
grant execute on function public.update_space_definition(uuid,text,text,text,text,integer,text,text[],text[]) to authenticated;
grant execute on function public.set_space_operational_status(uuid,text) to authenticated;
grant execute on function public.set_space_housekeeping_status(uuid,text) to authenticated;

-- ---------------------------------------------------------------------------
-- Task: Location-wide administration is managerial. Operational workers may
-- mutate checklist/work state and complete only Tasks assigned to themselves.
-- Reception may create only guest-service Tasks assigned to itself.
-- ---------------------------------------------------------------------------

create or replace function private.validate_task_refs(
  p_location_id uuid,p_space_id uuid,p_booking_id uuid,p_asset_id uuid,
  p_maintenance_issue_id uuid,p_assigned_to_person_id uuid
) returns void
language plpgsql
security definer
set search_path=''
as $$
begin
  if not exists(select 1 from public.locations where id=p_location_id) then raise exception 'location not found'; end if;
  if p_space_id is not null and not exists(select 1 from public.spaces where id=p_space_id and location_id=p_location_id) then raise exception 'space reference does not belong to location'; end if;
  if p_booking_id is not null and not exists(select 1 from public.bookings where id=p_booking_id and location_id=p_location_id) then raise exception 'booking reference does not belong to location'; end if;
  if p_asset_id is not null and not exists(select 1 from public.assets where id=p_asset_id and location_id=p_location_id) then raise exception 'asset reference does not belong to location'; end if;
  if p_maintenance_issue_id is not null and not exists(select 1 from public.maintenance_issues where id=p_maintenance_issue_id and location_id=p_location_id) then raise exception 'maintenance issue reference does not belong to location'; end if;
  if p_assigned_to_person_id is not null and not private.person_is_assignable_at_location(p_location_id,p_assigned_to_person_id,null) then
    raise exception 'assignee is not active at task location';
  end if;
end;
$$;

create or replace function private.create_task_with_checklist(
  p_location_id uuid,p_space_id uuid,p_booking_id uuid,p_asset_id uuid,p_maintenance_issue_id uuid,
  p_title text,p_description text,p_type text,p_priority text,p_assigned_to_person_id uuid,
  p_due_at timestamptz,p_status text,p_checklist jsonb default '[]'::jsonb
) returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  v_id uuid := gen_random_uuid(); v_item jsonb; v_order integer := 0;
  v_org_id uuid; v_person_id uuid; v_manager boolean;
begin
  v_manager := private.is_task_manager(p_location_id);
  v_person_id := private.current_person_for_location(p_location_id);
  if not v_manager then
    if not private.has_location_role(p_location_id,array['reception']::text[]) then raise exception 'not authorized to create task'; end if;
    if p_type <> 'guest_service' then raise exception 'reception may create guest-service tasks only'; end if;
    if v_person_id is null or p_assigned_to_person_id is distinct from v_person_id then raise exception 'reception-created task must be assigned to caller'; end if;
    if p_status <> 'todo' then raise exception 'reception-created task must start as todo'; end if;
  end if;
  if p_status='completed' then raise exception 'task completion must use complete_task_with_operations'; end if;
  if jsonb_typeof(coalesce(p_checklist,'[]'::jsonb)) <> 'array' then raise exception 'checklist must be an array'; end if;
  perform private.validate_task_refs(p_location_id,p_space_id,p_booking_id,p_asset_id,p_maintenance_issue_id,p_assigned_to_person_id);
  insert into public.tasks(id,location_id,space_id,booking_id,asset_id,maintenance_issue_id,title,description,type,priority,assigned_to_person_id,due_at,status)
  values(v_id,p_location_id,p_space_id,p_booking_id,p_asset_id,p_maintenance_issue_id,trim(p_title),nullif(trim(p_description),''),p_type,p_priority,p_assigned_to_person_id,p_due_at,p_status);
  for v_item in select value from jsonb_array_elements(coalesce(p_checklist,'[]'::jsonb)) loop
    if nullif(trim(v_item->>'text'),'') is null then raise exception 'checklist item text is required'; end if;
    insert into public.task_checklist_items(task_id,text,completed,sort_order)
    values(v_id,trim(v_item->>'text'),coalesce((v_item->>'completed')::boolean,false),v_order);
    v_order := v_order + 1;
  end loop;
  select organization_id into v_org_id from public.locations where id=p_location_id;
  insert into public.activity_logs(organization_id,location_id,actor_user_id,actor_person_id,entity_type,entity_id,action,description)
  values(v_org_id,p_location_id,(select auth.uid()),v_person_id,'task',v_id,'TASK_CREATED','Task created');
  return v_id;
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
  v_manager boolean; v_worker boolean;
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
declare v_task public.tasks%rowtype;
begin
  select t.* into v_task from public.tasks t join public.task_checklist_items i on i.task_id=t.id where i.id=p_item_id for update of t;
  if not found then raise exception 'checklist item not found'; end if;
  if not private.can_work_task(v_task.id) then raise exception 'not authorized to update task checklist'; end if;
  if v_task.status in ('completed','cancelled') then raise exception 'terminal task checklist cannot be edited'; end if;
  update public.task_checklist_items set completed=p_completed,updated_at=now() where id=p_item_id;
end;
$$;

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
  if v_task.system_key='booking_post_checkout' and not exists(select 1 from public.bookings where id=v_task.booking_id and booking_status='checked_out') then raise exception 'booking must be checked out before turnover completion'; end if;
  update public.tasks set status='completed',completion_note=coalesce(p_note,completion_note),completed_at=now(),updated_at=now() where id=p_task_id;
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

-- Keep the existing public wrappers/signatures. Re-assert grants because these
-- private SECURITY DEFINER implementations remain callable only by authenticated
-- sessions and enforce role/Location/assignee rules themselves.
revoke all on function private.validate_task_refs(uuid,uuid,uuid,uuid,uuid,uuid) from public,anon;
revoke all on function private.create_task_with_checklist(uuid,uuid,uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,text,jsonb) from public,anon;
revoke all on function private.update_task_core(uuid,uuid,uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,text) from public,anon;
revoke all on function private.set_task_checklist_item_completed(uuid,boolean) from public,anon;
revoke all on function private.complete_task_with_operations(uuid,text) from public,anon;
grant execute on function private.validate_task_refs(uuid,uuid,uuid,uuid,uuid,uuid) to authenticated;
grant execute on function private.create_task_with_checklist(uuid,uuid,uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,text,jsonb) to authenticated;
grant execute on function private.update_task_core(uuid,uuid,uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,text) to authenticated;
grant execute on function private.set_task_checklist_item_completed(uuid,boolean) to authenticated;
grant execute on function private.complete_task_with_operations(uuid,text) to authenticated;

-- ---------------------------------------------------------------------------
-- Maintenance: reporting is broad operational participation; triage/assignment
-- and closure are managerial; an assigned maintenance technician can start and
-- resolve its own issue. Reopen remains unsupported by the canonical model.
-- ---------------------------------------------------------------------------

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
    update public.spaces set operational_status='maintenance',updated_at=now() where id=p_space_id;
  end if;
  -- Generated repair Task is an internal lifecycle side effect. It must not
  -- grant the reporting caller general Task-create authority.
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

create or replace function private.assign_maintenance_issue(p_issue_id uuid,p_assigned_to_person_id uuid)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare v_issue public.maintenance_issues%rowtype;
begin
  select * into v_issue from public.maintenance_issues where id=p_issue_id for update;
  if not found then raise exception 'maintenance issue not found'; end if;
  if not private.has_location_role(v_issue.location_id,array['owner','admin','location_manager']::text[]) then raise exception 'not authorized to assign maintenance'; end if;
  if v_issue.status in ('resolved','closed') then raise exception 'terminal maintenance issue cannot be assigned'; end if;
  if not private.person_is_assignable_at_location(v_issue.location_id,p_assigned_to_person_id,array['maintenance']::text[]) then raise exception 'maintenance assignee is not active at location'; end if;
  update public.maintenance_issues set
    assigned_to_person_id=p_assigned_to_person_id,
    status=case when status in ('reported','triaged') then 'assigned' else status end,
    updated_at=now()
  where id=p_issue_id;
  update public.tasks set assigned_to_person_id=p_assigned_to_person_id,updated_at=now()
  where maintenance_issue_id=p_issue_id and type='maintenance' and status not in ('completed','cancelled');
  perform private.append_activity((select organization_id from public.locations where id=v_issue.location_id),v_issue.location_id,'issue',p_issue_id,'ISSUE_ASSIGNED','Assigned maintenance issue');
end;
$$;

create or replace function private.set_maintenance_issue_status(p_issue_id uuid,p_status text,p_resolution text default null)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_issue public.maintenance_issues%rowtype; v_person_id uuid; v_manager boolean; v_technician boolean; v_allowed boolean := false;
begin
  select * into v_issue from public.maintenance_issues where id=p_issue_id for update;
  if not found then raise exception 'maintenance issue not found'; end if;
  if p_status not in ('reported','triaged','assigned','in_progress','resolved','closed') then raise exception 'invalid issue status'; end if;
  if v_issue.status=p_status then return; end if;
  if v_issue.status='closed' or (v_issue.status='resolved' and p_status<>'closed') then raise exception 'terminal maintenance issue cannot be reopened'; end if;
  v_person_id := private.current_person_for_location(v_issue.location_id);
  v_manager := private.has_location_role(v_issue.location_id,array['owner','admin','location_manager']::text[]);
  v_technician := private.has_location_role(v_issue.location_id,array['maintenance']::text[])
    and v_issue.assigned_to_person_id is not null
    and v_issue.assigned_to_person_id=v_person_id;
  if v_manager then
    v_allowed := (v_issue.status='reported' and p_status='triaged')
      or (v_issue.status='assigned' and p_status='in_progress')
      or (v_issue.status='in_progress' and p_status='resolved')
      or (v_issue.status='resolved' and p_status='closed');
  elsif v_technician then
    v_allowed := (v_issue.status='assigned' and p_status='in_progress')
      or (v_issue.status='in_progress' and p_status='resolved');
  end if;
  if not v_allowed then raise exception 'maintenance transition not authorized'; end if;
  update public.maintenance_issues set
    status=p_status,
    resolution=case when p_status='resolved' then coalesce(p_resolution,resolution) else resolution end,
    resolved_at=case when p_status='resolved' then now() else resolved_at end,
    closed_at=case when p_status='closed' then now() else closed_at end,
    updated_at=now()
  where id=p_issue_id;
  if p_status='resolved' then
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

create or replace function public.assign_maintenance_issue(p_issue_id uuid,p_assigned_to_person_id uuid)
returns void language sql security invoker set search_path='' as $$
  select private.assign_maintenance_issue(p_issue_id,p_assigned_to_person_id);
$$;

revoke all on function private.create_maintenance_issue(uuid,uuid,uuid,text,uuid,text,text,text[]) from public,anon;
revoke all on function private.assign_maintenance_issue(uuid,uuid) from public,anon;
revoke all on function private.set_maintenance_issue_status(uuid,text,text) from public,anon;
grant execute on function private.create_maintenance_issue(uuid,uuid,uuid,text,uuid,text,text,text[]) to authenticated;
grant execute on function private.assign_maintenance_issue(uuid,uuid) to authenticated;
grant execute on function private.set_maintenance_issue_status(uuid,text,text) to authenticated;
revoke all on function public.assign_maintenance_issue(uuid,uuid) from public,anon;
grant execute on function public.assign_maintenance_issue(uuid,uuid) to authenticated;

-- Reassert that direct canonical Task/Maintenance DML stays closed.
revoke insert, update on public.tasks, public.task_checklist_items, public.maintenance_issues from authenticated;
