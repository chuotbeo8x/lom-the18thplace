-- Assigning a maintenance issue sent the technician two notifications: one for the
-- issue (maintenance_assigned) and one for the linked maintenance task, which
-- assign_maintenance_issue reassigns in the same transaction (task_assigned).
--
-- The task notification now stays quiet when the task is reassigned to the person
-- the linked issue is already assigned to: the issue notification has told them.
-- New tasks, and tasks whose assignee differs from the issue's, still notify.

create or replace function private.trg_notify_task_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_loc_name text;
  v_space_name text;
  v_assignee_name text;
  v_should_notify boolean := false;
begin
  if new.status not in ('todo', 'in_progress', 'blocked') or new.assigned_to_person_id is null then
    return null;
  end if;

  if TG_OP = 'INSERT' then
    v_should_notify := true;
  elsif TG_OP = 'UPDATE' then
    v_should_notify := (old.assigned_to_person_id is distinct from new.assigned_to_person_id)
      and not (
        new.maintenance_issue_id is not null
        and exists (
          select 1 from public.maintenance_issues mi
          where mi.id = new.maintenance_issue_id
            and mi.assigned_to_person_id = new.assigned_to_person_id
        )
      );
  end if;

  if not v_should_notify then
    return null;
  end if;

  select l.organization_id, l.name
    into v_org_id, v_loc_name
  from public.locations l
  where l.id = new.location_id;

  if v_org_id is null then
    return null;
  end if;

  if new.space_id is not null then
    select s.name into v_space_name from public.spaces s where s.id = new.space_id;
  end if;

  select p.name into v_assignee_name from public.people p where p.id = new.assigned_to_person_id;

  perform private.enqueue_notification_event(
    v_org_id,
    new.location_id,
    'task_assigned',
    'task',
    new.id,
    new.assigned_to_person_id,
    '{}'::text[],
    'Bạn có công việc mới được giao',
    concat(
      coalesce(v_loc_name, 'Cơ sở'),
      case when v_space_name is not null then concat(' • ', v_space_name) else '' end,
      ': ', coalesce(new.title, 'Công việc'),
      case when v_assignee_name is not null then concat(' (Phụ trách: ', v_assignee_name, ')') else '' end
    ),
    '/?tab=tasks',
    case when new.priority in ('high', 'urgent') then 'high' else 'normal' end
  );

  return null;
end;
$$;

revoke all on function private.trg_notify_task_events() from public, anon, authenticated;
