alter table public.tasks add column if not exists system_key text;
create unique index if not exists tasks_booking_system_key_uidx on public.tasks(booking_id, system_key) where booking_id is not null and system_key is not null;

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
begin
  select * into v_booking from public.bookings where id = p_booking_id;
  if not found then raise exception 'booking not found'; end if;

  select min(r.space_id), string_agg(s.name, ', ' order by s.name)
    into v_space_id, v_space_names
  from public.space_reservations r
  join public.spaces s on s.id = r.space_id
  where r.booking_id = p_booking_id and r.reservation_kind = 'booking';

  insert into public.tasks(location_id, space_id, booking_id, title, description, type, priority, due_at, status, system_key)
  values(
    v_booking.location_id,
    v_space_id,
    p_booking_id,
    'Pre-arrival inspection & turnover for ' || v_booking.customer_name,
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

  insert into public.tasks(location_id, space_id, booking_id, title, description, type, priority, due_at, status, system_key)
  values(
    v_booking.location_id,
    v_space_id,
    p_booking_id,
    'Post-checkout housekeeping & space reset (' || v_booking.customer_name || ')',
    'Deep clean and inspect ' || coalesce(v_space_names, 'assigned spaces') || ' after departure. Report damage or missing items.',
    'housekeeping', 'normal', v_booking.end_at + interval '1 hour', 'todo', 'booking_post_checkout'
  )
  on conflict (booking_id, system_key) where booking_id is not null and system_key is not null
  do update set
    space_id = excluded.space_id,
    title = excluded.title,
    description = excluded.description,
    due_at = excluded.due_at,
    updated_at = now();
end;
$$;

revoke all on function private.ensure_booking_operational_tasks(uuid) from public, anon;
grant execute on function private.ensure_booking_operational_tasks(uuid) to authenticated;

create or replace function public.create_booking_with_spaces(
  p_location_id uuid, p_space_ids uuid[], p_customer_name text, p_start_at timestamptz, p_end_at timestamptz,
  p_type text default 'overnight', p_guest_count integer default 1, p_customer_email text default null,
  p_customer_phone text default null, p_source text default null, p_notes text default null,
  p_special_requests text default null, p_base_amount numeric default 0, p_cleaning_fee numeric default 0,
  p_tax_amount numeric default 0, p_discount_amount numeric default 0, p_total_amount numeric default 0,
  p_currency text default 'VND', p_deposit_amount numeric default 0
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare v_id uuid;
begin
  v_id := private.create_booking_with_spaces(p_location_id,p_space_ids,p_customer_name,p_start_at,p_end_at,p_type,p_guest_count,p_customer_email,p_customer_phone,p_source,p_notes,p_special_requests,p_base_amount,p_cleaning_fee,p_tax_amount,p_discount_amount,p_total_amount,p_currency,p_deposit_amount);
  perform private.ensure_booking_operational_tasks(v_id);
  return v_id;
end;
$$;

create or replace function public.update_booking_with_spaces(
  p_booking_id uuid, p_space_ids uuid[], p_customer_name text, p_start_at timestamptz, p_end_at timestamptz,
  p_type text, p_guest_count integer, p_customer_email text default null, p_customer_phone text default null,
  p_customer_identification text default null, p_source text default null, p_booking_status text default 'pending',
  p_payment_status text default 'unpaid', p_base_amount numeric default 0, p_cleaning_fee numeric default 0,
  p_tax_amount numeric default 0, p_discount_amount numeric default 0, p_total_amount numeric default 0,
  p_currency text default 'VND', p_deposit_amount numeric default 0, p_notes text default null,
  p_special_requests text default null
) returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform private.update_booking_with_spaces(p_booking_id,p_space_ids,p_customer_name,p_start_at,p_end_at,p_type,p_guest_count,p_customer_email,p_customer_phone,p_customer_identification,p_source,p_booking_status,p_payment_status,p_base_amount,p_cleaning_fee,p_tax_amount,p_discount_amount,p_total_amount,p_currency,p_deposit_amount,p_notes,p_special_requests);
  perform private.ensure_booking_operational_tasks(p_booking_id);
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
begin
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'booking not found'; end if;

  perform private.set_booking_status(p_booking_id, p_status);

  if p_status = 'checked_in' then
    update public.spaces s
      set occupancy_status = 'occupied', updated_at = now()
    where s.id in (select r.space_id from public.space_reservations r where r.booking_id = p_booking_id and r.reservation_kind = 'booking');
  elsif p_status = 'checked_out' then
    update public.spaces s
      set occupancy_status = 'vacant', housekeeping_status = 'dirty', updated_at = now()
    where s.id in (select r.space_id from public.space_reservations r where r.booking_id = p_booking_id and r.reservation_kind = 'booking');
    perform private.ensure_booking_operational_tasks(p_booking_id);
    update public.tasks set status = 'todo', completed_at = null, updated_at = now()
      where booking_id = p_booking_id and system_key = 'booking_post_checkout';
  elsif p_status in ('cancelled','no_show') then
    update public.spaces s
      set occupancy_status = 'vacant', updated_at = now()
    where s.id in (select r.space_id from public.space_reservations r where r.booking_id = p_booking_id and r.reservation_kind = 'booking')
      and s.occupancy_status <> 'occupied';
  end if;
end;
$$;

revoke all on function private.set_booking_status_with_operations(uuid,text) from public, anon;
grant execute on function private.set_booking_status_with_operations(uuid,text) to authenticated;

create or replace function public.set_booking_status(p_booking_id uuid,p_status text)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.set_booking_status_with_operations(p_booking_id,p_status); $$;

create or replace function public.create_maintenance_issue(
  p_location_id uuid,
  p_space_id uuid,
  p_asset_id uuid,
  p_reported_by_label text,
  p_assigned_to_person_id uuid,
  p_severity text,
  p_description text,
  p_images text[] default '{}'
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
  v_person_id uuid;
  v_org_id uuid;
begin
  if not private.has_location_role(p_location_id,array['owner','admin','location_manager','reception','housekeeping','maintenance','security']::text[]) then raise exception 'not authorized'; end if;
  if p_severity not in ('low','normal','high','critical') then raise exception 'invalid severity'; end if;
  if p_space_id is not null and not exists(select 1 from public.spaces where id=p_space_id and location_id=p_location_id) then raise exception 'space does not belong to location'; end if;
  if p_asset_id is not null and not exists(select 1 from public.assets where id=p_asset_id and location_id=p_location_id) then raise exception 'asset does not belong to location'; end if;

  select organization_id into v_org_id from public.locations where id=p_location_id;
  select person_id into v_person_id from public.organization_memberships where organization_id=v_org_id and user_id=(select auth.uid()) and status='active' limit 1;

  insert into public.maintenance_issues(id,location_id,space_id,asset_id,reported_by_person_id,reported_by_label,assigned_to_person_id,severity,description,images,status)
  values(v_id,p_location_id,p_space_id,p_asset_id,v_person_id,nullif(trim(p_reported_by_label),''),p_assigned_to_person_id,p_severity,p_description,coalesce(p_images,'{}'),'reported');

  if p_severity='critical' and p_space_id is not null then
    insert into public.space_reservations(location_id,space_id,maintenance_issue_id,reservation_kind,during,active,note)
    values(p_location_id,p_space_id,v_id,'maintenance',tstzrange(now(),'infinity','[)'),true,'Critical maintenance block');
    update public.spaces set operational_status='maintenance',updated_at=now() where id=p_space_id;
  end if;

  insert into public.activity_logs(organization_id,location_id,actor_user_id,actor_person_id,entity_type,entity_id,action,description)
  values(v_org_id,p_location_id,(select auth.uid()),v_person_id,'issue',v_id,'ISSUE_REPORTED','Maintenance issue reported');
  return v_id;
end;
$$;

create or replace function public.set_maintenance_issue_status(p_issue_id uuid,p_status text,p_resolution text default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_issue public.maintenance_issues%rowtype;
begin
  select * into v_issue from public.maintenance_issues where id=p_issue_id for update;
  if not found then raise exception 'maintenance issue not found'; end if;
  if not private.has_location_role(v_issue.location_id,array['owner','admin','location_manager','reception','housekeeping','maintenance','security']::text[]) then raise exception 'not authorized'; end if;
  if p_status not in ('reported','triaged','assigned','in_progress','resolved','closed') then raise exception 'invalid issue status'; end if;

  update public.maintenance_issues
    set status=p_status,
        resolution=coalesce(p_resolution,resolution),
        resolved_at=case when p_status='resolved' then now() else resolved_at end,
        closed_at=case when p_status='closed' then now() else closed_at end,
        updated_at=now()
  where id=p_issue_id;

  if p_status in ('resolved','closed') then
    update public.space_reservations set active=false,updated_at=now() where maintenance_issue_id=p_issue_id and reservation_kind='maintenance';
    if v_issue.space_id is not null and not exists(
      select 1 from public.space_reservations r
      where r.space_id=v_issue.space_id and r.reservation_kind='maintenance' and r.active and r.maintenance_issue_id<>p_issue_id
    ) then
      update public.spaces set operational_status='active',updated_at=now() where id=v_issue.space_id and operational_status='maintenance';
    end if;
  end if;
end;
$$;

revoke all on function public.create_maintenance_issue(uuid,uuid,uuid,text,uuid,text,text,text[]) from public, anon;
revoke all on function public.set_maintenance_issue_status(uuid,text,text) from public, anon;
grant execute on function public.create_maintenance_issue(uuid,uuid,uuid,text,uuid,text,text,text[]) to authenticated;
grant execute on function public.set_maintenance_issue_status(uuid,text,text) to authenticated;
