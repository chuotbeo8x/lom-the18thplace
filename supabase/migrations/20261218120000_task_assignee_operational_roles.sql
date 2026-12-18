-- A Task could be assigned to someone whose only role is accountant. The Tasks
-- screen already leaves accountant-only people out of the assignee list; the
-- database now refuses it too, so a direct call cannot do what the screen does not
-- offer. People with an accountant role plus another role can still hold Tasks.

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
  if p_assigned_to_person_id is not null and not private.person_is_assignable_at_location(
    p_location_id,
    p_assigned_to_person_id,
    array['owner','admin','location_manager','reception','housekeeping','maintenance','security','collaborator']::text[]
  ) then
    raise exception 'assignee is not active at task location';
  end if;
end;
$$;

revoke all on function private.validate_task_refs(uuid,uuid,uuid,uuid,uuid,uuid) from public, anon, authenticated;
