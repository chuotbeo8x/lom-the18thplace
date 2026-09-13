-- Phase 4 follow-up: record only whether this critical Maintenance issue itself
-- moved a Space from standalone active -> maintenance. This is provenance, not
-- a new lifecycle status, and prevents resolution from manufacturing `active`
-- over a pre-existing standalone unavailable/maintenance state.

alter table public.maintenance_issues
  add column if not exists space_block_restore_active boolean not null default false;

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
  v_space_status text; v_restore_active boolean := false;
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

  if p_severity='critical' and p_space_id is not null then
    select operational_status into v_space_status
    from public.spaces where id=p_space_id for update;
    v_restore_active := v_space_status='active';
  end if;

  v_initial_status := case when p_assigned_to_person_id is null then 'reported' else 'assigned' end;
  insert into public.maintenance_issues(
    id,location_id,space_id,asset_id,reported_by_person_id,reported_by_label,
    assigned_to_person_id,severity,description,images,status,space_block_restore_active
  ) values(
    v_id,p_location_id,p_space_id,p_asset_id,v_person_id,nullif(trim(p_reported_by_label),''),
    p_assigned_to_person_id,p_severity,p_description,coalesce(p_images,'{}'),v_initial_status,v_restore_active
  );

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

create or replace function private.set_maintenance_issue_status(
  p_issue_id uuid,
  p_status text,
  p_resolution text default null
) returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_issue public.maintenance_issues%rowtype;
  v_person_id uuid;
  v_manager boolean;
  v_technician boolean;
  v_allowed boolean := false;
begin
  select * into v_issue
  from public.maintenance_issues
  where id=p_issue_id
  for update;

  if not found then raise exception 'maintenance issue not found'; end if;
  if p_status not in ('reported','triaged','assigned','in_progress','resolved','closed') then raise exception 'invalid issue status'; end if;

  v_person_id := private.current_person_for_location(v_issue.location_id);
  v_manager := private.has_location_role(v_issue.location_id,array['owner','admin','location_manager']::text[]);
  v_technician := private.has_location_role(v_issue.location_id,array['maintenance']::text[])
    and v_issue.assigned_to_person_id is not null
    and v_issue.assigned_to_person_id=v_person_id;

  if not v_manager and not v_technician then
    raise exception 'maintenance transition not authorized';
  end if;
  if v_issue.status=p_status then return; end if;

  if v_issue.status='closed' or (v_issue.status='resolved' and p_status<>'closed') then
    raise exception 'terminal maintenance issue cannot be reopened';
  end if;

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
    update public.space_reservations
    set active=false,updated_at=now()
    where maintenance_issue_id=p_issue_id and reservation_kind='maintenance';

    if v_issue.space_id is not null
       and v_issue.space_block_restore_active
       and not exists(
         select 1 from public.space_reservations r
         where r.space_id=v_issue.space_id
           and r.reservation_kind='maintenance'
           and r.active
           and r.maintenance_issue_id<>p_issue_id
       ) then
      update public.spaces
      set operational_status='active',updated_at=now()
      where id=v_issue.space_id and operational_status='maintenance';
    end if;
  end if;

  perform private.append_activity(
    (select organization_id from public.locations where id=v_issue.location_id),
    v_issue.location_id,
    'issue',
    p_issue_id,
    'ISSUE_STATUS_CHANGED',
    'Changed maintenance status to '||p_status
  );
end;
$$;

revoke all on function private.create_maintenance_issue(uuid,uuid,uuid,text,uuid,text,text,text[]) from public,anon;
revoke all on function private.set_maintenance_issue_status(uuid,text,text) from public,anon;
grant execute on function private.create_maintenance_issue(uuid,uuid,uuid,text,uuid,text,text,text[]) to authenticated;
grant execute on function private.set_maintenance_issue_status(uuid,text,text) to authenticated;
