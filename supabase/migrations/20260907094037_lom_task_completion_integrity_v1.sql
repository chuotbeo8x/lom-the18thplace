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

  update public.tasks
    set status='completed', completion_note=coalesce(p_note,completion_note), completed_at=now(), updated_at=now()
  where id=p_task_id;

  if v_task.type='housekeeping' and v_task.space_id is not null then
    update public.spaces set housekeeping_status='clean',updated_at=now() where id=v_task.space_id;
  end if;

  select organization_id into v_org_id from public.locations where id=v_task.location_id;
  select person_id into v_person_id from public.organization_memberships where organization_id=v_org_id and user_id=(select auth.uid()) and status='active' limit 1;
  insert into public.activity_logs(organization_id,location_id,actor_user_id,actor_person_id,entity_type,entity_id,action,description)
  values(v_org_id,v_task.location_id,(select auth.uid()),v_person_id,'task',p_task_id,'TASK_COMPLETED','Task completed');
end;
$$;

create or replace function public.complete_task_with_operations(p_task_id uuid,p_note text default null)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.complete_task_with_operations(p_task_id,p_note); $$;

revoke all on function private.complete_task_with_operations(uuid,text) from public,anon;
revoke all on function public.complete_task_with_operations(uuid,text) from public,anon;
grant execute on function private.complete_task_with_operations(uuid,text) to authenticated;
grant execute on function public.complete_task_with_operations(uuid,text) to authenticated;
