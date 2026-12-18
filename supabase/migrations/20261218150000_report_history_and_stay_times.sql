-- Round 4 of the matrix test plan.
--
-- 1. Payments follow the booking window. The app used to read only the newest 500
--    payments, so the "All" report, older periods and the balance owed on older
--    bookings were short by whatever fell outside those 500, without any warning.
--    This read returns every payment received in the window plus every payment of a
--    booking the window shows (the same bookings read_bookings_window_for_app returns),
--    so a deposit taken before the window still counts toward its booking.
--
-- 2. Stock movements can be read back to a date. The inventory reconciliation in the
--    finance screen only saw the newest 200 movements, so a busy month lost its older
--    adjustments, damage and losses. This read returns the newest p_limit movements
--    plus every movement on or after p_since.
--
-- 3. A Location's default check-out time may not be later than its check-in time.
--    Web bookings use these times, so a reversed pair made back-to-back stays overlap:
--    the second guest was refused although the nights do not overlap. NOT VALID keeps
--    existing rows readable; every new or changed row is checked.

create or replace function public.read_booking_payments_window_for_app(
  p_organization_id uuid,
  p_from timestamptz,
  p_to timestamptz
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_roles text[];
  v_location_ids uuid[];
  v_is_admin boolean;
  v_from timestamptz := coalesce(p_from, '-infinity'::timestamptz);
  v_to timestamptz := coalesce(p_to, 'infinity'::timestamptz);
begin
  if private.must_change_password() then return '[]'::jsonb; end if;

  select m.roles,
         coalesce(array(
           select ml.location_id
           from public.membership_locations ml
           where ml.membership_id = m.id
           order by ml.location_id
         ), '{}'::uuid[])
    into v_roles, v_location_ids
  from public.organization_memberships m
  where m.organization_id = p_organization_id
    and m.user_id = (select auth.uid())
    and m.status = 'active'
  limit 1;

  if v_roles is null then return '[]'::jsonb; end if;
  if not (v_roles && array['owner','admin','location_manager','reception','accountant']::text[]) then
    return '[]'::jsonb;
  end if;
  v_is_admin := v_roles && array['owner','admin']::text[];

  return coalesce((
    select jsonb_agg(to_jsonb(bp) order by bp.received_at desc, bp.created_at desc, bp.id)
    from public.booking_payments bp
    join public.bookings b on b.id = bp.booking_id
    where bp.organization_id = p_organization_id
      and (v_is_admin or bp.location_id = any(v_location_ids))
      and (
        (bp.received_at >= v_from and bp.received_at <= v_to)
        or (b.end_at >= v_from and b.start_at <= v_to)
        or b.booking_status = 'checked_in'
        or exists (
          select 1
          from public.tasks t
          where t.booking_id = b.id
            and t.status in ('todo', 'in_progress', 'blocked')
            and (v_is_admin or t.location_id = any(v_location_ids))
        )
      )
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.read_booking_payments_window_for_app(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.read_booking_payments_window_for_app(uuid, timestamptz, timestamptz) to authenticated;

create or replace function public.read_stock_movements_since_for_app(
  p_organization_id uuid,
  p_limit integer,
  p_since timestamptz
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_roles text[];
  v_location_ids uuid[];
  v_is_admin boolean;
  v_full boolean;
  v_limit integer := least(greatest(coalesce(p_limit, 200), 1), 100000);
begin
  if private.must_change_password() then return '[]'::jsonb; end if;

  select m.roles,
         coalesce(array(
           select ml.location_id
           from public.membership_locations ml
           where ml.membership_id = m.id
           order by ml.location_id
         ), '{}'::uuid[])
    into v_roles, v_location_ids
  from public.organization_memberships m
  where m.organization_id = p_organization_id
    and m.user_id = (select auth.uid())
    and m.status = 'active'
  limit 1;

  if v_roles is null or coalesce(cardinality(v_roles), 0) = 0 then return '[]'::jsonb; end if;
  v_is_admin := v_roles && array['owner','admin']::text[];
  v_full := v_roles && array['owner','admin','location_manager','accountant']::text[];

  return coalesce((
    select jsonb_agg(picked.payload order by picked.created_at desc, picked.id)
    from (
      select
        sm.created_at,
        sm.id,
        (case when v_full then to_jsonb(sm)
         else to_jsonb(sm) || jsonb_build_object(
           'note', null,
           'booking_id', null,
           'task_id', null,
           'space_id', null,
           'maintenance_issue_id', null,
           'performed_by_person_id', null
         ) end)
        || jsonb_build_object(
          'organization_id', l.organization_id,
          'performed_by_person', case
            when performer.id is null then null
            else jsonb_build_object('name', performer.name)
          end,
          'performed_by_label', coalesce(performer.name, sm.performed_by_label),
          'read_scope', case when v_full then 'full' else 'operational' end
        ) as payload
      from public.stock_movements sm
      join public.locations l on l.id = sm.location_id
      left join public.people performer on performer.id = sm.performed_by_person_id
      where l.organization_id = p_organization_id
        and (v_is_admin or sm.location_id = any(v_location_ids))
        and (
          (p_since is not null and sm.created_at >= p_since)
          or sm.id in (
            select newest.id
            from public.stock_movements newest
            join public.locations nl on nl.id = newest.location_id
            where nl.organization_id = p_organization_id
              and (v_is_admin or newest.location_id = any(v_location_ids))
            order by newest.created_at desc, newest.id
            limit v_limit
          )
        )
    ) as picked
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.read_stock_movements_since_for_app(uuid, integer, timestamptz) from public, anon;
grant execute on function public.read_stock_movements_since_for_app(uuid, integer, timestamptz) to authenticated;

alter table public.locations
  add constraint locations_check_out_not_after_check_in
  check (coalesce(default_check_out_time, time '12:00') <= coalesce(default_check_in_time, time '14:00'))
  not valid;
