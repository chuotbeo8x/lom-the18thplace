-- Wave 1: Public Booking Gateway, Multi-Tier Space Pricing, Rate Rules (Holiday/Promotion) & Vouchers

-- ---------------------------------------------------------------------------
-- 1. Schema extensions for Locations, Spaces, and Bookings
-- ---------------------------------------------------------------------------

alter table public.locations
  add column if not exists public_bookable boolean not null default false,
  add column if not exists weekend_days smallint[] not null default array[5,6]::smallint[];

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'locations_weekend_days_check'
  ) then
    alter table public.locations
      add constraint locations_weekend_days_check
      check (
        weekend_days is not null
        and array_position(weekend_days, null) is null
        and weekend_days <@ array[1,2,3,4,5,6,7]::smallint[]
      );
  end if;
end;
$$;

alter table public.spaces
  add column if not exists public_bookable boolean not null default false,
  add column if not exists nightly_rate numeric(16,2),
  add column if not exists weekend_rate numeric(16,2),
  add column if not exists cleaning_fee numeric(16,2) not null default 0,
  add column if not exists included_guests integer,
  add column if not exists extra_guest_fee numeric(16,2) not null default 0,
  add column if not exists currency char(3) not null default 'VND';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'spaces_nightly_rate_check') then
    alter table public.spaces
      add constraint spaces_nightly_rate_check
      check (nightly_rate is null or (nightly_rate >= 0 and nightly_rate < 'Infinity'::numeric));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'spaces_weekend_rate_check') then
    alter table public.spaces
      add constraint spaces_weekend_rate_check
      check (weekend_rate is null or (weekend_rate >= 0 and weekend_rate < 'Infinity'::numeric));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'spaces_cleaning_fee_check') then
    alter table public.spaces
      add constraint spaces_cleaning_fee_check
      check (cleaning_fee >= 0 and cleaning_fee < 'Infinity'::numeric);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'spaces_included_guests_check') then
    alter table public.spaces
      add constraint spaces_included_guests_check
      check (included_guests is null or included_guests >= 1);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'spaces_extra_guest_fee_check') then
    alter table public.spaces
      add constraint spaces_extra_guest_fee_check
      check (extra_guest_fee >= 0 and extra_guest_fee < 'Infinity'::numeric);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'spaces_currency_check') then
    alter table public.spaces
      add constraint spaces_currency_check
      check (trim(currency) in ('VND','USD','EUR','GBP','JPY','THB','SGD','AUD'));
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Rate Rules (Holiday / Promotion / Custom date overrides)
-- ---------------------------------------------------------------------------

create table if not exists public.space_rate_rules (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations(id) on delete cascade,
  space_id uuid references public.spaces(id) on delete cascade,
  name text not null check (nullif(trim(name), '') is not null),
  rule_type text not null check (rule_type in ('holiday','promotion','custom')),
  start_date date not null,
  end_date date not null check (start_date <= end_date),
  days_of_week smallint[] check (
    days_of_week is null
    or (array_position(days_of_week, null) is null and days_of_week <@ array[1,2,3,4,5,6,7]::smallint[])
  ),
  adjustment_type text not null check (adjustment_type in ('fixed_price','percent','fixed_delta')),
  adjustment_value numeric(16,2) not null check (
    adjustment_value > '-Infinity'::numeric and adjustment_value < 'Infinity'::numeric
  ),
  min_nights integer not null default 1 check (min_nights >= 1),
  allow_promotion boolean not null default false,
  priority integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint space_rate_rules_fixed_price_nonneg_check
    check (adjustment_type <> 'fixed_price' or adjustment_value >= 0),
  constraint space_rate_rules_percent_range_check
    check (adjustment_type <> 'percent' or (adjustment_value >= -100 and adjustment_value <= 500)),
  constraint space_rate_rules_promotion_discount_check
    check (rule_type <> 'promotion' or adjustment_type = 'fixed_price' or adjustment_value <= 0)
);

create index if not exists space_rate_rules_location_idx
  on public.space_rate_rules(location_id, active, start_date, end_date);
create index if not exists space_rate_rules_space_idx
  on public.space_rate_rules(space_id) where space_id is not null;

alter table public.space_rate_rules enable row level security;
revoke all on table public.space_rate_rules from public, anon, authenticated;
grant select on table public.space_rate_rules to authenticated;

drop policy if exists space_rate_rules_select on public.space_rate_rules;
create policy space_rate_rules_select on public.space_rate_rules
for select to authenticated
using ((select private.has_location_role(
  location_id,
  array['owner','admin','location_manager','reception','accountant']::text[]
)));

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'space_rate_rules'
  ) then
    alter publication supabase_realtime add table public.space_rate_rules;
  end if;
exception
  when others then null;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Vouchers & Booking extensions
-- ---------------------------------------------------------------------------

create table if not exists public.booking_vouchers (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations(id) on delete cascade,
  space_id uuid references public.spaces(id) on delete cascade,
  code text not null check (nullif(trim(code), '') is not null),
  name text not null check (nullif(trim(name), '') is not null),
  discount_type text not null check (discount_type in ('percent','fixed_amount')),
  discount_value numeric(16,2) not null check (discount_value > 0 and discount_value < 'Infinity'::numeric),
  max_discount_amount numeric(16,2) check (
    max_discount_amount is null or (max_discount_amount >= 0 and max_discount_amount < 'Infinity'::numeric)
  ),
  min_subtotal numeric(16,2) not null default 0 check (min_subtotal >= 0 and min_subtotal < 'Infinity'::numeric),
  min_nights integer not null default 1 check (min_nights >= 1),
  valid_from date,
  valid_to date,
  max_uses integer check (max_uses is null or max_uses >= 1),
  used_count integer not null default 0 check (used_count >= 0),
  allow_on_holiday boolean not null default false,
  stackable_with_promotion boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint booking_vouchers_dates_check
    check (valid_from is null or valid_to is null or valid_from <= valid_to),
  constraint booking_vouchers_percent_check
    check (discount_type <> 'percent' or discount_value <= 100)
);

create unique index if not exists booking_vouchers_location_upper_code_uidx
  on public.booking_vouchers(location_id, upper(trim(code)));

create index if not exists booking_vouchers_space_idx
  on public.booking_vouchers(space_id) where space_id is not null;

alter table public.booking_vouchers enable row level security;
revoke all on table public.booking_vouchers from public, anon, authenticated;
grant select on table public.booking_vouchers to authenticated;

drop policy if exists booking_vouchers_select on public.booking_vouchers;
create policy booking_vouchers_select on public.booking_vouchers
for select to authenticated
using ((select private.has_location_role(
  location_id,
  array['owner','admin','location_manager','reception','accountant']::text[]
)));

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'booking_vouchers'
  ) then
    alter publication supabase_realtime add table public.booking_vouchers;
  end if;
