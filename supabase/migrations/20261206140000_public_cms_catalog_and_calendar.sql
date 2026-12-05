-- Wave A: Public CMS Catalog & Space Availability Calendar Entrypoints
-- Enables external CMS/website to auto-sync authoritative locations, spaces, pricing, and non-PII occupancy dates
-- strictly from LOM (client/CMS cannot invent rooms).

create or replace function private.public_get_catalog(
  p_location_code text default null,
  p_location_id uuid default null,
  p_space_id uuid default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_code text;
  v_locations jsonb;
begin
  v_code := nullif(upper(trim(coalesce(p_location_code, ''))), '');
  if p_location_code is not null and v_code is null then
    raise exception 'invalid_location_code';
  end if;

  if p_location_id is not null or v_code is not null then
    if not exists (
      select 1
      from public.locations l
      where l.status = 'active'
        and l.public_bookable = true
        and (p_location_id is null or l.id = p_location_id)
        and (v_code is null or upper(trim(l.code)) = v_code)
    ) then
      raise exception 'location_not_available';
    end if;
  end if;

  if p_space_id is not null then
    if not exists (
      select 1
      from public.spaces sp
      join public.locations l on l.id = sp.location_id
      where sp.id = p_space_id
        and sp.operational_status = 'active'
        and sp.public_bookable = true
        and sp.nightly_rate is not null
        and l.status = 'active'
        and l.public_bookable = true
        and (p_location_id is null or l.id = p_location_id)
        and (v_code is null or upper(trim(l.code)) = v_code)
    ) then
      raise exception 'space_not_bookable';
    end if;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', l.id,
        'code', l.code,
        'name', l.name,
        'type', l.type,
        'description', l.description,
        'address', l.address,
        'contactPhone', l.contact_phone,
        'coverImageUrl', l.cover_image_url,
        'timezone', l.timezone,
        'defaultCheckInTime', coalesce(to_char(l.default_check_in_time, 'HH24:MI'), '14:00'),
        'defaultCheckOutTime', coalesce(to_char(l.default_check_out_time, 'HH24:MI'), '12:00'),
        'weekendDays', to_jsonb(l.weekend_days),
        'updatedAt', l.updated_at,
        'spaces', coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'id', sp.id,
              'locationId', sp.location_id,
              'code', sp.code,
              'name', sp.name,
              'type', sp.type,
              'description', sp.description,
              'capacity', sp.capacity,
              'includedGuests', coalesce(sp.included_guests, sp.capacity),
              'extraGuestFee', sp.extra_guest_fee,
              'floorZone', sp.floor_zone,
              'images', to_jsonb(sp.images),
              'amenities', to_jsonb(sp.amenities),
              'nightlyRate', sp.nightly_rate,
              'weekendRate', coalesce(sp.weekend_rate, sp.nightly_rate),
              'cleaningFee', sp.cleaning_fee,
              'currency', trim(sp.currency),
              'updatedAt', sp.updated_at
            )
            order by sp.nightly_rate asc, sp.capacity asc, sp.code asc, sp.id asc
          )
          from public.spaces sp
          where sp.location_id = l.id
            and sp.operational_status = 'active'
            and sp.public_bookable = true
            and sp.nightly_rate is not null
            and (p_space_id is null or sp.id = p_space_id)
        ), '[]'::jsonb),
        'activeRateRules', coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'id', r.id,
              'locationId', r.location_id,
              'spaceId', r.space_id,
              'name', r.name,
              'ruleType', r.rule_type,
              'startDate', to_char(r.start_date, 'YYYY-MM-DD'),
              'endDate', to_char(r.end_date, 'YYYY-MM-DD'),
              'daysOfWeek', to_jsonb(r.days_of_week),
              'adjustmentType', r.adjustment_type,
              'adjustmentValue', r.adjustment_value,
              'minNights', r.min_nights,
              'allowPromotion', r.allow_promotion,
              'priority', r.priority
            )
            order by r.start_date asc, r.priority desc, r.id asc
          )
          from public.space_rate_rules r
          where r.location_id = l.id
            and r.active = true
            and r.end_date >= (now() at time zone l.timezone)::date
            and (
              r.space_id is null
              or (
                (p_space_id is null or r.space_id = p_space_id)
                and exists (
                  select 1
                  from public.spaces sp2
                  where sp2.id = r.space_id
                    and sp2.location_id = l.id
                    and sp2.operational_status = 'active'
                    and sp2.public_bookable = true
                    and sp2.nightly_rate is not null
                )
              )
            )
        ), '[]'::jsonb)
      )
      order by l.name asc, l.id asc
    ),
    '[]'::jsonb
  )
  into v_locations
  from public.locations l
  where l.status = 'active'
    and l.public_bookable = true
    and (p_location_id is null or l.id = p_location_id)
    and (v_code is null or upper(trim(l.code)) = v_code)
    and (
      p_space_id is null
      or exists (
        select 1
        from public.spaces sp_match
        where sp_match.id = p_space_id
          and sp_match.location_id = l.id
          and sp_match.operational_status = 'active'
          and sp_match.public_bookable = true
          and sp_match.nightly_rate is not null
      )
    );

  return jsonb_build_object(
    'generatedAt', now(),
    'catalogVersion', md5(v_locations::text),
    'locations', v_locations
  );
