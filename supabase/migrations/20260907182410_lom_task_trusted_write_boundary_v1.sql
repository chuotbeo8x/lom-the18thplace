create or replace function private.validate_task_refs(
  p_location_id uuid,
  p_space_id uuid,
  p_booking_id uuid,
  p_asset_id uuid,
  p_maintenance_issue_id uuid,
  p_assigned_to_person_id uuid
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id uuid;
begin
  select organization_id into v_org_id from public.locations where id = p_location_id;
  if v_org_id is null then raise exception 'location not found'; end if;
  if p_space_id is not null and not exists(select 1 from public.spaces where id=p_space_id and location_id=p_location_id) then raise exception 'space reference does not belong to location'; end if;
  if p_booking_id is not null and not exists(select 1 from public.bookings where id=p_booking_id and location_id=p_location_id) then raise exception 'booking reference does not belong to location'; end if;
  if p_asset_id is not null and not exists(select 1 from public.assets where id=p_asset_id and location_id=p_location_id) then raise exception 'asset reference does not belong to location'; end if;
  if p_maintenance_issue_id is not null and not exists(select 1 from public.maintenance_issues where id=p_maintenance_issue_id and location_id=p_location_id) then raise exception 'maintenance issue reference does not belong to location'; end if;
  if p_assigned_to_person_id is not null and not exists(select 1 from public.people where id=p_assigned_to_person_id and organization_id=v_org_id) then raise exception 'assignee does not belong to organization'; end if;
end;
$$;

create or replace function private.create_task_with_checklist(
  p_location_id uuid,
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
  p_status text,
  p_checklist jsonb default '[]'::jsonb
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
  v_item jsonb;
  v_order integer := 0;
  v_org_id uuid;
  v_person_id uuid;
begin
  if not private.has_location_role(p_location_id,array['owner','admin','location_manager','reception','housekeeping','maintenance','security','collaborator']::text[]) then raise exception 'not authorized'; end if;
  if p_status = 'completed' then raise exception 'task completion must use complete_task_with_operations'; end if;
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
  select person_id into v_person_id from public.organization_memberships where organization_id=v_org_id and user_id=(select auth.uid()) and status='active' limit 1;
  insert into public.activity_logs(organization_id,location_id,actor_user_id,actor_person_id,entity_type,entity_id,action,description)
  values(v_org_id,p_location_id,(select auth.uid()),v_person_id,'task',v_id,'TASK_CREATED','Task created');
  return v_id;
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

create or replace function private.set_task_checklist_item_completed(p_item_id uuid,p_completed boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_location_id uuid;
begin
  select t.location_id into v_location_id
  from public.task_checklist_items i join public.tasks t on t.id=i.task_id
  where i.id=p_item_id;
  if v_location_id is null then raise exception 'checklist item not found'; end if;
  if not private.has_location_role(v_location_id,array['owner','admin','location_manager','reception','housekeeping','maintenance','security','collaborator']::text[]) then raise exception 'not authorized'; end if;
  update public.task_checklist_items set completed=p_completed,updated_at=now() where id=p_item_id;
end;
$$;

create or replace function public.create_task_with_checklist(
  p_location_id uuid,
  p_space_id uuid default null,
  p_booking_id uuid default null,
  p_asset_id uuid default null,
  p_maintenance_issue_id uuid default null,
  p_title text default '',
  p_description text default null,
  p_type text default 'other',
  p_priority text default 'normal',
  p_assigned_to_person_id uuid default null,
  p_due_at timestamptz default null,
  p_status text default 'todo',
  p_checklist jsonb default '[]'::jsonb
) returns uuid language sql security invoker set search_path = '' as $$
  select private.create_task_with_checklist(p_location_id,p_space_id,p_booking_id,p_asset_id,p_maintenance_issue_id,p_title,p_description,p_type,p_priority,p_assigned_to_person_id,p_due_at,p_status,p_checklist);
$$;

create or replace function public.update_task_core(
  p_task_id uuid,
  p_space_id uuid default null,
  p_booking_id uuid default null,
  p_asset_id uuid default null,
  p_maintenance_issue_id uuid default null,
  p_title text default '',
  p_description text default null,
  p_type text default 'other',
  p_priority text default 'normal',
  p_assigned_to_person_id uuid default null,
  p_due_at timestamptz default null,
  p_status text default 'todo'
) returns void language sql security invoker set search_path = '' as $$
  select private.update_task_core(p_task_id,p_space_id,p_booking_id,p_asset_id,p_maintenance_issue_id,p_title,p_description,p_type,p_priority,p_assigned_to_person_id,p_due_at,p_status);
$$;

create or replace function public.set_task_checklist_item_completed(p_item_id uuid,p_completed boolean)
returns void language sql security invoker set search_path = '' as $$
  select private.set_task_checklist_item_completed(p_item_id,p_completed);
$$;

revoke insert, update on public.tasks from authenticated;
revoke insert, update on public.task_checklist_items from authenticated;
drop policy if exists tasks_insert on public.tasks;
drop policy if exists tasks_update on public.tasks;
drop policy if exists task_checklist_insert on public.task_checklist_items;
drop policy if exists task_checklist_update on public.task_checklist_items;

revoke all on function private.validate_task_refs(uuid,uuid,uuid,uuid,uuid,uuid) from public,anon;
revoke all on function private.create_task_with_checklist(uuid,uuid,uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,text,jsonb) from public,anon;
revoke all on function private.update_task_core(uuid,uuid,uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,text) from public,anon;
revoke all on function private.set_task_checklist_item_completed(uuid,boolean) from public,anon;
grant execute on function private.validate_task_refs(uuid,uuid,uuid,uuid,uuid,uuid) to authenticated;
grant execute on function private.create_task_with_checklist(uuid,uuid,uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,text,jsonb) to authenticated;
grant execute on function private.update_task_core(uuid,uuid,uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,text) to authenticated;
grant execute on function private.set_task_checklist_item_completed(uuid,boolean) to authenticated;

revoke all on function public.create_task_with_checklist(uuid,uuid,uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,text,jsonb) from public,anon;
revoke all on function public.update_task_core(uuid,uuid,uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,text) from public,anon;
revoke all on function public.set_task_checklist_item_completed(uuid,boolean) from public,anon;
grant execute on function public.create_task_with_checklist(uuid,uuid,uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,text,jsonb) to authenticated;
grant execute on function public.update_task_core(uuid,uuid,uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,text) to authenticated;
grant execute on function public.set_task_checklist_item_completed(uuid,boolean) to authenticated;