exception
  when others then null;
end;
$$;

alter table public.bookings
  add column if not exists extra_guest_fee_total numeric(16,2) not null default 0,
  add column if not exists voucher_id uuid references public.booking_vouchers(id) on delete set null,
  add column if not exists voucher_code text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'bookings_extra_guest_fee_total_check') then
    alter table public.bookings
      add constraint bookings_extra_guest_fee_total_check
      check (extra_guest_fee_total >= 0 and extra_guest_fee_total < 'Infinity'::numeric);
  end if;
end;
$$;

create index if not exists bookings_voucher_idx
  on public.bookings(voucher_id) where voucher_id is not null;

-- ---------------------------------------------------------------------------
-- 4. Private rate limits & idempotency state for public gateway
-- ---------------------------------------------------------------------------

create table if not exists private.public_rate_limits (
  rate_key text not null,
  bucket text not null,
  window_start timestamptz not null,
  request_count integer not null,
  primary key (rate_key, bucket)
);

alter table private.public_rate_limits enable row level security;
revoke all on table private.public_rate_limits from public, anon, authenticated;

create or replace function private.consume_public_rate_limit(
  p_key text,
  p_bucket text,
  p_limit integer,
  p_window_seconds integer
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_window interval := make_interval(secs => greatest(coalesce(p_window_seconds, 60), 1));
  v_start timestamptz;
  v_count integer;
begin
  if nullif(trim(p_key), '') is null or nullif(trim(p_bucket), '') is null or p_limit is null or p_limit < 1 then
    return false;
  end if;

  insert into private.public_rate_limits(rate_key, bucket, window_start, request_count)
  values (p_key, p_bucket, v_now, 0)
  on conflict (rate_key, bucket) do nothing;

  select window_start, request_count into v_start, v_count
  from private.public_rate_limits
  where rate_key = p_key and bucket = p_bucket
  for update;

  if v_start + v_window <= v_now then
    update private.public_rate_limits
    set window_start = v_now, request_count = 1
    where rate_key = p_key and bucket = p_bucket;
    return true;
  end if;

  if v_count >= p_limit then
    return false;
  end if;

  update private.public_rate_limits
  set request_count = request_count + 1
  where rate_key = p_key and bucket = p_bucket;
  return true;
end;
$$;

create table if not exists private.public_booking_idempotency (
  idempotency_key text primary key,
  location_id uuid not null references public.locations(id) on delete cascade,
  request_hash text not null,
  booking_id uuid not null references public.bookings(id) on delete cascade,
  response_payload jsonb not null,
  created_at timestamptz not null default now()
);

alter table private.public_booking_idempotency enable row level security;
revoke all on table private.public_booking_idempotency from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Authoritative Pricing Engine
-- ---------------------------------------------------------------------------

create or replace function private.calculate_booking_quote(
  p_location_id uuid,
  p_space_ids uuid[],
  p_check_in date,
  p_check_out date,
  p_guest_count integer default 1,
  p_voucher_code text default null,
  p_require_public_bookable boolean default true,
  p_booking_date date default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_location public.locations%rowtype;
  v_space_ids uuid[];
  v_nights integer;
  v_start_at timestamptz;
  v_end_at timestamptz;
  v_currency text;
  v_scale integer;
  v_total_capacity integer := 0;
  v_included_total integer := 0;
  v_extra_guests integer := 0;
  v_remaining_extra integer := 0;
  v_extra_guest_nightly numeric := 0;
  v_extra_guest_fee_total numeric := 0;
  v_cleaning_fee_total numeric := 0;
  v_room_subtotal numeric := 0;
  v_promo_discount_total numeric := 0;
  v_voucher_discount numeric := 0;
  v_base_amount numeric := 0;
  v_subtotal numeric := 0;
  v_discount_amount numeric := 0;
  v_total_amount numeric := 0;
  v_has_holiday boolean := false;
  v_today date;
  v_day date;
  v_dow smallint;
  v_base_kind text;
  v_base_rate numeric;
  v_after_override numeric;
  v_night_final numeric;
  v_promo_disc numeric;
  v_allow_promo boolean;
  v_space_rec record;
  v_override_rule public.space_rate_rules%rowtype;
  v_has_override boolean;
  v_promo_rule public.space_rate_rules%rowtype;
  v_has_promo boolean;
  v_voucher public.booking_vouchers%rowtype;
  v_voucher_id uuid := null;
  v_voucher_code_applied text := null;
  v_voucher_code_clean text := nullif(upper(trim(coalesce(p_voucher_code, ''))), '');
  v_eligible_for_voucher numeric := 0;
  v_applied_rule_ids uuid[] := '{}'::uuid[];
  v_applied_rules jsonb := '[]'::jsonb;
  v_nightly_breakdown jsonb := '[]'::jsonb;
  v_space_currencies text[];
  v_slot_cap integer;
  v_take integer;
begin
  if p_location_id is null then
    raise exception 'location_not_available';
  end if;
  if p_check_in is null or p_check_out is null or p_check_in >= p_check_out then
    raise exception 'invalid booking interval';
  end if;
  v_nights := p_check_out - p_check_in;
  if v_nights < 1 or v_nights > 60 then
    raise exception 'invalid_stay_nights';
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

  select * into v_location
  from public.locations
  where id = p_location_id;

  if not found then
    raise exception 'location_not_available';
  end if;
  if p_require_public_bookable and (v_location.status <> 'active' or not v_location.public_bookable) then
    raise exception 'location_not_available';
  end if;

  v_start_at := (p_check_in::timestamp + coalesce(v_location.default_check_in_time, time '14:00')) at time zone v_location.timezone;
  v_end_at := (p_check_out::timestamp + coalesce(v_location.default_check_out_time, time '12:00')) at time zone v_location.timezone;
  if v_start_at >= v_end_at then
    raise exception 'invalid booking interval';
  end if;

  if exists (
    select 1
    from unnest(v_space_ids) req(id)
    left join public.spaces sp on sp.id = req.id and sp.location_id = p_location_id
    where sp.id is null
  ) then
    raise exception 'space does not belong to location';
  end if;

  if exists (
    select 1
    from public.spaces sp
    where sp.id = any(v_space_ids)
      and (
        sp.operational_status <> 'active'
        or (p_require_public_bookable and (not sp.public_bookable or sp.nightly_rate is null))
      )
  ) then
    raise exception 'space_not_bookable';
  end if;

  select coalesce(array_agg(distinct upper(trim(sp.currency))), '{}'::text[])
    into v_space_currencies
  from public.spaces sp
  where sp.id = any(v_space_ids);

  if coalesce(cardinality(v_space_currencies), 0) <> 1 then
    raise exception 'mixed_currency_spaces';
  end if;
  v_currency := v_space_currencies[1];
  v_scale := case when v_currency in ('VND', 'JPY') then 0 else 2 end;

  select
    coalesce(sum(sp.capacity), 0),
    coalesce(sum(least(coalesce(sp.included_guests, sp.capacity), sp.capacity)), 0),
    coalesce(sum(sp.cleaning_fee), 0)
    into v_total_capacity, v_included_total, v_cleaning_fee_total
  from public.spaces sp
  where sp.id = any(v_space_ids);

  if p_guest_count > v_total_capacity then
    raise exception 'guest_count_exceeds_capacity';
  end if;

  v_extra_guests := greatest(0, p_guest_count - v_included_total);
  v_remaining_extra := v_extra_guests;

  if v_remaining_extra > 0 then
    for v_space_rec in
      select
        sp.id,
        sp.capacity,
        least(coalesce(sp.included_guests, sp.capacity), sp.capacity) as base_guests,
        sp.extra_guest_fee
      from public.spaces sp
      where sp.id = any(v_space_ids)
      order by sp.extra_guest_fee asc, sp.id asc
    loop
      v_slot_cap := greatest(0, v_space_rec.capacity - v_space_rec.base_guests);
      if v_slot_cap > 0 and v_remaining_extra > 0 then
        v_take := least(v_remaining_extra, v_slot_cap);
        v_extra_guest_nightly := v_extra_guest_nightly + (v_take * v_space_rec.extra_guest_fee);
        v_remaining_extra := v_remaining_extra - v_take;
      end if;
    end loop;
  end if;

  v_extra_guest_fee_total := round(v_extra_guest_nightly * v_nights, v_scale);

  for v_space_rec in
    select sp.*
    from public.spaces sp
    where sp.id = any(v_space_ids)
    order by sp.code asc, sp.id asc
  loop
    for v_day in
      select gs::date
      from generate_series(p_check_in::timestamp, (p_check_out - 1)::timestamp, interval '1 day') as gs
    loop
      v_dow := extract(isodow from v_day)::smallint;

      if v_dow = any(v_location.weekend_days) and v_space_rec.weekend_rate is not null then
        v_base_kind := 'weekend';
        v_base_rate := v_space_rec.weekend_rate;
      else
        v_base_kind := 'weekday';
        v_base_rate := coalesce(v_space_rec.nightly_rate, 0);
      end if;

      v_has_override := false;
      select r.* into v_override_rule
      from public.space_rate_rules r
      where r.location_id = p_location_id
        and r.active = true
        and r.rule_type in ('holiday', 'custom')
        and v_day between r.start_date and r.end_date
        and (r.days_of_week is null or cardinality(r.days_of_week) = 0 or v_dow = any(r.days_of_week))
        and v_nights >= r.min_nights
        and (r.space_id = v_space_rec.id or r.space_id is null)
      order by
        (r.space_id is not null) desc,
        r.priority desc,
        (r.rule_type = 'holiday') desc,
        r.updated_at desc,
        r.id desc
      limit 1;

      if found then
        v_has_override := true;
        if v_override_rule.rule_type = 'holiday' then
          v_has_holiday := true;
        end if;
        v_allow_promo := v_override_rule.allow_promotion;
        if v_override_rule.adjustment_type = 'fixed_price' then
          v_after_override := v_override_rule.adjustment_value;
        elsif v_override_rule.adjustment_type = 'percent' then
          v_after_override := round(v_base_rate * (1 + v_override_rule.adjustment_value / 100.0), v_scale);
        else
          v_after_override := v_base_rate + v_override_rule.adjustment_value;
        end if;
        v_after_override := greatest(0, v_after_override);

        if not (v_override_rule.id = any(v_applied_rule_ids)) then
          v_applied_rule_ids := array_append(v_applied_rule_ids, v_override_rule.id);
          v_applied_rules := v_applied_rules || jsonb_build_array(jsonb_build_object(
            'id', v_override_rule.id,
            'name', v_override_rule.name,
            'ruleType', v_override_rule.rule_type,
            'adjustmentType', v_override_rule.adjustment_type,
            'adjustmentValue', v_override_rule.adjustment_value
          ));
        end if;
      else
        v_after_override := v_base_rate;
        v_allow_promo := true;
      end if;

      v_has_promo := false;
      v_promo_disc := 0;
      if v_allow_promo then
        select r.* into v_promo_rule
        from public.space_rate_rules r
        where r.location_id = p_location_id
          and r.active = true
          and r.rule_type = 'promotion'
          and v_day between r.start_date and r.end_date
          and (r.days_of_week is null or cardinality(r.days_of_week) = 0 or v_dow = any(r.days_of_week))
          and v_nights >= r.min_nights
          and (r.space_id = v_space_rec.id or r.space_id is null)
        order by
          (r.space_id is not null) desc,
          r.priority desc,
          r.updated_at desc,
          r.id desc
        limit 1;

        if found then
          v_has_promo := true;
          if v_promo_rule.adjustment_type = 'fixed_price' then
            v_promo_disc := greatest(0, v_after_override - v_promo_rule.adjustment_value);
          elsif v_promo_rule.adjustment_type = 'percent' then
            v_promo_disc := greatest(0, least(v_after_override, round(v_after_override * abs(v_promo_rule.adjustment_value) / 100.0, v_scale)));
          else
            v_promo_disc := greatest(0, least(v_after_override, abs(v_promo_rule.adjustment_value)));
          end if;

          if not (v_promo_rule.id = any(v_applied_rule_ids)) then
            v_applied_rule_ids := array_append(v_applied_rule_ids, v_promo_rule.id);
            v_applied_rules := v_applied_rules || jsonb_build_array(jsonb_build_object(
              'id', v_promo_rule.id,
              'name', v_promo_rule.name,
              'ruleType', v_promo_rule.rule_type,
              'adjustmentType', v_promo_rule.adjustment_type,
              'adjustmentValue', v_promo_rule.adjustment_value
            ));
          end if;
        end if;
      end if;

      v_night_final := greatest(0, v_after_override - v_promo_disc);
      v_room_subtotal := v_room_subtotal + v_after_override;
      v_promo_discount_total := v_promo_discount_total + v_promo_disc;

      v_nightly_breakdown := v_nightly_breakdown || jsonb_build_array(jsonb_build_object(
        'date', v_day,
        'spaceId', v_space_rec.id,
        'spaceName', v_space_rec.name,
        'dayOfWeek', v_dow,
        'baseKind', v_base_kind,
        'baseRate', v_base_rate,
        'afterOverride', v_after_override,
        'promotionDiscount', v_promo_disc,
        'finalRate', v_night_final,
        'overrideRule', case when v_has_override then v_override_rule.name else null end,
        'promotionRule', case when v_has_promo then v_promo_rule.name else null end
      ));
    end loop;
  end loop;

  v_base_amount := v_room_subtotal + v_extra_guest_fee_total;
  v_subtotal := v_base_amount + v_cleaning_fee_total;

  if v_voucher_code_clean is not null then
    v_today := coalesce(p_booking_date, (now() at time zone v_location.timezone)::date);

    select * into v_voucher
    from public.booking_vouchers v
    where v.location_id = p_location_id
      and upper(trim(v.code)) = v_voucher_code_clean
      and v.active = true
    limit 1;

    if not found then
      raise exception 'voucher_invalid';
    end if;

    if v_voucher.space_id is not null and not (v_voucher.space_id = any(v_space_ids)) then
      raise exception 'voucher_space_mismatch';
    end if;

    if (v_voucher.valid_from is not null and v_today < v_voucher.valid_from)
       or (v_voucher.valid_to is not null and v_today > v_voucher.valid_to) then
      raise exception 'voucher_expired';
    end if;

    if v_voucher.max_uses is not null and v_voucher.used_count >= v_voucher.max_uses then
      raise exception 'voucher_exhausted';
    end if;

    if v_nights < v_voucher.min_nights then
      raise exception 'voucher_min_nights';
    end if;

    if v_subtotal < v_voucher.min_subtotal then
      raise exception 'voucher_min_subtotal';
    end if;

    if v_has_holiday and not v_voucher.allow_on_holiday then
      raise exception 'voucher_not_allowed_on_holiday';
    end if;

    if v_promo_discount_total > 0 and not v_voucher.stackable_with_promotion then
      raise exception 'voucher_not_stackable';
    end if;

    v_eligible_for_voucher := greatest(0, v_subtotal - v_promo_discount_total);
    if v_voucher.discount_type = 'percent' then
      v_voucher_discount := round(v_eligible_for_voucher * v_voucher.discount_value / 100.0, v_scale);
      if v_voucher.max_discount_amount is not null then
        v_voucher_discount := least(v_voucher_discount, v_voucher.max_discount_amount);
      end if;
    else
      v_voucher_discount := v_voucher.discount_value;
    end if;
    v_voucher_discount := greatest(0, least(v_eligible_for_voucher, v_voucher_discount));
    v_voucher_id := v_voucher.id;
    v_voucher_code_applied := upper(trim(v_voucher.code));
  end if;

  v_discount_amount := least(v_subtotal, v_promo_discount_total + v_voucher_discount);
  v_total_amount := v_subtotal - v_discount_amount;

  return jsonb_build_object(
    'locationId', p_location_id,
    'checkIn', p_check_in,
    'checkOut', p_check_out,
    'startAt', v_start_at,
    'endAt', v_end_at,
    'nights', v_nights,
    'guestCount', p_guest_count,
    'includedGuests', v_included_total,
    'extraGuests', v_extra_guests,
    'roomSubtotal', v_room_subtotal,
    'extraGuestFeeTotal', v_extra_guest_fee_total,
    'baseAmount', v_base_amount,
    'cleaningFee', v_cleaning_fee_total,
    'promotionDiscount', v_promo_discount_total,
    'voucherDiscount', v_voucher_discount,
    'discountAmount', v_discount_amount,
    'totalAmount', v_total_amount,
    'currency', v_currency,
    'voucherId', v_voucher_id,
    'voucherCode', v_voucher_code_applied,
    'appliedRules', v_applied_rules,
    'nightlyBreakdown', v_nightly_breakdown
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Public Gateway Private Entrypoints (called only by public-booking Edge Function)
-- ---------------------------------------------------------------------------

create or replace function private.public_list_locations()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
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
        'weekendDays', to_jsonb(l.weekend_days)
      )
      order by l.name asc, l.id asc
    ),
    '[]'::jsonb
  )
  from public.locations l
  where l.status = 'active'
    and l.public_bookable = true;
