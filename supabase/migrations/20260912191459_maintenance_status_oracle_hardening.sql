-- Independent final-review follow-up: a known out-of-scope Maintenance UUID could
-- reveal whether its current status matched the requested status because the
-- idempotent return ran before the Location/role check. Preserve idempotency for
-- legitimate managers / assigned technicians, but authorize the caller first.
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

  -- A same-status call is idempotent only for a caller who is already authorized
  -- to participate in this issue's trusted lifecycle at its canonical Location.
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

    if v_issue.space_id is not null and not exists(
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
