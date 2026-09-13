-- Final acceptance F1: an incident must be recordable during a reserved/occupied stay.
-- Preserve the existing exclusion constraint and every Booking reservation. Reserve
-- only currently unreserved portions of the critical block. The unresolved canonical
-- Issue remains authoritative for admission even when an existing Booking fills a gap.

create or replace function private.reserve_critical_maintenance_gaps(p_space_id uuid,p_issue_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare v_covered tstzmultirange; v_gap tstzrange; v_location_id uuid;
begin
  select location_id into v_location_id from public.spaces where id=p_space_id for update;
  if not exists(select 1 from public.maintenance_issues where id=p_issue_id
    and space_id=p_space_id and severity='critical' and status not in ('resolved','closed')) then
    raise exception 'active critical issue required';
  end if;
  select coalesce(range_agg(during),'{}'::tstzmultirange) into v_covered
  from public.space_reservations where space_id=p_space_id and active;
  for v_gap in select unnest(tstzmultirange(tstzrange(now(),'infinity','[)'))-v_covered) loop
    insert into public.space_reservations(location_id,space_id,maintenance_issue_id,reservation_kind,during,active,note)
    values(v_location_id,p_space_id,p_issue_id,'maintenance',v_gap,true,'Critical maintenance block');
  end loop;
end;
$$;
revoke all on function private.reserve_critical_maintenance_gaps(uuid,uuid) from public,anon,authenticated;

-- Serialize Booking admission with incident creation on the canonical Space row.
-- Released Booking intervals must remain unavailable while an issue is unresolved.
-- Existing unchanged reservations may keep their commitments; arrival readiness is
-- separately enforced by the existing trusted check-in gate.
create or replace function private.guard_critical_maintenance_booking_reservation()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.reservation_kind<>'booking' or not new.active then return new; end if;
  perform 1 from public.spaces where id=new.space_id for update;
  if tg_op='UPDATE' and old.active and old.reservation_kind='booking'
    and old.space_id=new.space_id and old.booking_id=new.booking_id
    and old.during=new.during then return new; end if;
  if exists(select 1 from public.maintenance_issues where space_id=new.space_id
    and severity='critical' and status not in ('resolved','closed')
    and new.during && tstzrange(reported_at,'infinity','[)')) then
    raise exception using errcode='23P01',message='critical maintenance exclusion blocks new booking reservations';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_critical_maintenance_booking_reservation() from public,anon,authenticated;
create trigger critical_maintenance_booking_reservation_guard
before insert or update on public.space_reservations
for each row execute function private.guard_critical_maintenance_booking_reservation();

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
    perform private.reserve_critical_maintenance_gaps(p_space_id, v_id);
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
  v_remaining_issue_id uuid;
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

  if v_issue.space_id is not null and v_issue.severity='critical' then
    perform 1 from public.spaces where id=v_issue.space_id for update;
  end if;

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

    if v_issue.space_id is not null and v_issue.severity='critical' then
      select id into v_remaining_issue_id from public.maintenance_issues
      where space_id=v_issue.space_id and severity='critical' and status not in ('resolved','closed')
      order by id limit 1;

      if v_remaining_issue_id is not null then
        -- Transfer only existing restoration provenance; never infer it from status.
        if v_issue.space_block_restore_active then
          update public.maintenance_issues set space_block_restore_active=true
          where id=v_remaining_issue_id;
        end if;
        perform private.reserve_critical_maintenance_gaps(v_issue.space_id,v_remaining_issue_id);
      elsif v_issue.space_block_restore_active and not exists(
        select 1 from public.space_reservations
        where space_id=v_issue.space_id and reservation_kind='maintenance' and active
      ) then
        update public.spaces set operational_status='active',updated_at=now()
        where id=v_issue.space_id and operational_status='maintenance';
      end if;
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

  if p_status = 'active' and (exists (
    select 1
    from public.space_reservations r
    where r.space_id = p_space_id
      and r.reservation_kind = 'maintenance'
      and r.active
  ) or exists (
    select 1 from public.maintenance_issues
    where space_id=p_space_id and severity='critical' and status not in ('resolved','closed')
  )) then
    raise exception 'space has an active maintenance block; resolve maintenance before reactivating';
  end if;

  if v_space.operational_status=p_status then return; end if;
  update public.spaces set operational_status=p_status,updated_at=now() where id=p_space_id;
end;
$$;


revoke all on function private.create_maintenance_issue(uuid,uuid,uuid,text,uuid,text,text,text[]) from public,anon;
revoke all on function private.set_maintenance_issue_status(uuid,text,text) from public,anon;
revoke all on function private.set_space_operational_status(uuid,text) from public,anon;
grant execute on function private.create_maintenance_issue(uuid,uuid,uuid,text,uuid,text,text,text[]) to authenticated;
grant execute on function private.set_maintenance_issue_status(uuid,text,text) to authenticated;
grant execute on function private.set_space_operational_status(uuid,text) to authenticated;

-- Preserve existing guest-detail edits under the new critical admission guard.
create or replace function private.update_booking_with_spaces(
  p_booking_id uuid,
  p_space_ids uuid[],
  p_customer_name text,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_type text,
  p_guest_count integer,
  p_customer_email text default null,
  p_customer_phone text default null,
  p_customer_identification text default null,
  p_source text default null,
  p_booking_status text default 'pending',
  p_payment_status text default 'unpaid',
  p_base_amount numeric default 0,
  p_cleaning_fee numeric default 0,
  p_tax_amount numeric default 0,
  p_discount_amount numeric default 0,
  p_total_amount numeric default 0,
  p_currency text default 'VND',
  p_deposit_amount numeric default 0,
  p_notes text default null,
  p_special_requests text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings%rowtype;
  v_space_id uuid;
  v_active boolean;
  v_reservations_changed boolean;
begin
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'booking not found'; end if;

  if not private.has_location_role(v_booking.location_id, array['owner','admin','location_manager','reception']::text[]) then
    raise exception 'not authorized';
  end if;

  if p_start_at >= p_end_at then raise exception 'invalid booking interval'; end if;
  if coalesce(array_length(p_space_ids, 1), 0) = 0 then raise exception 'booking requires at least one space'; end if;
  if p_booking_status <> v_booking.booking_status then
    raise exception 'booking status must be changed through set_booking_status';
  end if;
  if p_payment_status not in ('unpaid','partial','paid','refunded') then raise exception 'invalid payment status'; end if;
  if p_type not in ('overnight','day_use','event','internal','maintenance_block') then raise exception 'invalid booking type'; end if;
  if p_guest_count <= 0 then raise exception 'guest count must be positive'; end if;

  if exists(
    select 1
    from unnest(p_space_ids) s(id)
    left join public.spaces sp on sp.id = s.id and sp.location_id = v_booking.location_id
    where sp.id is null
  ) then
    raise exception 'space does not belong to booking location';
  end if;

  if v_booking.booking_status in ('checked_in','checked_out','cancelled','no_show') and
    (select array_agg(x order by x) from unnest(p_space_ids) x) is distinct from
    (select array_agg(space_id order by space_id) from public.space_reservations where booking_id=p_booking_id and reservation_kind='booking')
  then raise exception 'cannot reassign spaces after arrival or closure'; end if;
  v_active := v_booking.booking_status in ('pending','confirmed','checked_in');

  -- Metadata-only edits retain the existing commitment. Replacing unchanged rows
  -- would incorrectly treat the occupied guest as new admission during an incident.
  v_reservations_changed :=
    (select array_agg(x order by x) from unnest(p_space_ids) x) is distinct from
    (select array_agg(space_id order by space_id) from public.space_reservations
      where booking_id=p_booking_id and reservation_kind='booking')
    or exists(select 1 from public.space_reservations where booking_id=p_booking_id
      and reservation_kind='booking' and (
        during is distinct from tstzrange(p_start_at,p_end_at,'[)')
        or active is distinct from v_active or location_id<>v_booking.location_id
      ));
  if v_reservations_changed then
    delete from public.space_reservations
    where booking_id = p_booking_id and reservation_kind = 'booking';
  end if;

  update public.bookings
  set customer_name = p_customer_name,
      customer_email = p_customer_email,
      customer_phone = p_customer_phone,
      customer_identification = p_customer_identification,
      guest_count = p_guest_count,
      start_at = p_start_at,
      end_at = p_end_at,
      type = p_type,
      source = p_source,
      payment_status = p_payment_status,
      base_amount = p_base_amount,
      cleaning_fee = p_cleaning_fee,
      tax_amount = p_tax_amount,
      discount_amount = p_discount_amount,
      total_amount = p_total_amount,
      currency = upper(p_currency)::char(3),
      deposit_amount = p_deposit_amount,
      notes = p_notes,
      special_requests = p_special_requests,
      updated_at = now()
  where id = p_booking_id;

  if v_reservations_changed then
    foreach v_space_id in array p_space_ids loop
      insert into public.space_reservations(location_id, space_id, booking_id, reservation_kind, during, active)
      values(v_booking.location_id, v_space_id, p_booking_id, 'booking', tstzrange(p_start_at, p_end_at, '[)'), v_active);
    end loop;
  end if;
  perform private.append_activity((select organization_id from public.locations where id=v_booking.location_id),v_booking.location_id,'booking',p_booking_id,'BOOKING_UPDATED','Updated booking details');
end;
$$;