$$;

create or replace function private.public_search_availability(
  p_location_id uuid,
  p_check_in date,
  p_check_out date,
  p_guest_count integer default 1,
  p_voucher_code text default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_location public.locations%rowtype;
  v_today date;
  v_nights integer;
  v_start_at timestamptz;
  v_end_at timestamptz;
  v_space public.spaces%rowtype;
  v_quote jsonb;
  v_voucher_err text;
  v_results jsonb := '[]'::jsonb;
begin
  if p_location_id is null then
    raise exception 'location_not_available';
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

  v_start_at := (p_check_in::timestamp + coalesce(v_location.default_check_in_time, time '14:00')) at time zone v_location.timezone;
  v_end_at := (p_check_out::timestamp + coalesce(v_location.default_check_out_time, time '12:00')) at time zone v_location.timezone;

  for v_space in
    select sp.*
    from public.spaces sp
    where sp.location_id = p_location_id
      and sp.operational_status = 'active'
      and sp.public_bookable = true
      and sp.nightly_rate is not null
      and sp.capacity >= p_guest_count
      and not exists (
        select 1
        from public.space_reservations sr
        where sr.space_id = sp.id
          and sr.active = true
          and sr.during && tstzrange(v_start_at, v_end_at, '[)')
      )
    order by sp.nightly_rate asc, sp.capacity asc, sp.code asc, sp.id asc
  loop
    v_voucher_err := null;
    if nullif(trim(coalesce(p_voucher_code, '')), '') is not null then
      begin
        v_quote := private.calculate_booking_quote(
          p_location_id,
          array[v_space.id],
          p_check_in,
          p_check_out,
          p_guest_count,
          p_voucher_code,
          true,
          v_today
        );
      exception
        when others then
          if sqlerrm like 'voucher_%' then
            v_voucher_err := sqlerrm;
            v_quote := private.calculate_booking_quote(
              p_location_id,
              array[v_space.id],
              p_check_in,
              p_check_out,
              p_guest_count,
              null,
              true,
              v_today
            );
          else
            raise;
          end if;
      end;
    else
      v_quote := private.calculate_booking_quote(
        p_location_id,
        array[v_space.id],
        p_check_in,
        p_check_out,
        p_guest_count,
        null,
        true,
        v_today
      );
    end if;

    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'id', v_space.id,
      'code', v_space.code,
      'name', v_space.name,
      'type', v_space.type,
      'description', v_space.description,
      'capacity', v_space.capacity,
      'includedGuests', coalesce(v_space.included_guests, v_space.capacity),
      'extraGuestFee', v_space.extra_guest_fee,
      'floorZone', v_space.floor_zone,
      'images', to_jsonb(v_space.images),
      'amenities', to_jsonb(v_space.amenities),
      'nightlyRate', v_space.nightly_rate,
      'weekendRate', coalesce(v_space.weekend_rate, v_space.nightly_rate),
      'cleaningFee', v_space.cleaning_fee,
      'currency', trim(v_space.currency),
      'quote', v_quote,
      'voucherError', v_voucher_err
    ));
  end loop;

  return jsonb_build_object(
    'location', jsonb_build_object(
      'id', v_location.id,
      'code', v_location.code,
      'name', v_location.name,
      'timezone', v_location.timezone,
      'defaultCheckInTime', coalesce(to_char(v_location.default_check_in_time, 'HH24:MI'), '14:00'),
      'defaultCheckOutTime', coalesce(to_char(v_location.default_check_out_time, 'HH24:MI'), '12:00'),
      'weekendDays', to_jsonb(v_location.weekend_days)
    ),
    'checkIn', p_check_in,
    'checkOut', p_check_out,
    'guests', p_guest_count,
    'spaces', v_results
  );
