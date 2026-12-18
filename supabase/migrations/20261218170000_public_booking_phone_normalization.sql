-- Round 6 of the matrix test plan (run on the live test database).
--
-- The web booking form allows at most a few bookings waiting for confirmation per
-- phone number. The check compared the bare digits, so one number written as
-- "0900 000 021" and as "+84 900 000 021" counted as two numbers, and a guest could
-- pass the limit by changing how they wrote it. Both forms now count as one number:
-- a leading 00 is dropped, and a Vietnamese number written with the country code 84
-- is read as the same number starting with 0.

create or replace function private.normalize_phone_digits(p_phone text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when d ~ '^84[1-9][0-9]{8}$' then '0' || substr(d, 3)
    else d
  end
  from (
    select regexp_replace(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), '^00', '') as d
  ) s
$$;

revoke all on function private.normalize_phone_digits(text) from public, anon, authenticated;

create or replace function private.public_create_booking(
  p_idempotency_key text,
  p_request_hash text,
  p_location_id uuid,
  p_space_ids uuid[],
  p_check_in date,
  p_check_out date,
  p_guest_count integer,
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text default null,
  p_special_requests text default null,
  p_voucher_code text default null,
  p_max_pending_per_phone integer default 3
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_idem_key text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_customer_name text := nullif(trim(coalesce(p_customer_name, '')), '');
  v_customer_phone text := nullif(trim(coalesce(p_customer_phone, '')), '');
  v_customer_email text := nullif(lower(trim(coalesce(p_customer_email, ''))), '');
  v_special_requests text := nullif(trim(coalesce(p_special_requests, '')), '');
  v_phone_digits text;
  v_existing_idem private.public_booking_idempotency%rowtype;
  v_location public.locations%rowtype;
  v_today date;
  v_nights integer;
  v_space_ids uuid[];
  v_space_id uuid;
  v_pending_count integer;
  v_voucher_code_clean text := nullif(upper(trim(coalesce(p_voucher_code, ''))), '');
  v_quote jsonb;
  v_start_at timestamptz;
  v_end_at timestamptz;
  v_booking_id uuid;
  v_booking_code text;
  v_voucher_id uuid;
  v_notes text;
  v_payload jsonb;
begin
  if v_idem_key is null or length(v_idem_key) < 8 or length(v_idem_key) > 128 then
    raise exception 'invalid_idempotency_key';
  end if;
  if v_customer_name is null or length(v_customer_name) > 200 then
    raise exception 'invalid_customer_name';
  end if;
  if v_customer_phone is null then
    raise exception 'invalid_customer_phone';
  end if;
  v_phone_digits := private.normalize_phone_digits(v_customer_phone);
  if length(v_phone_digits) < 8 or length(v_phone_digits) > 15 then
    raise exception 'invalid_customer_phone';
  end if;
  if p_check_in is null or p_check_out is null or p_check_in >= p_check_out then
    raise exception 'invalid booking interval';
  end if;
  v_nights := p_check_out - p_check_in;
  if v_nights > 30 then
    raise exception 'stay_too_long';
  end if;
  if p_guest_count is null or p_guest_count < 1 then
    raise exception 'invalid_guest_count';
  end if;
  if p_space_ids is null or array_position(p_space_ids, null) is not null then
    raise exception 'booking requires at least one space';
  end if;

  select coalesce(array_agg(distinct s order by s), '{}'::uuid[])
    into v_space_ids
  from unnest(p_space_ids) as s;

  if coalesce(cardinality(v_space_ids), 0) = 0 then
    raise exception 'booking requires at least one space';
  end if;

  perform pg_advisory_xact_lock(hashtext('public_booking_idem:' || v_idem_key));

  select * into v_existing_idem
  from private.public_booking_idempotency
  where idempotency_key = v_idem_key;

  if found then
    if v_existing_idem.request_hash <> coalesce(p_request_hash, '') then
      raise exception 'idempotency_conflict';
    end if;
    return v_existing_idem.response_payload;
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
  if p_check_in < v_today then
    raise exception 'check_in_in_past';
  end if;
  if (p_check_in - v_today) > 180 then
    raise exception 'booking_too_far_ahead';
  end if;

  if exists (
    select 1
    from unnest(v_space_ids) req(id)
    left join public.spaces sp on sp.id = req.id and sp.location_id = p_location_id
    where sp.id is null
  ) then
    raise exception 'space does not belong to location';
  end if;

  -- Deterministic lock order: spaces -> per-phone advisory lock -> voucher.
  perform 1
  from public.spaces sp
  where sp.id = any(v_space_ids)
  order by sp.id
  for update;

  perform pg_advisory_xact_lock(hashtext('public_booking_phone:' || p_location_id::text || ':' || v_phone_digits));

  select count(*)::integer into v_pending_count
  from public.bookings b
  where b.location_id = p_location_id
    and b.booking_status = 'pending'
    and private.normalize_phone_digits(b.customer_phone) = v_phone_digits;

  if v_pending_count >= greatest(1, coalesce(p_max_pending_per_phone, 3)) then
    raise exception 'phone_pending_limit_reached';
  end if;

  if v_voucher_code_clean is not null then
    perform 1
    from public.booking_vouchers v
    where v.location_id = p_location_id
      and upper(trim(v.code)) = v_voucher_code_clean
      and v.active = true
    for update;
  end if;

  v_quote := private.calculate_booking_quote(
    p_location_id,
    v_space_ids,
    p_check_in,
    p_check_out,
    p_guest_count,
    v_voucher_code_clean,
    true,
    v_today
  );

  v_start_at := (v_quote->>'startAt')::timestamptz;
  v_end_at := (v_quote->>'endAt')::timestamptz;

  if exists (
    select 1
    from public.space_reservations sr
    where sr.space_id = any(v_space_ids)
      and sr.active = true
      and sr.during && tstzrange(v_start_at, v_end_at, '[)')
  ) then
    raise exception 'space_not_available';
  end if;

  v_voucher_id := nullif(v_quote->>'voucherId', '')::uuid;
  v_notes := nullif(concat_ws(' | ',
    case when (v_quote->>'extraGuests')::integer > 0
      then 'Phụ thu thêm ' || (v_quote->>'extraGuests') || ' khách'
      else null end,
    case when (v_quote->>'voucherCode') is not null
      then 'Voucher: ' || (v_quote->>'voucherCode')
      else null end
  ), '');

  insert into public.bookings(
    location_id,
    customer_name,
    customer_email,
    customer_phone,
    guest_count,
    start_at,
    end_at,
    type,
    source,
    booking_status,
    payment_status,
    base_amount,
    cleaning_fee,
    tax_amount,
    discount_amount,
    total_amount,
    currency,
    deposit_amount,
    extra_guest_fee_total,
    voucher_id,
    voucher_code,
    notes,
    special_requests,
    created_by_person_id
  ) values (
    p_location_id,
    v_customer_name,
    v_customer_email,
    v_customer_phone,
    p_guest_count,
    v_start_at,
    v_end_at,
    'overnight',
    'website',
    'pending',
    'unpaid',
    (v_quote->>'baseAmount')::numeric,
    (v_quote->>'cleaningFee')::numeric,
    0,
    (v_quote->>'discountAmount')::numeric,
    (v_quote->>'totalAmount')::numeric,
    (v_quote->>'currency')::char(3),
    0,
    (v_quote->>'extraGuestFeeTotal')::numeric,
    v_voucher_id,
    nullif(v_quote->>'voucherCode', ''),
    v_notes,
    v_special_requests,
    null
  ) returning id into v_booking_id;

  foreach v_space_id in array v_space_ids loop
    insert into public.space_reservations(
      location_id, space_id, booking_id, reservation_kind, during, active
    ) values (
      p_location_id, v_space_id, v_booking_id, 'booking', tstzrange(v_start_at, v_end_at, '[)'), true
    );
  end loop;

  if v_voucher_id is not null then
    update public.booking_vouchers
    set used_count = used_count + 1,
        updated_at = now()
    where id = v_voucher_id;
  end if;

  insert into public.activity_logs(
    organization_id,
    location_id,
    actor_user_id,
    actor_person_id,
    actor_name,
    entity_type,
    entity_id,
    action,
    description,
    previous_data,
    new_data
  ) values (
    v_location.organization_id,
    p_location_id,
    null,
    null,
    'Đặt phòng trực tuyến',
    'booking',
    v_booking_id,
    'BOOKING_CREATED',
    'Public booking created (pending reception confirmation)',
    null,
    jsonb_build_object(
      'source', 'website',
      'booking_status', 'pending',
      'payment_status', 'unpaid',
      'space_ids', v_space_ids,
      'start_at', v_start_at,
      'end_at', v_end_at,
      'base_amount', (v_quote->>'baseAmount')::numeric,
      'cleaning_fee', (v_quote->>'cleaningFee')::numeric,
      'extra_guest_fee_total', (v_quote->>'extraGuestFeeTotal')::numeric,
      'discount_amount', (v_quote->>'discountAmount')::numeric,
      'total_amount', (v_quote->>'totalAmount')::numeric,
      'currency', v_quote->>'currency',
      'voucher_code', v_quote->>'voucherCode'
    )
  );

  v_booking_code := upper(right(replace(v_booking_id::text, '-', ''), 6));

  v_payload := jsonb_build_object(
    'bookingId', v_booking_id,
    'bookingCode', v_booking_code,
    'bookingStatus', 'pending',
    'paymentStatus', 'unpaid',
    'locationId', p_location_id,
    'locationName', v_location.name,
    'spaceIds', to_jsonb(v_space_ids),
    'checkIn', p_check_in,
    'checkOut', p_check_out,
    'startAt', v_start_at,
    'endAt', v_end_at,
    'guestCount', p_guest_count,
    'pricing', jsonb_build_object(
      'roomSubtotal', (v_quote->>'roomSubtotal')::numeric,
      'extraGuestFeeTotal', (v_quote->>'extraGuestFeeTotal')::numeric,
      'baseAmount', (v_quote->>'baseAmount')::numeric,
      'cleaningFee', (v_quote->>'cleaningFee')::numeric,
      'promotionDiscount', (v_quote->>'promotionDiscount')::numeric,
      'voucherDiscount', (v_quote->>'voucherDiscount')::numeric,
      'discountAmount', (v_quote->>'discountAmount')::numeric,
      'totalAmount', (v_quote->>'totalAmount')::numeric,
      'currency', v_quote->>'currency'
    ),
    'voucherCode', v_quote->>'voucherCode',
    'appliedRules', v_quote->'appliedRules'
  );

  insert into private.public_booking_idempotency(
    idempotency_key, location_id, request_hash, booking_id, response_payload
  ) values (
    v_idem_key, p_location_id, coalesce(p_request_hash, ''), v_booking_id, v_payload
  );

  return v_payload;
end;
$$;

revoke all on function private.public_create_booking(text, text, uuid, uuid[], date, date, integer, text, text, text, text, text, integer) from public, anon, authenticated;
