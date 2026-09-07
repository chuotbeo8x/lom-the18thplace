alter function public.create_maintenance_issue(uuid,uuid,uuid,text,uuid,text,text,text[]) set schema private;
alter function private.create_maintenance_issue(uuid,uuid,uuid,text,uuid,text,text,text[]) security definer;
alter function private.create_maintenance_issue(uuid,uuid,uuid,text,uuid,text,text,text[]) set search_path = '';

alter function public.set_maintenance_issue_status(uuid,text,text) set schema private;
alter function private.set_maintenance_issue_status(uuid,text,text) security definer;
alter function private.set_maintenance_issue_status(uuid,text,text) set search_path = '';

create function public.create_maintenance_issue(
  p_location_id uuid,
  p_space_id uuid,
  p_asset_id uuid,
  p_reported_by_label text,
  p_assigned_to_person_id uuid,
  p_severity text,
  p_description text,
  p_images text[] default '{}'
) returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.create_maintenance_issue(
    p_location_id,p_space_id,p_asset_id,p_reported_by_label,
    p_assigned_to_person_id,p_severity,p_description,p_images
  );
$$;

create function public.set_maintenance_issue_status(
  p_issue_id uuid,
  p_status text,
  p_resolution text default null
) returns void
language sql
security invoker
set search_path = ''
as $$
  select private.set_maintenance_issue_status(p_issue_id,p_status,p_resolution);
$$;

revoke insert, update on public.maintenance_issues from authenticated;
drop policy if exists maintenance_insert on public.maintenance_issues;
drop policy if exists maintenance_update on public.maintenance_issues;

revoke all on function private.create_maintenance_issue(uuid,uuid,uuid,text,uuid,text,text,text[]) from public,anon;
revoke all on function private.set_maintenance_issue_status(uuid,text,text) from public,anon;
grant execute on function private.create_maintenance_issue(uuid,uuid,uuid,text,uuid,text,text,text[]) to authenticated;
grant execute on function private.set_maintenance_issue_status(uuid,text,text) to authenticated;

revoke all on function public.create_maintenance_issue(uuid,uuid,uuid,text,uuid,text,text,text[]) from public,anon;
revoke all on function public.set_maintenance_issue_status(uuid,text,text) from public,anon;
grant execute on function public.create_maintenance_issue(uuid,uuid,uuid,text,uuid,text,text,text[]) to authenticated;
grant execute on function public.set_maintenance_issue_status(uuid,text,text) to authenticated;