end;
$$;

create or replace function private.public_space_calendar(
  p_location_id uuid,
  p_space_id uuid,
  p_from_date date,
  p_to_date date
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_location public.locations%rowtype;
  v_today date;
  v_check_in_time time;
  v_check_out_time time;
  v_unavailable_dates jsonb;
begin
  if p_location_id is null then
    raise exception 'location_not_available';
  end if;
  if p_space_id is null then
    raise exception 'space_not_bookable';
  end if;
  if p_from_date is null or p_to_date is null or p_from_date >= p_to_date then
    raise exception 'invalid booking interval';
  end if;
  if (p_to_date - p_from_date) > 90 then
    raise exception 'calendar_range_too_long';
  end if;

  select * into v_location
  from public.locations
  where id = p_location_id
    and status = 'active'
    and public_bookable = true;

  if not found then
    raise exception 'location_not_available';
  end if;

  v_today := (now() at time zone v_location.timezone)::date;
  if p_from_date < v_today then
    raise exception 'check_in_in_past';
  end if;
  if (p_to_date - v_today) > 210 then
    raise exception 'booking_too_far_ahead';
  end if;

  if not exists (
    select 1
    from public.spaces sp
    where sp.id = p_space_id
      and sp.location_id = p_location_id
      and sp.operational_status = 'active'
      and sp.public_bookable = true
      and sp.nightly_rate is not null
  ) then
    raise exception 'space_not_bookable';
  end if;

  v_check_in_time := coalesce(v_location.default_check_in_time, time '14:00');
  v_check_out_time := coalesce(v_location.default_check_out_time, time '12:00');

  select coalesce(
    jsonb_agg(to_char(d.night_date, 'YYYY-MM-DD') order by d.night_date asc),
    '[]'::jsonb
  )
  into v_unavailable_dates
  from (
    select (p_from_date + gs.day_offset) as night_date
    from generate_series(0, (p_to_date - p_from_date) - 1) as gs(day_offset)
  ) d
  where exists (
    select 1
    from public.space_reservations sr
    where sr.space_id = p_space_id
      and sr.active = true
      and sr.during && tstzrange(
        (d.night_date::timestamp + v_check_in_time) at time zone v_location.timezone,
        ((d.night_date + 1)::timestamp + v_check_out_time) at time zone v_location.timezone,
        '[)'
      )
  );

  return jsonb_build_object(
    'locationId', p_location_id,
    'spaceId', p_space_id,
    'timezone', v_location.timezone,
    'from', to_char(p_from_date, 'YYYY-MM-DD'),
    'to', to_char(p_to_date, 'YYYY-MM-DD'),
    'unavailableDates', v_unavailable_dates
  );
end;
$$;

revoke all on function private.public_get_catalog(text, uuid, uuid) from public, anon, authenticated;
revoke all on function private.public_space_calendar(uuid, uuid, date, date) from public, anon, authenticated;