end;
$$;

create or replace function private.public_quote_booking(
  p_location_id uuid,
  p_space_ids uuid[],
  p_check_in date,
  p_check_out date,
  p_guest_count integer default 1,
  p_voucher_code text default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_location public.locations%rowtype;
  v_today date;
  v_nights integer;
  v_start_at timestamptz;
  v_end_at timestamptz;
  v_quote jsonb;
begin
  if p_location_id is null then
    raise exception 'location_not_available';
  end if;
  if p_check_in is null or p_check_out is null or p_check_in >= p_check_out then
    raise exception 'invalid booking interval';
  end if;
  v_nights := p_check_out - p_check_in;
  if v_nights > 30 then
    raise exception 'stay_too_long';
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

  v_quote := private.calculate_booking_quote(
    p_location_id,
    p_space_ids,
    p_check_in,
    p_check_out,
    p_guest_count,
    p_voucher_code,
    true,
    v_today
  );

  v_start_at := (v_quote->>'startAt')::timestamptz;
  v_end_at := (v_quote->>'endAt')::timestamptz;

  if exists (
    select 1
    from public.space_reservations sr
    where sr.space_id = any(p_space_ids)
      and sr.active = true
      and sr.during && tstzrange(v_start_at, v_end_at, '[)')
  ) then
    raise exception 'space_not_available';
  end if;

  return v_quote;
end;
$$;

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
  v_phone_digits := regexp_replace(v_customer_phone, '\D', '', 'g');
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
    and regexp_replace(coalesce(b.customer_phone, ''), '\D', '', 'g') = v_phone_digits;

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

-- ---------------------------------------------------------------------------
-- 7. Authenticated LOM Management RPCs (Locations, Spaces, Rules, Vouchers, Quote)
-- ---------------------------------------------------------------------------

create or replace function public.update_location_booking_settings(
  p_location_id uuid,
  p_public_bookable boolean,
  p_weekend_days smallint[]
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_loc public.locations%rowtype;
  v_weekend_days smallint[];
begin
  select * into v_loc from public.locations where id = p_location_id for update;
  if not found then raise exception 'location not found'; end if;
  if not private.has_location_role(p_location_id, array['owner','admin','location_manager']::text[]) then
    raise exception 'not authorized to update location';
  end if;

  select coalesce(array_agg(distinct d order by d), '{}'::smallint[])
    into v_weekend_days
  from unnest(coalesce(p_weekend_days, '{}'::smallint[])) as d;

  if array_position(v_weekend_days, null) is not null or not (v_weekend_days <@ array[1,2,3,4,5,6,7]::smallint[]) then
    raise exception 'invalid weekend_days';
  end if;

  update public.locations
  set public_bookable = coalesce(p_public_bookable, false),
      weekend_days = v_weekend_days,
      updated_at = now()
  where id = p_location_id;

  perform private.append_activity(
    v_loc.organization_id,
    p_location_id,
    'location',
    p_location_id,
    'LOCATION_BOOKING_SETTINGS_UPDATED',
    'Updated online booking availability and weekend days',
    jsonb_build_object('public_bookable', v_loc.public_bookable, 'weekend_days', v_loc.weekend_days),
    jsonb_build_object('public_bookable', coalesce(p_public_bookable, false), 'weekend_days', v_weekend_days)
  );
end;
$$;

create or replace function public.update_space_pricing(
  p_space_id uuid,
  p_public_bookable boolean,
  p_nightly_rate numeric,
  p_weekend_rate numeric default null,
  p_cleaning_fee numeric default 0,
  p_included_guests integer default null,
  p_extra_guest_fee numeric default 0,
  p_currency text default 'VND'
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_space public.spaces%rowtype;
  v_org_id uuid;
  v_currency text := upper(trim(coalesce(p_currency, 'VND')));
  v_cleaning numeric := coalesce(p_cleaning_fee, 0);
  v_extra numeric := coalesce(p_extra_guest_fee, 0);
begin
  select * into v_space from public.spaces where id = p_space_id for update;
  if not found then raise exception 'space not found'; end if;
  if not private.has_location_role(v_space.location_id, array['owner','admin','location_manager']::text[]) then
    raise exception 'not authorized to manage space pricing';
  end if;

  if p_nightly_rate is not null and not (p_nightly_rate >= 0 and p_nightly_rate < 'Infinity'::numeric) then
    raise exception 'invalid nightly_rate';
  end if;
  if p_weekend_rate is not null and not (p_weekend_rate >= 0 and p_weekend_rate < 'Infinity'::numeric) then
    raise exception 'invalid weekend_rate';
  end if;
  if not (v_cleaning >= 0 and v_cleaning < 'Infinity'::numeric) then
    raise exception 'invalid cleaning_fee';
  end if;
  if not (v_extra >= 0 and v_extra < 'Infinity'::numeric) then
    raise exception 'invalid extra_guest_fee';
  end if;
  if p_included_guests is not null and (p_included_guests < 1 or p_included_guests > v_space.capacity) then
    raise exception 'included_guests must be between 1 and space capacity';
  end if;
  if v_currency not in ('VND','USD','EUR','GBP','JPY','THB','SGD','AUD') then
    raise exception 'unsupported currency';
  end if;

  update public.spaces
  set public_bookable = coalesce(p_public_bookable, false),
      nightly_rate = p_nightly_rate,
      weekend_rate = p_weekend_rate,
      cleaning_fee = v_cleaning,
      included_guests = p_included_guests,
      extra_guest_fee = v_extra,
      currency = v_currency::char(3),
      updated_at = now()
  where id = p_space_id;

  select organization_id into v_org_id from public.locations where id = v_space.location_id;

  perform private.append_activity(
    v_org_id,
    v_space.location_id,
    'space',
    p_space_id,
    'SPACE_PRICING_UPDATED',
    'Updated space pricing and online booking settings',
    jsonb_build_object(
      'public_bookable', v_space.public_bookable,
      'nightly_rate', v_space.nightly_rate,
      'weekend_rate', v_space.weekend_rate,
      'cleaning_fee', v_space.cleaning_fee,
      'included_guests', v_space.included_guests,
      'extra_guest_fee', v_space.extra_guest_fee,
      'currency', trim(v_space.currency)
    ),
    jsonb_build_object(
      'public_bookable', coalesce(p_public_bookable, false),
      'nightly_rate', p_nightly_rate,
      'weekend_rate', p_weekend_rate,
      'cleaning_fee', v_cleaning,
      'included_guests', p_included_guests,
      'extra_guest_fee', v_extra,
      'currency', v_currency
    )
  );
end;
$$;

create or replace function public.read_space_rate_rules_for_app(
  p_organization_id uuid
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.must_change_password() then return '[]'::jsonb; end if;

  return coalesce((
    select jsonb_agg(
      to_jsonb(r) || jsonb_build_object('organization_id', l.organization_id)
      order by r.start_date desc, r.priority desc, r.id asc
    )
    from public.space_rate_rules r
    join public.locations l on l.id = r.location_id
    where l.organization_id = p_organization_id
      and private.has_location_role(
        r.location_id,
        array['owner','admin','location_manager','reception','accountant']::text[]
      )
  ), '[]'::jsonb);
end;
$$;

create or replace function public.upsert_space_rate_rule(
  p_id uuid,
  p_location_id uuid,
  p_space_id uuid,
  p_name text,
  p_rule_type text,
  p_start_date date,
  p_end_date date,
  p_days_of_week smallint[],
  p_adjustment_type text,
  p_adjustment_value numeric,
  p_min_nights integer default 1,
  p_allow_promotion boolean default false,
  p_priority integer default 0,
  p_active boolean default true
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_existing public.space_rate_rules%rowtype;
  v_org_id uuid;
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_days smallint[];
begin
  if not exists (select 1 from public.locations where id = p_location_id) then
    raise exception 'location not found';
  end if;
  if not private.has_location_role(p_location_id, array['owner','admin','location_manager']::text[]) then
    raise exception 'not authorized to manage rate rules';
  end if;

  if p_id is not null then
    select * into v_existing from public.space_rate_rules where id = p_id for update;
    if not found then raise exception 'rate rule not found'; end if;
    if v_existing.location_id <> p_location_id then
      raise exception 'rate rule location cannot be changed';
    end if;
  end if;

  if p_space_id is not null and not exists (
    select 1 from public.spaces where id = p_space_id and location_id = p_location_id
  ) then
    raise exception 'space does not belong to location';
  end if;

  if v_name is null then raise exception 'rate rule name is required'; end if;
  if p_rule_type not in ('holiday','promotion','custom') then raise exception 'invalid rule_type'; end if;
  if p_start_date is null or p_end_date is null or p_start_date > p_end_date then raise exception 'invalid date range'; end if;
  if p_adjustment_type not in ('fixed_price','percent','fixed_delta') then raise exception 'invalid adjustment_type'; end if;
  if p_adjustment_value is null or not (p_adjustment_value > '-Infinity'::numeric and p_adjustment_value < 'Infinity'::numeric) then
    raise exception 'invalid adjustment_value';
  end if;

  if p_days_of_week is not null then
    select coalesce(array_agg(distinct d order by d), '{}'::smallint[]) into v_days
    from unnest(p_days_of_week) as d;
    if array_position(v_days, null) is not null or not (v_days <@ array[1,2,3,4,5,6,7]::smallint[]) then
      raise exception 'invalid days_of_week';
    end if;
    if cardinality(v_days) = 0 then v_days := null; end if;
  end if;

  if p_id is null then
    insert into public.space_rate_rules(
      location_id, space_id, name, rule_type, start_date, end_date, days_of_week,
      adjustment_type, adjustment_value, min_nights, allow_promotion, priority, active
    ) values (
      p_location_id, p_space_id, v_name, p_rule_type, p_start_date, p_end_date, v_days,
      p_adjustment_type, p_adjustment_value, coalesce(p_min_nights, 1), coalesce(p_allow_promotion, false),
      coalesce(p_priority, 0), coalesce(p_active, true)
    ) returning id into v_id;
  else
    update public.space_rate_rules
    set space_id = p_space_id,
        name = v_name,
        rule_type = p_rule_type,
        start_date = p_start_date,
        end_date = p_end_date,
        days_of_week = v_days,
        adjustment_type = p_adjustment_type,
        adjustment_value = p_adjustment_value,
        min_nights = coalesce(p_min_nights, 1),
        allow_promotion = coalesce(p_allow_promotion, false),
        priority = coalesce(p_priority, 0),
        active = coalesce(p_active, true),
        updated_at = now()
    where id = p_id
    returning id into v_id;
  end if;

  select organization_id into v_org_id from public.locations where id = p_location_id;

  perform private.append_activity(
    v_org_id,
    p_location_id,
    'location',
    p_location_id,
    'RATE_RULE_SAVED',
    'Saved space rate rule ' || v_name,
    case when p_id is not null then to_jsonb(v_existing) else null end,
    jsonb_build_object(
      'rule_id', v_id,
      'space_id', p_space_id,
      'name', v_name,
      'rule_type', p_rule_type,
      'start_date', p_start_date,
      'end_date', p_end_date,
      'adjustment_type', p_adjustment_type,
      'adjustment_value', p_adjustment_value
    )
  );

  return v_id;
end;
$$;

create or replace function public.delete_space_rate_rule(
  p_rule_id uuid
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rule public.space_rate_rules%rowtype;
  v_org_id uuid;
begin
  select * into v_rule from public.space_rate_rules where id = p_rule_id for update;
  if not found then raise exception 'rate rule not found'; end if;
  if not private.has_location_role(v_rule.location_id, array['owner','admin','location_manager']::text[]) then
    raise exception 'not authorized to delete rate rule';
  end if;

  delete from public.space_rate_rules where id = p_rule_id;

  select organization_id into v_org_id from public.locations where id = v_rule.location_id;
  perform private.append_activity(
    v_org_id,
    v_rule.location_id,
    'location',
    v_rule.location_id,
    'RATE_RULE_DELETED',
    'Deleted space rate rule ' || v_rule.name,
    to_jsonb(v_rule),
    null
  );
end;
$$;

create or replace function public.read_booking_vouchers_for_app(
  p_organization_id uuid
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.must_change_password() then return '[]'::jsonb; end if;

  return coalesce((
    select jsonb_agg(
      to_jsonb(v) || jsonb_build_object('organization_id', l.organization_id)
      order by v.active desc, v.created_at desc, v.id asc
    )
    from public.booking_vouchers v
    join public.locations l on l.id = v.location_id
    where l.organization_id = p_organization_id
      and private.has_location_role(
        v.location_id,
        array['owner','admin','location_manager','reception','accountant']::text[]
      )
  ), '[]'::jsonb);
end;
$$;

create or replace function public.upsert_booking_voucher(
  p_id uuid,
  p_location_id uuid,
  p_space_id uuid,
  p_code text,
  p_name text,
  p_discount_type text,
  p_discount_value numeric,
  p_max_discount_amount numeric default null,
  p_min_subtotal numeric default 0,
  p_min_nights integer default 1,
  p_valid_from date default null,
  p_valid_to date default null,
  p_max_uses integer default null,
  p_allow_on_holiday boolean default false,
  p_stackable_with_promotion boolean default false,
  p_active boolean default true
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_existing public.booking_vouchers%rowtype;
  v_org_id uuid;
  v_code text := nullif(upper(trim(coalesce(p_code, ''))), '');
  v_name text := nullif(trim(coalesce(p_name, '')), '');
begin
  if not exists (select 1 from public.locations where id = p_location_id) then
    raise exception 'location not found';
  end if;
  if not private.has_location_role(p_location_id, array['owner','admin','location_manager']::text[]) then
    raise exception 'not authorized to manage vouchers';
  end if;

  if p_id is not null then
    select * into v_existing from public.booking_vouchers where id = p_id for update;
    if not found then raise exception 'voucher not found'; end if;
    if v_existing.location_id <> p_location_id then
      raise exception 'voucher location cannot be changed';
    end if;
  end if;

  if p_space_id is not null and not exists (
    select 1 from public.spaces where id = p_space_id and location_id = p_location_id
  ) then
    raise exception 'space does not belong to location';
  end if;

  if v_code is null or v_code ~ '\s' or length(v_code) > 40 then
    raise exception 'invalid voucher code';
  end if;
  if v_name is null then raise exception 'voucher name is required'; end if;
  if p_discount_type not in ('percent','fixed_amount') then raise exception 'invalid discount_type'; end if;
  if p_discount_value is null or not (p_discount_value > 0 and p_discount_value < 'Infinity'::numeric) then
    raise exception 'invalid discount_value';
  end if;

  if p_id is null then
    insert into public.booking_vouchers(
      location_id, space_id, code, name, discount_type, discount_value, max_discount_amount,
      min_subtotal, min_nights, valid_from, valid_to, max_uses, allow_on_holiday,
      stackable_with_promotion, active
    ) values (
      p_location_id, p_space_id, v_code, v_name, p_discount_type, p_discount_value, p_max_discount_amount,
      coalesce(p_min_subtotal, 0), coalesce(p_min_nights, 1), p_valid_from, p_valid_to, p_max_uses,
      coalesce(p_allow_on_holiday, false), coalesce(p_stackable_with_promotion, false), coalesce(p_active, true)
    ) returning id into v_id;
  else
    update public.booking_vouchers
    set space_id = p_space_id,
        code = v_code,
        name = v_name,
        discount_type = p_discount_type,
        discount_value = p_discount_value,
        max_discount_amount = p_max_discount_amount,
        min_subtotal = coalesce(p_min_subtotal, 0),
        min_nights = coalesce(p_min_nights, 1),
        valid_from = p_valid_from,
        valid_to = p_valid_to,
        max_uses = p_max_uses,
        allow_on_holiday = coalesce(p_allow_on_holiday, false),
        stackable_with_promotion = coalesce(p_stackable_with_promotion, false),
        active = coalesce(p_active, true),
        updated_at = now()
    where id = p_id
    returning id into v_id;
  end if;

  select organization_id into v_org_id from public.locations where id = p_location_id;
  perform private.append_activity(
    v_org_id,
    p_location_id,
    'location',
    p_location_id,
    'VOUCHER_SAVED',
    'Saved booking voucher ' || v_code,
    case when p_id is not null then to_jsonb(v_existing) else null end,
    jsonb_build_object(
      'voucher_id', v_id,
      'code', v_code,
      'discount_type', p_discount_type,
      'discount_value', p_discount_value,
      'active', coalesce(p_active, true)
    )
  );

  return v_id;
end;
$$;

create or replace function public.delete_booking_voucher(
  p_voucher_id uuid
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_voucher public.booking_vouchers%rowtype;
  v_org_id uuid;
begin
  select * into v_voucher from public.booking_vouchers where id = p_voucher_id for update;
  if not found then raise exception 'voucher not found'; end if;
  if not private.has_location_role(v_voucher.location_id, array['owner','admin','location_manager']::text[]) then
    raise exception 'not authorized to delete voucher';
  end if;

  delete from public.booking_vouchers where id = p_voucher_id;

  select organization_id into v_org_id from public.locations where id = v_voucher.location_id;
  perform private.append_activity(
    v_org_id,
    v_voucher.location_id,
    'location',
    v_voucher.location_id,
    'VOUCHER_DELETED',
    'Deleted booking voucher ' || v_voucher.code,
    to_jsonb(v_voucher),
    null
  );
end;
$$;

create or replace function public.quote_booking_pricing(
  p_location_id uuid,
  p_space_ids uuid[],
  p_check_in date,
  p_check_out date,
  p_guest_count integer default 1,
  p_voucher_code text default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_location_role(
    p_location_id,
    array['owner','admin','location_manager','reception','accountant']::text[]
  ) then
    raise exception 'not authorized to quote booking pricing';
  end if;

  return private.calculate_booking_quote(
    p_location_id,
    p_space_ids,
    p_check_in,
    p_check_out,
    p_guest_count,
    p_voucher_code,
    false,
    null
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Keep operational Booking redaction aligned for new financial/voucher fields
-- ---------------------------------------------------------------------------

create or replace function private.read_bookings_for_app(p_organization_id uuid)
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
  v_finance boolean;
  v_operational boolean;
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

  v_is_admin := v_roles && array['owner','admin']::text[];
  v_full := v_roles && array['owner','admin','location_manager','reception']::text[];
  v_finance := v_roles && array['accountant']::text[];
  v_operational := v_roles && array['housekeeping','maintenance','security']::text[];

  if not (v_full or v_finance or v_operational) then return '[]'::jsonb; end if;

  return coalesce((
    select jsonb_agg(
      (
        case
          when v_full then to_jsonb(b)
          when v_finance then to_jsonb(b) || jsonb_build_object(
            'customer_email', null,
            'customer_phone', null,
            'customer_identification', null,
            'notes', null,
            'special_requests', null
          )
          else to_jsonb(b) || jsonb_build_object(
            'customer_name', case when 'security' = any(v_roles) then b.customer_name else null end,
            'customer_email', null,
            'customer_phone', null,
            'customer_identification', null,
            'source', null,
            'payment_status', null,
            'base_amount', null,
            'cleaning_fee', null,
            'tax_amount', null,
            'discount_amount', null,
            'total_amount', null,
            'currency', null,
            'deposit_amount', null,
            'extra_guest_fee_total', null,
            'voucher_id', null,
            'voucher_code', null,
            'notes', null,
            'special_requests', null,
            'created_by_person_id', null
          )
        end
      ) || jsonb_build_object(
        'organization_id', l.organization_id,
        'space_reservations', coalesce((
          select jsonb_agg(jsonb_build_object(
            'space_id', r.space_id,
            'reservation_kind', r.reservation_kind
          ) order by r.created_at)
          from public.space_reservations r
          where r.booking_id = b.id
            and r.reservation_kind = 'booking'
        ), '[]'::jsonb),
        'read_scope', case
          when v_full then 'full'
          when v_finance then 'finance'
          when 'security' = any(v_roles) then 'security'
          else 'operations'
        end
      )
      order by b.start_at, b.id
    )
    from public.bookings b
    join public.locations l on l.id = b.location_id
    where l.organization_id = p_organization_id
      and (v_is_admin or b.location_id = any(v_location_ids))
  ), '[]'::jsonb);
end;
$$;

create or replace function public.read_bookings_window_for_app(
  p_organization_id uuid,
  p_from timestamptz,
  p_to timestamptz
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
  v_finance boolean;
  v_operational boolean;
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

  v_is_admin := v_roles && array['owner','admin']::text[];
  v_full := v_roles && array['owner','admin','location_manager','reception']::text[];
  v_finance := v_roles && array['accountant']::text[];
  v_operational := v_roles && array['housekeeping','maintenance','security']::text[];

  if not (v_full or v_finance or v_operational) then return '[]'::jsonb; end if;

  return coalesce((
    select jsonb_agg(
      (
        case
          when v_full then to_jsonb(b)
          when v_finance then to_jsonb(b) || jsonb_build_object(
            'customer_email', null,
            'customer_phone', null,
            'customer_identification', null,
            'notes', null,
            'special_requests', null
          )
          else to_jsonb(b) || jsonb_build_object(
            'customer_name', case when 'security' = any(v_roles) then b.customer_name else null end,
            'customer_email', null,
            'customer_phone', null,
            'customer_identification', null,
            'source', null,
            'payment_status', null,
            'base_amount', null,
            'cleaning_fee', null,
            'tax_amount', null,
            'discount_amount', null,
            'total_amount', null,
            'currency', null,
            'deposit_amount', null,
            'extra_guest_fee_total', null,
            'voucher_id', null,
            'voucher_code', null,
            'notes', null,
            'special_requests', null,
            'created_by_person_id', null
          )
        end
      ) || jsonb_build_object(
        'organization_id', l.organization_id,
        'space_reservations', coalesce((
          select jsonb_agg(jsonb_build_object(
            'space_id', r.space_id,
            'reservation_kind', r.reservation_kind
          ) order by r.created_at)
          from public.space_reservations r
          where r.booking_id = b.id
            and r.reservation_kind = 'booking'
        ), '[]'::jsonb),
        'read_scope', case
          when v_full then 'full'
          when v_finance then 'finance'
          when 'security' = any(v_roles) then 'security'
          else 'operations'
        end
      )
      order by b.start_at, b.id
    )
    from public.bookings b
    join public.locations l on l.id = b.location_id
    where l.organization_id = p_organization_id
      and (v_is_admin or b.location_id = any(v_location_ids))
      and (
        (
          b.end_at >= coalesce(p_from, '-infinity'::timestamptz)
          and b.start_at <= coalesce(p_to, 'infinity'::timestamptz)
        )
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

-- ---------------------------------------------------------------------------
-- 9. Grants & Revocations
-- ---------------------------------------------------------------------------

revoke all on function private.consume_public_rate_limit(text, text, integer, integer) from public, anon, authenticated;
revoke all on function private.calculate_booking_quote(uuid, uuid[], date, date, integer, text, boolean, date) from public, anon, authenticated;
revoke all on function private.public_list_locations() from public, anon, authenticated;
revoke all on function private.public_search_availability(uuid, date, date, integer, text) from public, anon, authenticated;
revoke all on function private.public_quote_booking(uuid, uuid[], date, date, integer, text) from public, anon, authenticated;
revoke all on function private.public_create_booking(text, text, uuid, uuid[], date, date, integer, text, text, text, text, text, integer) from public, anon, authenticated;
revoke all on function private.read_bookings_for_app(uuid) from public, anon, authenticated;

revoke all on function public.update_location_booking_settings(uuid, boolean, smallint[]) from public, anon;
grant execute on function public.update_location_booking_settings(uuid, boolean, smallint[]) to authenticated;

revoke all on function public.update_space_pricing(uuid, boolean, numeric, numeric, numeric, integer, numeric, text) from public, anon;
grant execute on function public.update_space_pricing(uuid, boolean, numeric, numeric, numeric, integer, numeric, text) to authenticated;

revoke all on function public.read_space_rate_rules_for_app(uuid) from public, anon;
grant execute on function public.read_space_rate_rules_for_app(uuid) to authenticated;

revoke all on function public.upsert_space_rate_rule(uuid, uuid, uuid, text, text, date, date, smallint[], text, numeric, integer, boolean, integer, boolean) from public, anon;
grant execute on function public.upsert_space_rate_rule(uuid, uuid, uuid, text, text, date, date, smallint[], text, numeric, integer, boolean, integer, boolean) to authenticated;

revoke all on function public.delete_space_rate_rule(uuid) from public, anon;
grant execute on function public.delete_space_rate_rule(uuid) to authenticated;

revoke all on function public.read_booking_vouchers_for_app(uuid) from public, anon;
grant execute on function public.read_booking_vouchers_for_app(uuid) to authenticated;

revoke all on function public.upsert_booking_voucher(uuid, uuid, uuid, text, text, text, numeric, numeric, numeric, integer, date, date, integer, boolean, boolean, boolean) from public, anon;
grant execute on function public.upsert_booking_voucher(uuid, uuid, uuid, text, text, text, numeric, numeric, numeric, integer, date, date, integer, boolean, boolean, boolean) to authenticated;

revoke all on function public.delete_booking_voucher(uuid) from public, anon;
grant execute on function public.delete_booking_voucher(uuid) to authenticated;

revoke all on function public.quote_booking_pricing(uuid, uuid[], date, date, integer, text) from public, anon;
grant execute on function public.quote_booking_pricing(uuid, uuid[], date, date, integer, text) to authenticated;

revoke all on function public.read_bookings_window_for_app(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.read_bookings_window_for_app(uuid, timestamptz, timestamptz) to authenticated;
