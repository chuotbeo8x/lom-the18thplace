-- Tasks are readable by local operational staff, including roles without Booking identity access.
-- Keep generated labels free of guest identity; space context remains in the description.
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

  select (array_agg(r.space_id order by s.name, r.space_id))[1],
         string_agg(s.name, ', ' order by s.name)
    into v_space_id, v_space_names
  from public.space_reservations r
  join public.spaces s on s.id = r.space_id
  where r.booking_id = p_booking_id and r.reservation_kind = 'booking';

  insert into public.tasks(location_id, space_id, booking_id, title, description, type, priority, due_at, status, system_key)
  values(
    v_booking.location_id,
    v_space_id,
    p_booking_id,
    'Pre-arrival inspection & turnover',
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
    'Post-checkout housekeeping & space reset',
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

-- Remove already-copied identity from historical tasks as well as open work.
-- Preserve task IDs, linkage, assignments, checklist and lifecycle/completion state.
update public.tasks
set title = case system_key
  when 'booking_pre_arrival' then 'Pre-arrival inspection & turnover'
  when 'booking_post_checkout' then 'Post-checkout housekeeping & space reset'
end
where booking_id is not null
  and system_key in ('booking_pre_arrival', 'booking_post_checkout');
