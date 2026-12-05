-- Wave 2: Accounting Controls, Financial Audit Diffs, Booking Payments Ledger & Accountant Read Scope

-- ---------------------------------------------------------------------------
-- 1. Booking cross-field financial CHECK constraints & formula enforcement
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'bookings_discount_lte_subtotal_check'
  ) then
    alter table public.bookings
      add constraint bookings_discount_lte_subtotal_check
      check (discount_amount <= (base_amount + cleaning_fee + tax_amount));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'bookings_deposit_lte_total_check'
  ) then
    alter table public.bookings
      add constraint bookings_deposit_lte_total_check
      check (deposit_amount <= total_amount);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'bookings_currency_check'
  ) then
    alter table public.bookings
      add constraint bookings_currency_check
      check (trim(currency) in ('VND','USD','EUR','GBP','JPY','THB','SGD','AUD'));
  end if;
end;
$$;

create or replace function private.booking_financial_snapshot(p_booking public.bookings)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'booking_status', p_booking.booking_status,
    'payment_status', p_booking.payment_status,
    'base_amount', p_booking.base_amount,
    'cleaning_fee', p_booking.cleaning_fee,
    'tax_amount', p_booking.tax_amount,
    'discount_amount', p_booking.discount_amount,
    'total_amount', p_booking.total_amount,
    'deposit_amount', p_booking.deposit_amount,
    'currency', trim(p_booking.currency)
  );
$$;

create or replace function private.create_booking_with_spaces(
  p_location_id uuid, p_space_ids uuid[], p_customer_name text, p_start_at timestamptz, p_end_at timestamptz,
  p_type text default 'overnight', p_guest_count integer default 1, p_customer_email text default null,
  p_customer_phone text default null, p_source text default null, p_notes text default null,
  p_special_requests text default null, p_base_amount numeric default 0, p_cleaning_fee numeric default 0,
  p_tax_amount numeric default 0, p_discount_amount numeric default 0, p_total_amount numeric default 0,
  p_currency text default 'VND', p_deposit_amount numeric default 0
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking_id uuid;
  v_space_ids uuid[];
  v_space_id uuid;
  v_person_id uuid;
  v_org_id uuid;
  v_currency text := upper(trim(coalesce(p_currency, 'VND')));
  v_subtotal numeric;
  v_total_amount numeric;
begin
  if not private.has_location_role(p_location_id, array['owner','admin','location_manager','reception']::text[]) then
    raise exception 'not authorized';
  end if;
  if p_start_at >= p_end_at then raise exception 'invalid booking interval'; end if;
  if p_space_ids is null or array_position(p_space_ids, null) is not null then
    raise exception 'booking requires at least one space';
  end if;

  -- Validate every numeric parameter is finite and non-negative BEFORE recomputing total,
  -- preserving strict NaN/Infinity rejection for all pricing arguments.
  if p_base_amount is null or not (p_base_amount >= 0 and p_base_amount < 'Infinity'::numeric)
     or p_cleaning_fee is null or not (p_cleaning_fee >= 0 and p_cleaning_fee < 'Infinity'::numeric)
     or p_tax_amount is null or not (p_tax_amount >= 0 and p_tax_amount < 'Infinity'::numeric)
     or p_discount_amount is null or not (p_discount_amount >= 0 and p_discount_amount < 'Infinity'::numeric)
     or p_total_amount is null or not (p_total_amount >= 0 and p_total_amount < 'Infinity'::numeric)
     or p_deposit_amount is null or not (p_deposit_amount >= 0 and p_deposit_amount < 'Infinity'::numeric) then
    raise exception 'booking amounts must be finite non-negative numbers';
  end if;

  if v_currency not in ('VND','USD','EUR','GBP','JPY','THB','SGD','AUD') then
    raise exception 'unsupported currency';
  end if;

  v_subtotal := p_base_amount + p_cleaning_fee + p_tax_amount;
  if p_discount_amount > v_subtotal then
    raise exception 'discount cannot exceed subtotal';
  end if;
  v_total_amount := v_subtotal - p_discount_amount;
  if p_deposit_amount > v_total_amount then
    raise exception 'deposit cannot exceed total amount';
  end if;

  select coalesce(array_agg(distinct s order by s), '{}'::uuid[]) into v_space_ids
  from unnest(p_space_ids) as s;

  if coalesce(cardinality(v_space_ids), 0) = 0 then
    raise exception 'booking requires at least one space';
  end if;

  select l.organization_id into v_org_id from public.locations l where l.id = p_location_id;
  select m.person_id into v_person_id
  from public.organization_memberships m
  where m.organization_id = v_org_id and m.user_id = (select auth.uid()) and m.status = 'active'
  limit 1;

  if exists(
    select 1 from unnest(v_space_ids) s(id)
    left join public.spaces sp on sp.id = s.id and sp.location_id = p_location_id
    where sp.id is null
  ) then
    raise exception 'space does not belong to location';
  end if;

  insert into public.bookings(
    location_id, customer_name, customer_email, customer_phone, guest_count,
    start_at, end_at, type, source, booking_status, payment_status,
    base_amount, cleaning_fee, tax_amount, discount_amount, total_amount,
    currency, deposit_amount, notes, special_requests, created_by_person_id
  ) values (
    p_location_id, p_customer_name, p_customer_email, p_customer_phone, p_guest_count,
    p_start_at, p_end_at, p_type, p_source, 'pending', 'unpaid',
    p_base_amount, p_cleaning_fee, p_tax_amount, p_discount_amount, v_total_amount,
    v_currency::char(3), p_deposit_amount, p_notes, p_special_requests, v_person_id
  ) returning id into v_booking_id;

  foreach v_space_id in array v_space_ids loop
    insert into public.space_reservations(location_id, space_id, booking_id, reservation_kind, during, active)
    values(p_location_id, v_space_id, v_booking_id, 'booking', tstzrange(p_start_at, p_end_at, '[)'), true);
  end loop;

  perform private.append_activity(
    v_org_id,
    p_location_id,
    'booking',
    v_booking_id,
    'BOOKING_CREATED',
    'Booking created with reserved spaces',
    null,
    jsonb_build_object(
      'booking_status', 'pending',
      'payment_status', 'unpaid',
      'base_amount', p_base_amount,
      'cleaning_fee', p_cleaning_fee,
      'tax_amount', p_tax_amount,
      'discount_amount', p_discount_amount,
      'total_amount', v_total_amount,
      'deposit_amount', p_deposit_amount,
      'currency', v_currency
    )
  );
  return v_booking_id;
end;
$$;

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
  v_space_ids uuid[];
  v_space_id uuid;
  v_active boolean;
  v_reservations_changed boolean;
  v_pre_arrival_task_id uuid;
  v_currency text := upper(trim(coalesce(p_currency, 'VND')));
  v_subtotal numeric;
  v_total_amount numeric;
  v_can_discount_checked_in boolean;
  v_prev_snapshot jsonb;
  v_new_snapshot jsonb;
  v_financial_changed boolean;
begin
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'booking not found'; end if;

  if not private.has_location_role(v_booking.location_id, array['owner','admin','location_manager','reception']::text[]) then
    raise exception 'not authorized';
  end if;

  if p_start_at >= p_end_at then raise exception 'invalid booking interval'; end if;
  if p_space_ids is null or array_position(p_space_ids, null) is not null then
    raise exception 'booking requires at least one space';
  end if;

  if p_base_amount is null or not (p_base_amount >= 0 and p_base_amount < 'Infinity'::numeric)
     or p_cleaning_fee is null or not (p_cleaning_fee >= 0 and p_cleaning_fee < 'Infinity'::numeric)
     or p_tax_amount is null or not (p_tax_amount >= 0 and p_tax_amount < 'Infinity'::numeric)
     or p_discount_amount is null or not (p_discount_amount >= 0 and p_discount_amount < 'Infinity'::numeric)
     or p_total_amount is null or not (p_total_amount >= 0 and p_total_amount < 'Infinity'::numeric)
     or p_deposit_amount is null or not (p_deposit_amount >= 0 and p_deposit_amount < 'Infinity'::numeric) then
    raise exception 'booking amounts must be finite non-negative numbers';
  end if;

  if v_currency not in ('VND','USD','EUR','GBP','JPY','THB','SGD','AUD') then
    raise exception 'unsupported currency';
  end if;

  v_subtotal := p_base_amount + p_cleaning_fee + p_tax_amount;
  if p_discount_amount > v_subtotal then
    raise exception 'discount cannot exceed subtotal';
  end if;
  v_total_amount := v_subtotal - p_discount_amount;
  if p_deposit_amount > v_total_amount then
    raise exception 'deposit cannot exceed total amount';
  end if;

  select coalesce(array_agg(distinct s order by s), '{}'::uuid[]) into v_space_ids
  from unnest(p_space_ids) as s;

  if coalesce(cardinality(v_space_ids), 0) = 0 then
    raise exception 'booking requires at least one space';
  end if;
  if p_booking_status <> v_booking.booking_status then
    raise exception 'booking status must be changed through set_booking_status';
  end if;
  if p_payment_status not in ('unpaid','partial','paid','refunded') then raise exception 'invalid payment status'; end if;
  if p_type not in ('overnight','day_use','event','internal','maintenance_block') then raise exception 'invalid booking type'; end if;
  if p_guest_count <= 0 then raise exception 'guest count must be positive'; end if;

  if exists(
    select 1
    from unnest(v_space_ids) s(id)
    left join public.spaces sp on sp.id = s.id and sp.location_id = v_booking.location_id
    where sp.id is null
  ) then
    raise exception 'space does not belong to booking location';
  end if;

  if v_booking.booking_status in ('checked_in','checked_out','cancelled','no_show') and
    v_space_ids is distinct from
    (select array_agg(space_id order by space_id) from public.space_reservations where booking_id = p_booking_id and reservation_kind = 'booking')
  then
    raise exception 'cannot reassign spaces after arrival or closure';
  end if;

  if v_booking.booking_status in ('checked_out','cancelled','no_show') and (
    p_start_at is distinct from v_booking.start_at
    or p_end_at is distinct from v_booking.end_at
    or p_type is distinct from v_booking.type
  ) then
    raise exception 'cannot modify stay dates or type on a closed booking';
  end if;

  v_financial_changed :=
    p_base_amount is distinct from v_booking.base_amount
    or p_cleaning_fee is distinct from v_booking.cleaning_fee
    or p_tax_amount is distinct from v_booking.tax_amount
    or p_discount_amount is distinct from v_booking.discount_amount
    or v_total_amount is distinct from v_booking.total_amount
    or v_currency is distinct from trim(v_booking.currency)
    or p_deposit_amount is distinct from v_booking.deposit_amount
    or p_payment_status is distinct from v_booking.payment_status;

  if v_booking.booking_status in ('checked_out','cancelled','no_show') and v_financial_changed then
    raise exception 'financial fields are locked on closed bookings';
  end if;

  if v_booking.booking_status = 'checked_in' then
    v_can_discount_checked_in := private.has_location_role(
      v_booking.location_id,
      array['owner','admin','location_manager','accountant']::text[]
    );
    if not v_can_discount_checked_in and (
      v_total_amount < v_booking.total_amount
      or p_discount_amount > v_booking.discount_amount
    ) then
      raise exception 'not authorized to discount or reduce price after check-in';
    end if;
  end if;

  v_prev_snapshot := private.booking_financial_snapshot(v_booking);
  v_active := v_booking.booking_status in ('pending','confirmed','checked_in');

  v_reservations_changed :=
    v_space_ids is distinct from
    (select array_agg(space_id order by space_id) from public.space_reservations
      where booking_id = p_booking_id and reservation_kind = 'booking')
    or exists(select 1 from public.space_reservations where booking_id = p_booking_id
      and reservation_kind = 'booking' and (
        during is distinct from tstzrange(p_start_at, p_end_at, '[)')
        or active is distinct from v_active or location_id <> v_booking.location_id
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
      total_amount = v_total_amount,
      currency = v_currency::char(3),
      deposit_amount = p_deposit_amount,
      notes = p_notes,
      special_requests = p_special_requests,
      updated_at = now()
  where id = p_booking_id
  returning * into v_booking;

  if v_reservations_changed then
    foreach v_space_id in array v_space_ids loop
      insert into public.space_reservations(location_id, space_id, booking_id, reservation_kind, during, active)
      values(v_booking.location_id, v_space_id, p_booking_id, 'booking', tstzrange(p_start_at, p_end_at, '[)'), v_active);
    end loop;

    if v_booking.booking_status in ('draft','inquiry','pending','confirmed') then
      select id into v_pre_arrival_task_id
      from public.tasks
      where booking_id = p_booking_id and system_key = 'booking_pre_arrival'
      for update;

      if v_pre_arrival_task_id is not null then
        update public.tasks
        set status = 'todo', completed_at = null, updated_at = now()
        where id = v_pre_arrival_task_id and status = 'completed';

        update public.task_checklist_items
        set completed = false, updated_at = now()
        where task_id = v_pre_arrival_task_id and completed;
      end if;
    end if;
  end if;

  v_new_snapshot := private.booking_financial_snapshot(v_booking);
  perform private.append_activity(
    (select organization_id from public.locations where id = v_booking.location_id),
    v_booking.location_id,
    'booking',
    p_booking_id,
    'BOOKING_UPDATED',
    'Updated booking details',
    case when v_financial_changed then v_prev_snapshot else null end,
    case when v_financial_changed then v_new_snapshot else null end
  );
end;
$$;

create or replace function private.set_booking_status(p_booking_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings%rowtype;
  v_org_id uuid;
  v_active boolean;
begin
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'booking not found'; end if;
  if not private.has_location_role(v_booking.location_id, array['owner','admin','location_manager','reception']::text[]) then
    raise exception 'not authorized';
  end if;
  if p_status not in ('draft','inquiry','pending','confirmed','checked_in','checked_out','cancelled','no_show') then
    raise exception 'invalid booking status';
  end if;
  if not (
    (v_booking.booking_status = 'draft' and p_status in ('inquiry','pending','cancelled')) or
    (v_booking.booking_status = 'inquiry' and p_status in ('pending','confirmed','cancelled')) or
    (v_booking.booking_status = 'pending' and p_status in ('confirmed','cancelled','no_show')) or
    (v_booking.booking_status = 'confirmed' and p_status in ('checked_in','cancelled','no_show')) or
    (v_booking.booking_status = 'checked_in' and p_status = 'checked_out') or
    v_booking.booking_status = p_status
  ) then
    raise exception 'invalid booking status transition: % -> %', v_booking.booking_status, p_status;
  end if;

  v_active := p_status in ('pending','confirmed','checked_in');
  update public.bookings set booking_status = p_status, updated_at = now() where id = p_booking_id;
  update public.space_reservations set active = v_active, updated_at = now()
  where booking_id = p_booking_id and reservation_kind = 'booking';

  select l.organization_id into v_org_id from public.locations l where l.id = v_booking.location_id;
  perform private.append_activity(
    v_org_id,
    v_booking.location_id,
    'booking',
    p_booking_id,
    'BOOKING_STATUS_CHANGED',
    'Booking status changed',
    jsonb_build_object('booking_status', v_booking.booking_status, 'payment_status', v_booking.payment_status),
    jsonb_build_object('booking_status', p_status, 'payment_status', v_booking.payment_status)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Append-only Booking Payments Ledger (public.booking_payments + RPCs)
-- ---------------------------------------------------------------------------

create table if not exists public.booking_payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  location_id uuid not null references public.locations(id) on delete cascade,
  booking_id uuid not null references public.bookings(id) on delete cascade,
  type text not null check (type in ('deposit','payment','refund','adjustment')),
  amount numeric not null check (amount > 0 and amount < 'Infinity'::numeric),
  currency char(3) not null default 'VND',
  method text not null check (method in ('cash','bank_transfer','card','ota','other')),
  reference_no text,
  note text,
  received_at timestamptz not null default now(),
  recorded_by_user_id uuid,
  recorded_by_person_id uuid references public.people(id) on delete set null,
  recorded_by_name text,
  created_at timestamptz not null default now()
);

create index if not exists booking_payments_booking_idx on public.booking_payments(booking_id, received_at desc);
create index if not exists booking_payments_location_idx on public.booking_payments(location_id, received_at desc);
create index if not exists booking_payments_org_idx on public.booking_payments(organization_id, received_at desc);

alter table public.booking_payments enable row level security;
revoke all on table public.booking_payments from public, anon, authenticated;
grant select on table public.booking_payments to authenticated;

drop policy if exists booking_payments_select on public.booking_payments;
create policy booking_payments_select on public.booking_payments
for select to authenticated
using ((select private.has_location_role(
  location_id,
  array['owner','admin','location_manager','reception','accountant']::text[]
)));

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'booking_payments'
  ) then
    alter publication supabase_realtime add table public.booking_payments;
  end if;
exception
  when others then null;
end;
$$;

create or replace function private.record_booking_payment(
  p_booking_id uuid,
  p_type text,
  p_amount numeric,
  p_method text,
  p_reference_no text default null,
  p_note text default null,
  p_received_at timestamptz default now()
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings%rowtype;
  v_org_id uuid;
  v_person_id uuid;
  v_person_name text;
  v_manager_or_accountant boolean;
  v_reception boolean;
  v_id uuid := gen_random_uuid();
  v_has_ledger boolean := false;
  v_net_paid numeric := 0;
  v_net_deposit numeric := 0;
  v_total_refunded numeric := 0;
  v_new_payment_status text;
  v_prev_status text;
  v_prev_deposit numeric;
begin
  if (select auth.uid()) is null then raise exception 'authentication required'; end if;
  if private.must_change_password() then raise exception 'password change required'; end if;

  if p_type not in ('deposit','payment','refund','adjustment') then
    raise exception 'invalid booking payment type';
  end if;
  if p_method not in ('cash','bank_transfer','card','ota','other') then
    raise exception 'invalid payment method';
  end if;
  if p_amount is null or not (p_amount > 0 and p_amount < 'Infinity'::numeric) then
    raise exception 'payment amount must be a positive finite number';
  end if;

  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'booking not found'; end if;

  v_manager_or_accountant := private.has_location_role(
    v_booking.location_id,
    array['owner','admin','location_manager','accountant']::text[]
  );
  v_reception := private.has_location_role(v_booking.location_id, array['reception']::text[]);

  if not (v_manager_or_accountant or v_reception) then
    raise exception 'not authorized to record booking payment';
  end if;

  if not v_manager_or_accountant then
    if p_type in ('refund','adjustment') then
      raise exception 'not authorized to record refund or adjustment';
    end if;
    if v_booking.booking_status in ('checked_out','cancelled','no_show') then
      raise exception 'cannot record payment on closed booking';
    end if;
  end if;

  select l.organization_id into v_org_id from public.locations l where l.id = v_booking.location_id;

  select m.person_id, p.name
    into v_person_id, v_person_name
  from public.organization_memberships m
  left join public.people p on p.id = m.person_id
  where m.organization_id = v_org_id
    and m.user_id = (select auth.uid())
    and m.status = 'active'
  limit 1;

  select
    count(*) > 0,
    coalesce(sum(case when bp.type in ('deposit','payment','adjustment') then bp.amount else -bp.amount end), 0),
    coalesce(sum(case when bp.type = 'deposit' then bp.amount else 0 end), 0),
    coalesce(sum(case when bp.type = 'refund' then bp.amount else 0 end), 0)
    into v_has_ledger, v_net_paid, v_net_deposit, v_total_refunded
  from public.booking_payments bp
  where bp.booking_id = p_booking_id;

  if not v_has_ledger then
    if v_booking.payment_status = 'paid' then
      v_net_paid := v_booking.total_amount;
      v_net_deposit := v_booking.deposit_amount;
    elsif v_booking.payment_status = 'partial' then
      v_net_paid := v_booking.deposit_amount;
      v_net_deposit := v_booking.deposit_amount;
    end if;
  end if;

  if p_type = 'refund' and p_amount > v_net_paid then
    raise exception 'refund exceeds net paid amount';
  end if;

  v_prev_status := v_booking.payment_status;
  v_prev_deposit := v_booking.deposit_amount;

  insert into public.booking_payments(
    id, organization_id, location_id, booking_id, type, amount, currency,
    method, reference_no, note, received_at, recorded_by_user_id, recorded_by_person_id, recorded_by_name
  ) values (
    v_id, v_org_id, v_booking.location_id, p_booking_id, p_type, p_amount, v_booking.currency,
    p_method, nullif(trim(p_reference_no), ''), nullif(trim(p_note), ''), coalesce(p_received_at, now()),
    (select auth.uid()), v_person_id, v_person_name
  );

  if p_type = 'refund' then
    v_net_paid := greatest(0, v_net_paid - p_amount);
    v_total_refunded := v_total_refunded + p_amount;
  else
    v_net_paid := v_net_paid + p_amount;
    if p_type = 'deposit' then
      v_net_deposit := v_net_deposit + p_amount;
    end if;
  end if;

  if v_total_refunded > 0 and v_net_paid <= 0 then
    v_new_payment_status := 'refunded';
  elsif v_net_paid >= v_booking.total_amount and v_booking.total_amount > 0 then
    v_new_payment_status := 'paid';
  elsif v_net_paid > 0 then
    v_new_payment_status := 'partial';
  else
    v_new_payment_status := 'unpaid';
  end if;

  update public.bookings
    set payment_status = v_new_payment_status,
        deposit_amount = least(greatest(v_net_deposit, 0), v_booking.total_amount),
        updated_at = now()
  where id = p_booking_id;

  perform private.append_activity(
    v_org_id,
    v_booking.location_id,
    'booking',
    p_booking_id,
    'PAYMENT_RECORDED',
    'Recorded booking payment (' || p_type || ')',
    jsonb_build_object('payment_status', v_prev_status, 'deposit_amount', v_prev_deposit),
    jsonb_build_object(
      'payment_id', v_id,
      'type', p_type,
      'amount', p_amount,
      'method', p_method,
      'reference_no', nullif(trim(p_reference_no), ''),
      'net_paid', v_net_paid,
      'payment_status', v_new_payment_status
    )
  );
  return v_id;
end;
$$;

create or replace function public.record_booking_payment(
  p_booking_id uuid,
  p_type text,
  p_amount numeric,
  p_method text,
  p_reference_no text default null,
  p_note text default null,
  p_received_at timestamptz default now()
) returns uuid
language sql
security definer
set search_path = ''
as $$
  select private.record_booking_payment(
    p_booking_id, p_type, p_amount, p_method, p_reference_no, p_note, p_received_at
  );
$$;

create or replace function public.read_booking_payments_for_app(
  p_organization_id uuid,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_limit integer default 500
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
  v_allowed boolean;
  v_limit integer := least(greatest(coalesce(p_limit, 500), 1), 5000);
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
  v_allowed := v_roles && array['owner','admin','location_manager','reception','accountant']::text[];
  if not v_allowed then return '[]'::jsonb; end if;

  return coalesce((
    select jsonb_agg(row_payload order by received_at desc, created_at desc, id)
    from (
      select
        bp.received_at,
        bp.created_at,
        bp.id,
        to_jsonb(bp) as row_payload
      from public.booking_payments bp
      where bp.organization_id = p_organization_id
        and (v_is_admin or bp.location_id = any(v_location_ids))
        and bp.received_at >= coalesce(p_from, '-infinity'::timestamptz)
        and bp.received_at <= coalesce(p_to, 'infinity'::timestamptz)
      order by bp.received_at desc, bp.created_at desc, bp.id
      limit v_limit
    ) sub
  ), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Maintenance Issue Cost (set_maintenance_issue_status + set_maintenance_issue_cost)
-- ---------------------------------------------------------------------------

drop function if exists public.set_maintenance_issue_status(uuid,text,text);
drop function if exists private.set_maintenance_issue_status(uuid,text,text);

create or replace function private.set_maintenance_issue_status(
  p_issue_id uuid,
  p_status text,
  p_resolution text default null,
  p_cost numeric default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_location_id uuid;
  v_space_id uuid;
  v_severity text;
  v_assigned_to uuid;
  v_pre_status text;
  v_issue public.maintenance_issues%rowtype;
  v_person_id uuid;
  v_manager boolean;
  v_technician boolean;
  v_accountant boolean;
  v_allowed boolean := false;
  v_remaining_issue_id uuid;
  v_org_id uuid;
  v_new_cost numeric;
begin
  if p_status not in ('reported','triaged','assigned','in_progress','resolved','closed') then
    raise exception 'invalid issue status';
  end if;
  if p_cost is not null and not (p_cost >= 0 and p_cost < 'Infinity'::numeric) then
    raise exception 'maintenance cost must be finite and non-negative';
  end if;

  select location_id, space_id, severity, assigned_to_person_id, status
    into v_location_id, v_space_id, v_severity, v_assigned_to, v_pre_status
  from public.maintenance_issues
  where id = p_issue_id;

  if not found then
    raise exception 'maintenance transition not authorized';
  end if;

  v_person_id := private.current_person_for_location(v_location_id);
  v_manager := private.has_location_role(v_location_id, array['owner','admin','location_manager']::text[]);
  v_accountant := private.has_location_role(v_location_id, array['accountant']::text[]);
  v_technician := private.has_location_role(v_location_id, array['maintenance']::text[])
    and v_assigned_to is not null
    and v_assigned_to = v_person_id;

  if not v_manager and not v_technician then
    raise exception 'maintenance transition not authorized';
  end if;

  if v_space_id is not null and v_severity = 'critical' then
    perform 1 from public.spaces where id = v_space_id for update;
    perform 1 from public.maintenance_issues
    where space_id = v_space_id
      and severity = 'critical'
      and status not in ('resolved','closed')
    order by id
    for update;
  end if;

  select * into v_issue
  from public.maintenance_issues
  where id = p_issue_id
  for update;

  if not found then raise exception 'maintenance transition not authorized'; end if;

  v_technician := private.has_location_role(v_issue.location_id, array['maintenance']::text[])
    and v_issue.assigned_to_person_id is not null
    and v_issue.assigned_to_person_id = v_person_id;

  if not v_manager and not v_technician then
    raise exception 'maintenance transition not authorized';
  end if;
  if v_issue.status = p_status then return; end if;

  if v_issue.status = 'closed' or (v_issue.status = 'resolved' and p_status <> 'closed') then
    raise exception 'terminal maintenance issue cannot be reopened';
  end if;

  if v_manager then
    v_allowed := (v_issue.status = 'reported' and p_status in ('triaged','in_progress','closed'))
      or (v_issue.status = 'triaged' and p_status in ('in_progress','closed'))
      or (v_issue.status = 'assigned' and p_status = 'in_progress')
      or (v_issue.status = 'in_progress' and p_status = 'resolved')
      or (v_issue.status = 'resolved' and p_status = 'closed');
  elsif v_technician then
    v_allowed := (v_issue.status = 'assigned' and p_status = 'in_progress')
      or (v_issue.status = 'in_progress' and p_status = 'resolved');
  end if;

  if not v_allowed then raise exception 'maintenance transition not authorized'; end if;

  if p_cost is not null and p_cost is distinct from v_issue.cost then
    if not (v_manager or v_accountant or (v_technician and p_status = 'resolved')) then
      raise exception 'not authorized to modify maintenance cost';
    end if;
  end if;

  v_new_cost := coalesce(p_cost, v_issue.cost);

  update public.maintenance_issues set
    status = p_status,
    resolution = case when p_status in ('resolved','closed') then coalesce(nullif(trim(p_resolution), ''), resolution) else resolution end,
    cost = v_new_cost,
    resolved_at = case when p_status = 'resolved' then now() else resolved_at end,
    closed_at = case when p_status = 'closed' then now() else closed_at end,
    updated_at = now()
  where id = p_issue_id;

  if p_status in ('resolved','closed') and v_issue.status not in ('resolved','closed') then
    update public.space_reservations
    set active = false, updated_at = now()
    where maintenance_issue_id = p_issue_id and reservation_kind = 'maintenance';

    if v_issue.space_id is not null and v_issue.severity = 'critical' then
      select id into v_remaining_issue_id
      from public.maintenance_issues
      where space_id = v_issue.space_id
        and severity = 'critical'
        and status not in ('resolved','closed')
      order by id
      limit 1;

      if v_remaining_issue_id is not null then
        if v_issue.space_block_restore_active then
          update public.maintenance_issues
          set space_block_restore_active = true
          where id = v_remaining_issue_id;
        end if;
        perform private.reserve_critical_maintenance_gaps(v_issue.space_id, v_remaining_issue_id);
      elsif v_issue.space_block_restore_active and not exists(
        select 1 from public.space_reservations
        where space_id = v_issue.space_id and reservation_kind = 'maintenance' and active
      ) then
        update public.spaces set operational_status = 'active', updated_at = now()
        where id = v_issue.space_id and operational_status = 'maintenance';
      end if;
    end if;
  end if;

  select organization_id into v_org_id from public.locations where id = v_issue.location_id;
  perform private.append_activity(
    v_org_id,
    v_issue.location_id,
    'issue',
    p_issue_id,
    'ISSUE_STATUS_CHANGED',
    'Changed maintenance status to ' || p_status,
    jsonb_build_object('status', v_issue.status, 'cost', v_issue.cost),
    jsonb_build_object('status', p_status, 'cost', v_new_cost, 'resolution', p_resolution)
  );
end;
$$;

create or replace function public.set_maintenance_issue_status(
  p_issue_id uuid,
  p_status text,
  p_resolution text default null,
  p_cost numeric default null
) returns void
language sql
security definer
set search_path = ''
as $$
  select private.set_maintenance_issue_status(p_issue_id, p_status, p_resolution, p_cost);
$$;

create or replace function private.set_maintenance_issue_cost(
  p_issue_id uuid,
  p_cost numeric,
  p_note text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_issue public.maintenance_issues%rowtype;
  v_org_id uuid;
  v_admin_or_accountant boolean;
begin
  if (select auth.uid()) is null then raise exception 'authentication required'; end if;
  if private.must_change_password() then raise exception 'password change required'; end if;
  if p_cost is not null and not (p_cost >= 0 and p_cost < 'Infinity'::numeric) then
    raise exception 'maintenance cost must be finite and non-negative';
  end if;

  select * into v_issue from public.maintenance_issues where id = p_issue_id;
  if not found or not private.has_location_role(
    v_issue.location_id,
    array['owner','admin','location_manager','accountant']::text[]
  ) then
    raise exception 'not authorized to update maintenance cost';
  end if;

  select * into v_issue from public.maintenance_issues where id = p_issue_id for update;
  v_admin_or_accountant := private.has_location_role(
    v_issue.location_id,
    array['owner','admin','accountant']::text[]
  );
  if v_issue.status = 'closed' and not v_admin_or_accountant then
    raise exception 'closed maintenance cost requires owner, admin, or accountant';
  end if;

  update public.maintenance_issues
    set cost = p_cost,
        updated_at = now()
  where id = p_issue_id;

  select organization_id into v_org_id from public.locations where id = v_issue.location_id;
  perform private.append_activity(
    v_org_id,
    v_issue.location_id,
    'issue',
    p_issue_id,
    'ISSUE_COST_UPDATED',
    coalesce(nullif(trim(p_note), ''), 'Updated maintenance repair cost'),
    jsonb_build_object('cost', v_issue.cost),
    jsonb_build_object('cost', p_cost)
  );
end;
$$;

create or replace function public.set_maintenance_issue_cost(
  p_issue_id uuid,
  p_cost numeric,
  p_note text default null
) returns void
language sql
security definer
set search_path = ''
as $$
  select private.set_maintenance_issue_cost(p_issue_id, p_cost, p_note);
$$;

-- ---------------------------------------------------------------------------
-- 4. Asset financial control guard & server-side audit diff trigger
-- ---------------------------------------------------------------------------

create or replace function private.guard_assets_financial_controls()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_finance_mgr boolean;
  v_admin_or_accountant boolean;
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  v_finance_mgr := private.has_location_role(
    new.location_id,
    array['owner','admin','location_manager','accountant']::text[]
  );
  v_admin_or_accountant := private.has_location_role(
    new.location_id,
    array['owner','admin','accountant']::text[]
  );

  if tg_op = 'INSERT' then
    if not v_finance_mgr and (
      new.purchase_price is not null
      or new.purchase_date is not null
      or new.warranty_until is not null
      or nullif(trim(coalesce(new.supplier, '')), '') is not null
      or new.condition in ('lost','disposed')
    ) then
      raise exception 'not authorized to set asset financial or disposal fields';
    end if;
    return new;
  end if;

  if old.condition = 'disposed' then
    if (
      new.purchase_price is distinct from old.purchase_price
      or new.purchase_date is distinct from old.purchase_date
      or new.warranty_until is distinct from old.warranty_until
      or new.supplier is distinct from old.supplier
      or new.condition is distinct from old.condition
    ) and not v_admin_or_accountant then
      raise exception 'disposed asset financial fields are locked';
    end if;
    if new.condition is distinct from old.condition and not private.has_location_role(old.location_id, array['owner','admin']::text[]) then
      raise exception 'disposed asset condition is locked';
    end if;
  end if;

  if not v_finance_mgr and (
    new.purchase_price is distinct from old.purchase_price
    or new.purchase_date is distinct from old.purchase_date
    or new.warranty_until is distinct from old.warranty_until
    or new.supplier is distinct from old.supplier
    or (new.condition in ('lost','disposed') and new.condition is distinct from old.condition)
  ) then
    raise exception 'not authorized to modify asset financial or disposal fields';
  end if;

  return new;
end;
$$;

create or replace function private.audit_asset_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id uuid;
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  select organization_id into v_org_id from public.locations where id = new.location_id;
  if v_org_id is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    perform private.append_activity(
      v_org_id,
      new.location_id,
      'asset',
      new.id,
      'ASSET_CREATED',
      'Asset registered: ' || new.name,
      null,
      jsonb_build_object(
        'code', new.code,
        'condition', new.condition,
        'purchase_price', new.purchase_price,
        'purchase_date', new.purchase_date,
        'supplier', new.supplier
      )
    );
  elsif (
    old.condition is distinct from new.condition
    or old.purchase_price is distinct from new.purchase_price
    or old.purchase_date is distinct from new.purchase_date
    or old.supplier is distinct from new.supplier
    or old.space_id is distinct from new.space_id
  ) then
    perform private.append_activity(
      v_org_id,
      new.location_id,
      'asset',
      new.id,
      'ASSET_UPDATED',
      'Asset updated: ' || new.name,
      jsonb_build_object(
        'condition', old.condition,
        'purchase_price', old.purchase_price,
        'purchase_date', old.purchase_date,
        'supplier', old.supplier,
        'space_id', old.space_id
      ),
      jsonb_build_object(
        'condition', new.condition,
        'purchase_price', new.purchase_price,
        'purchase_date', new.purchase_date,
        'supplier', new.supplier,
        'space_id', new.space_id
      )
    );
  end if;

  return new;
end;
$$;

drop trigger if exists assets_financial_control_guard on public.assets;
create trigger assets_financial_control_guard
before insert or update on public.assets
for each row execute function private.guard_assets_financial_controls();

drop trigger if exists assets_audit_trail on public.assets;
create trigger assets_audit_trail
after insert or update on public.assets
for each row execute function private.audit_asset_mutation();

-- ---------------------------------------------------------------------------
-- 5. Inventory accounting controls (stock_locations & base_unit lock + reason/audit)
-- ---------------------------------------------------------------------------

create or replace function private.block_deactivate_stock_location_with_stock()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.active = true and new.active = false then
    if exists (
      select 1 from public.stock_balances sb
      where sb.stock_location_id = old.id and sb.quantity > 0
    ) then
      raise exception 'cannot deactivate stock location with remaining balance';
    end if;
  end if;
  return new;
end;
$$;

create or replace function private.lock_inventory_item_base_unit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.base_unit is distinct from old.base_unit then
    if exists (
      select 1 from public.stock_movements sm
      where sm.inventory_item_id = old.id
    ) then
      raise exception 'cannot change base_unit after stock movements exist';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists stock_locations_block_deactivate_with_stock on public.stock_locations;
create trigger stock_locations_block_deactivate_with_stock
before update on public.stock_locations
for each row execute function private.block_deactivate_stock_location_with_stock();

drop trigger if exists inventory_items_lock_base_unit on public.inventory_items;
create trigger inventory_items_lock_base_unit
before update on public.inventory_items
for each row execute function private.lock_inventory_item_base_unit();

create or replace function private.record_stock_movement(
  p_location_id uuid,
  p_inventory_item_id uuid,
  p_type text,
  p_quantity numeric,
  p_unit text,
  p_from_stock_location_id uuid default null,
  p_to_stock_location_id uuid default null,
  p_reason text default null,
  p_note text default null,
  p_booking_id uuid default null,
  p_task_id uuid default null,
  p_space_id uuid default null,
  p_maintenance_issue_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
  v_from numeric;
  v_to_before numeric;
  v_from_after numeric;
  v_to_after numeric;
  v_org_id uuid;
  v_person_id uuid;
  v_is_stock_manager boolean;
  v_is_operational_consumer boolean;
  v_base_unit text;
  v_item_active boolean;
  v_category_active boolean;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if p_type not in ('stock_in','stock_out','transfer','consumption','adjustment_in','adjustment_out','damaged','lost') then
    raise exception 'invalid movement type';
  end if;

  v_is_stock_manager := private.has_location_role(
    p_location_id,
    array['owner','admin','location_manager']::text[]
  );
  v_is_operational_consumer := private.has_location_role(
    p_location_id,
    array['reception','housekeeping','maintenance']::text[]
  );

  if p_type = 'consumption' then
    if not (v_is_stock_manager or v_is_operational_consumer) then
      raise exception 'not authorized to consume stock';
    end if;
  elsif not v_is_stock_manager then
    raise exception 'not authorized for stock movement type %', p_type;
  end if;

  if p_type in ('adjustment_in','adjustment_out','damaged','lost') and v_reason is null then
    raise exception 'reason is required for adjustment, damaged, or lost stock movements';
  end if;

  if p_type in ('stock_in','adjustment_in') and p_from_stock_location_id is not null then
    raise exception 'incoming movement cannot have source';
  end if;
  if p_type in ('stock_out','consumption','adjustment_out','damaged','lost') and p_to_stock_location_id is not null then
    raise exception 'outgoing movement cannot have destination';
  end if;
  if p_quantity is null or not (p_quantity > 0 and p_quantity < 'Infinity'::numeric) then
    raise exception 'quantity must be positive';
  end if;
  if p_type = 'transfer' and (
    p_from_stock_location_id is null
    or p_to_stock_location_id is null
    or p_from_stock_location_id = p_to_stock_location_id
  ) then
    raise exception 'transfer requires distinct source and destination';
  end if;
  if p_type in ('stock_out','consumption','adjustment_out','damaged','lost') and p_from_stock_location_id is null then
    raise exception 'source stock location required';
  end if;
  if p_type in ('stock_in','adjustment_in') and p_to_stock_location_id is null then
    raise exception 'destination stock location required';
  end if;

  select l.organization_id into v_org_id
  from public.locations l
  where l.id = p_location_id;
  if v_org_id is null then raise exception 'location not found'; end if;

  if p_from_stock_location_id is not null and not exists(
    select 1 from public.stock_locations
    where id = p_from_stock_location_id and location_id = p_location_id and active
  ) then
    raise exception 'invalid source stock location';
  end if;
  if p_to_stock_location_id is not null and not exists(
    select 1 from public.stock_locations
    where id = p_to_stock_location_id and location_id = p_location_id and active
  ) then
    raise exception 'invalid destination stock location';
  end if;

  select i.base_unit, i.active, c.active
    into v_base_unit, v_item_active, v_category_active
  from public.inventory_items i
  join public.inventory_categories c on c.id = i.category_id
  where i.id = p_inventory_item_id and i.organization_id = v_org_id;

  if v_base_unit is null then
    raise exception 'inventory item not available to location organization';
  end if;
  if not v_item_active or not v_category_active then
    raise exception 'inventory item is inactive';
  end if;
  if nullif(trim(coalesce(p_unit, '')), '') is distinct from v_base_unit then
    raise exception 'movement unit must match inventory item base unit';
  end if;

  if p_booking_id is not null and not exists(
    select 1 from public.bookings where id = p_booking_id and location_id = p_location_id
  ) then raise exception 'booking reference does not belong to location'; end if;
  if p_task_id is not null and not exists(
    select 1 from public.tasks where id = p_task_id and location_id = p_location_id
  ) then raise exception 'task reference does not belong to location'; end if;
  if p_space_id is not null and not exists(
    select 1 from public.spaces where id = p_space_id and location_id = p_location_id
  ) then raise exception 'space reference does not belong to location'; end if;
  if p_maintenance_issue_id is not null and not exists(
    select 1 from public.maintenance_issues where id = p_maintenance_issue_id and location_id = p_location_id
  ) then raise exception 'maintenance issue reference does not belong to location'; end if;

  if p_from_stock_location_id is not null then
    insert into public.stock_balances(inventory_item_id, stock_location_id, quantity)
    values(p_inventory_item_id, p_from_stock_location_id, 0)
    on conflict do nothing;
  end if;
  if p_to_stock_location_id is not null then
    insert into public.stock_balances(inventory_item_id, stock_location_id, quantity)
    values(p_inventory_item_id, p_to_stock_location_id, 0)
    on conflict do nothing;
  end if;

  perform 1
  from public.stock_balances
  where inventory_item_id = p_inventory_item_id
    and stock_location_id in (p_from_stock_location_id, p_to_stock_location_id)
  order by stock_location_id
  for update;

  if p_from_stock_location_id is not null then
    select quantity into v_from
    from public.stock_balances
    where inventory_item_id = p_inventory_item_id
      and stock_location_id = p_from_stock_location_id;

    if v_from < p_quantity then raise exception 'insufficient stock'; end if;
    update public.stock_balances
      set quantity = quantity - p_quantity, updated_at = now()
    where inventory_item_id = p_inventory_item_id
      and stock_location_id = p_from_stock_location_id
    returning quantity into v_from_after;
  end if;

  if p_to_stock_location_id is not null then
    select quantity into v_to_before
    from public.stock_balances
    where inventory_item_id = p_inventory_item_id
      and stock_location_id = p_to_stock_location_id;

    update public.stock_balances
      set quantity = quantity + p_quantity, updated_at = now()
    where inventory_item_id = p_inventory_item_id
      and stock_location_id = p_to_stock_location_id
    returning quantity into v_to_after;
  end if;

  select m.person_id into v_person_id
  from public.organization_memberships m
  where m.organization_id = v_org_id
    and m.user_id = (select auth.uid())
    and m.status = 'active'
  limit 1;

  insert into public.stock_movements(
    id, location_id, inventory_item_id, type, from_stock_location_id, to_stock_location_id,
    quantity, unit, reason, note, booking_id, task_id, space_id, maintenance_issue_id, performed_by_person_id
  ) values (
    v_id, p_location_id, p_inventory_item_id, p_type, p_from_stock_location_id, p_to_stock_location_id,
    p_quantity, v_base_unit, v_reason, p_note, p_booking_id, p_task_id, p_space_id, p_maintenance_issue_id, v_person_id
  );

  perform private.append_activity(
    v_org_id,
    p_location_id,
    'inventory',
    p_inventory_item_id,
    'STOCK_MOVEMENT_' || upper(p_type),
    'Stock movement recorded (' || p_type || ')',
    jsonb_build_object('from_quantity', v_from, 'to_quantity', v_to_before),
    jsonb_build_object(
      'movement_id', v_id,
      'type', p_type,
      'quantity', p_quantity,
      'unit', v_base_unit,
      'reason', v_reason,
      'from_stock_location_id', p_from_stock_location_id,
      'to_stock_location_id', p_to_stock_location_id,
      'from_quantity', v_from_after,
      'to_quantity', v_to_after
    )
  );
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Populate actor_name on remaining trusted Task & Maintenance RPCs
-- ---------------------------------------------------------------------------

create or replace function private.create_task_with_checklist(
  p_location_id uuid, p_space_id uuid, p_booking_id uuid, p_asset_id uuid, p_maintenance_issue_id uuid,
  p_title text, p_description text, p_type text, p_priority text, p_assigned_to_person_id uuid,
  p_due_at timestamptz, p_status text, p_checklist jsonb default '[]'::jsonb
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
  v_item jsonb;
  v_order integer := 0;
  v_org_id uuid;
  v_person_id uuid;
  v_manager boolean;
begin
  v_manager := private.is_task_manager(p_location_id);
  v_person_id := private.current_person_for_location(p_location_id);
  if not v_manager then
    if not private.has_location_role(p_location_id, array['reception']::text[]) then raise exception 'not authorized to create task'; end if;
    if p_type <> 'guest_service' then raise exception 'reception may create guest-service tasks only'; end if;
    if v_person_id is null or p_assigned_to_person_id is distinct from v_person_id then raise exception 'reception-created task must be assigned to caller'; end if;
    if p_status <> 'todo' then raise exception 'reception-created task must start as todo'; end if;
  end if;
  if p_status = 'completed' then raise exception 'task completion must use complete_task_with_operations'; end if;
  if jsonb_typeof(coalesce(p_checklist, '[]'::jsonb)) <> 'array' then raise exception 'checklist must be an array'; end if;
  perform private.validate_task_refs(p_location_id, p_space_id, p_booking_id, p_asset_id, p_maintenance_issue_id, p_assigned_to_person_id);

  insert into public.tasks(id, location_id, space_id, booking_id, asset_id, maintenance_issue_id, title, description, type, priority, assigned_to_person_id, due_at, status)
  values(v_id, p_location_id, p_space_id, p_booking_id, p_asset_id, p_maintenance_issue_id, trim(p_title), nullif(trim(p_description), ''), p_type, p_priority, p_assigned_to_person_id, p_due_at, p_status);

  for v_item in select value from jsonb_array_elements(coalesce(p_checklist, '[]'::jsonb)) loop
    if nullif(trim(v_item->>'text'), '') is null then raise exception 'checklist item text is required'; end if;
    insert into public.task_checklist_items(task_id, text, completed, sort_order)
    values(v_id, trim(v_item->>'text'), coalesce((v_item->>'completed')::boolean, false), v_order);
    v_order := v_order + 1;
  end loop;

  select organization_id into v_org_id from public.locations where id = p_location_id;
  perform private.append_activity(v_org_id, p_location_id, 'task', v_id, 'TASK_CREATED', 'Task created');
  return v_id;
end;
$$;

create or replace function private.update_task_core(
  p_task_id uuid, p_space_id uuid, p_booking_id uuid, p_asset_id uuid, p_maintenance_issue_id uuid,
  p_title text, p_description text, p_type text, p_priority text, p_assigned_to_person_id uuid,
  p_due_at timestamptz, p_status text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks%rowtype;
  v_org_id uuid;
  v_manager boolean;
  v_worker boolean;
  v_booking_status text;
begin
  select * into v_task from public.tasks where id = p_task_id for update;
  if not found then raise exception 'task not found'; end if;
  v_manager := private.is_task_manager(v_task.location_id);
  v_worker := private.can_work_task(p_task_id);
  if not v_manager and not v_worker then raise exception 'not authorized to update task'; end if;
  if v_task.status in ('completed','cancelled') then raise exception 'terminal task cannot be edited'; end if;
  if p_status = 'completed' then raise exception 'task completion must use complete_task_with_operations'; end if;

  if v_task.system_key is not null and (
    p_space_id is distinct from v_task.space_id or p_booking_id is distinct from v_task.booking_id or
    p_asset_id is distinct from v_task.asset_id or p_maintenance_issue_id is distinct from v_task.maintenance_issue_id or
    p_type is distinct from v_task.type
  ) then
    raise exception 'generated task linkage and type are immutable';
  end if;

  if v_task.system_key = 'booking_post_checkout' then
    if p_status = 'cancelled' then raise exception 'booking turnover task cannot be cancelled'; end if;
    select booking_status into v_booking_status from public.bookings where id = v_task.booking_id;
    if v_booking_status is distinct from 'checked_out' and p_status <> 'blocked' then
      raise exception 'booking turnover task remains blocked until checkout';
    end if;
  end if;

  if v_task.system_key = 'booking_pre_arrival' and p_status = 'cancelled' then
    select booking_status into v_booking_status from public.bookings where id = v_task.booking_id;
    if v_booking_status not in ('cancelled','no_show') then
      raise exception 'booking pre-arrival task cannot be cancelled while booking is active';
    end if;
  end if;

  if not v_manager then
    if p_space_id is distinct from v_task.space_id or p_booking_id is distinct from v_task.booking_id or
       p_asset_id is distinct from v_task.asset_id or p_maintenance_issue_id is distinct from v_task.maintenance_issue_id or
       trim(p_title) is distinct from v_task.title or nullif(trim(p_description), '') is distinct from v_task.description or
       p_type is distinct from v_task.type or p_priority is distinct from v_task.priority or
       p_assigned_to_person_id is distinct from v_task.assigned_to_person_id or p_due_at is distinct from v_task.due_at
    then
      raise exception 'assigned worker may update task work state only';
    end if;
    if p_status not in ('todo','in_progress','blocked') then
      raise exception 'assigned worker may not administer task lifecycle';
    end if;
  end if;

  perform private.validate_task_refs(v_task.location_id, p_space_id, p_booking_id, p_asset_id, p_maintenance_issue_id, p_assigned_to_person_id);

  update public.tasks set
    space_id = p_space_id,
    booking_id = p_booking_id,
    asset_id = p_asset_id,
    maintenance_issue_id = p_maintenance_issue_id,
    title = trim(p_title),
    description = nullif(trim(p_description), ''),
    type = p_type,
    priority = p_priority,
    assigned_to_person_id = p_assigned_to_person_id,
    due_at = p_due_at,
    status = p_status,
    updated_at = now()
  where id = p_task_id;

  select organization_id into v_org_id from public.locations where id = v_task.location_id;
  perform private.append_activity(v_org_id, v_task.location_id, 'task', p_task_id, 'TASK_UPDATED', 'Task updated');
end;
$$;

create or replace function private.create_maintenance_issue(
  p_location_id uuid, p_space_id uuid, p_asset_id uuid, p_reported_by_label text,
  p_assigned_to_person_id uuid, p_severity text, p_description text, p_images text[] default '{}'
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
  v_task_id uuid := gen_random_uuid();
  v_person_id uuid;
  v_org_id uuid;
  v_manager boolean;
  v_maintenance boolean;
  v_initial_status text;
  v_space_status text;
  v_restore_active boolean := false;
begin
  if not private.has_location_role(p_location_id, array['owner','admin','location_manager','reception','housekeeping','maintenance','security']::text[]) then
    raise exception 'not authorized to report maintenance issue';
  end if;
  if p_severity not in ('low','normal','high','critical') then
    raise exception 'invalid severity';
  end if;
  if p_space_id is not null and not exists(select 1 from public.spaces where id = p_space_id and location_id = p_location_id) then
    raise exception 'space does not belong to location';
  end if;
  if p_asset_id is not null and not exists(select 1 from public.assets where id = p_asset_id and location_id = p_location_id) then
    raise exception 'asset does not belong to location';
  end if;
  select organization_id into v_org_id from public.locations where id = p_location_id;
  if v_org_id is null then raise exception 'location not found'; end if;

  v_person_id := private.current_person_for_location(p_location_id);
  v_manager := private.has_location_role(p_location_id, array['owner','admin','location_manager']::text[]);
  v_maintenance := private.has_location_role(p_location_id, array['maintenance']::text[]);

  if p_assigned_to_person_id is not null then
    if not private.person_is_assignable_at_location(
      p_location_id,
      p_assigned_to_person_id,
      array['maintenance','owner','admin','location_manager']::text[]
    ) then
      raise exception 'maintenance assignee is not active at location';
    end if;
    if not v_manager and (not v_maintenance or p_assigned_to_person_id is distinct from v_person_id) then
      raise exception 'report-only role may not assign maintenance';
    end if;
  end if;

  if p_severity = 'critical' and p_space_id is not null then
    select operational_status into v_space_status
    from public.spaces where id = p_space_id for update;
    v_restore_active := v_space_status = 'active';
  end if;

  v_initial_status := case when p_assigned_to_person_id is null then 'reported' else 'assigned' end;
  insert into public.maintenance_issues(
    id, location_id, space_id, asset_id, reported_by_person_id, reported_by_label,
    assigned_to_person_id, severity, description, images, status, space_block_restore_active
  ) values (
    v_id, p_location_id, p_space_id, p_asset_id, v_person_id, nullif(trim(p_reported_by_label), ''),
    p_assigned_to_person_id, p_severity, p_description, coalesce(p_images, '{}'), v_initial_status, v_restore_active
  );

  if p_severity = 'critical' and p_space_id is not null then
    perform private.reserve_critical_maintenance_gaps(p_space_id, v_id);
    update public.spaces
      set operational_status = 'maintenance', updated_at = now()
    where id = p_space_id and operational_status = 'active';
  end if;

  insert into public.tasks(id, location_id, space_id, asset_id, maintenance_issue_id, title, description, type, priority, assigned_to_person_id, due_at, status)
  values(
    v_task_id, p_location_id, p_space_id, p_asset_id, v_id,
    'Khắc phục sự cố: ' || left(p_description, 40), p_description, 'maintenance',
    case p_severity when 'critical' then 'urgent' when 'high' then 'high' else 'normal' end,
    p_assigned_to_person_id, now() + interval '1 day', 'todo'
  );
  insert into public.task_checklist_items(task_id, text, completed, sort_order)
  values(v_task_id, 'Chẩn đoán sự cố & tiến hành sửa chữa', false, 0);

  perform private.append_activity(v_org_id, p_location_id, 'task', v_task_id, 'TASK_CREATED', 'Task created');
  perform private.append_activity(v_org_id, p_location_id, 'issue', v_id, 'ISSUE_REPORTED', 'Maintenance issue reported');
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Restore accountant financial read scope across RPCs & activity_logs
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

create or replace function private.read_assets_for_app(p_organization_id uuid)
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
  v_operational boolean;
begin
  if private.must_change_password() then return '[]'::jsonb; end if;

  select m.roles,
         coalesce(array(
           select ml.location_id from public.membership_locations ml
           where ml.membership_id = m.id order by ml.location_id
         ), '{}'::uuid[])
    into v_roles, v_location_ids
  from public.organization_memberships m
  where m.organization_id = p_organization_id
    and m.user_id = (select auth.uid())
    and m.status = 'active'
  limit 1;

  if v_roles is null then return '[]'::jsonb; end if;
  v_is_admin := v_roles && array['owner','admin']::text[];
  v_full := v_roles && array['owner','admin','location_manager','maintenance','accountant']::text[];
  v_operational := v_roles && array['reception','housekeeping','security']::text[];
  if not (v_full or v_operational) then return '[]'::jsonb; end if;

  return coalesce((
    select jsonb_agg(
      (case when v_full then to_jsonb(a)
       else to_jsonb(a) || jsonb_build_object(
         'purchase_date', null,
         'purchase_price', null,
         'warranty_until', null,
         'supplier', null,
         'notes', null
       ) end)
       || jsonb_build_object(
         'organization_id', l.organization_id,
         'read_scope', case when v_full then 'full' else 'operational' end
       )
       order by a.name, a.id
    )
    from public.assets a
    join public.locations l on l.id = a.location_id
    where l.organization_id = p_organization_id
      and (v_is_admin or a.location_id = any(v_location_ids))
  ), '[]'::jsonb);
end;
$$;

create or replace function private.read_maintenance_for_app(p_organization_id uuid)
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
  v_operational boolean;
begin
  if private.must_change_password() then return '[]'::jsonb; end if;

  select m.roles,
         coalesce(array(
           select ml.location_id from public.membership_locations ml
           where ml.membership_id = m.id order by ml.location_id
         ), '{}'::uuid[])
    into v_roles, v_location_ids
  from public.organization_memberships m
  where m.organization_id = p_organization_id
    and m.user_id = (select auth.uid())
    and m.status = 'active'
  limit 1;

  if v_roles is null then return '[]'::jsonb; end if;
  v_is_admin := v_roles && array['owner','admin']::text[];
  v_full := v_roles && array['owner','admin','location_manager','maintenance','accountant']::text[];
  v_operational := v_roles && array['reception','housekeeping','security']::text[];
  if not (v_full or v_operational) then return '[]'::jsonb; end if;

  return coalesce((
    select jsonb_agg(
      (case when v_full then to_jsonb(mi)
       else to_jsonb(mi) || jsonb_build_object('cost', null) end)
      || jsonb_build_object(
        'organization_id', l.organization_id,
        'read_scope', case when v_full then 'full' else 'operational' end
      )
      order by mi.reported_at desc, mi.id
    )
    from public.maintenance_issues mi
    join public.locations l on l.id = mi.location_id
    where l.organization_id = p_organization_id
      and (v_is_admin or mi.location_id = any(v_location_ids))
  ), '[]'::jsonb);
end;
$$;

create or replace function private.read_stock_movements_for_app(p_organization_id uuid)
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
begin
  if private.must_change_password() then return '[]'::jsonb; end if;

  select m.roles,
         coalesce(array(
           select ml.location_id from public.membership_locations ml
           where ml.membership_id = m.id order by ml.location_id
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
    select jsonb_agg(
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
      )
      order by sm.created_at desc, sm.id
    )
    from public.stock_movements sm
    join public.locations l on l.id = sm.location_id
    left join public.people performer on performer.id = sm.performed_by_person_id
    where l.organization_id = p_organization_id
      and (v_is_admin or sm.location_id = any(v_location_ids))
  ), '[]'::jsonb);
end;
$$;

create or replace function public.read_stock_movements_recent_for_app(
  p_organization_id uuid,
  p_limit integer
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
    select jsonb_agg(recent.payload order by recent.created_at desc, recent.id)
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
      order by sm.created_at desc, sm.id
      limit v_limit
    ) as recent
  ), '[]'::jsonb);
end;
$$;

alter policy activity_logs_select on public.activity_logs
using (
  (select private.is_org_admin(organization_id))
  or (
    location_id is not null
    and (select private.has_location_role(location_id, array['location_manager','accountant']::text[]))
  )
);

-- ---------------------------------------------------------------------------
-- 8. Explicit grants & revokes for new & replaced functions
-- ---------------------------------------------------------------------------

revoke all on function private.booking_financial_snapshot(public.bookings) from public, anon, authenticated;
revoke all on function private.record_booking_payment(uuid,text,numeric,text,text,text,timestamptz) from public, anon, authenticated;
revoke all on function private.set_maintenance_issue_status(uuid,text,text,numeric) from public, anon, authenticated;
revoke all on function private.set_maintenance_issue_cost(uuid,numeric,text) from public, anon, authenticated;
revoke all on function private.guard_assets_financial_controls() from public, anon, authenticated;
revoke all on function private.audit_asset_mutation() from public, anon, authenticated;
revoke all on function private.block_deactivate_stock_location_with_stock() from public, anon, authenticated;
revoke all on function private.lock_inventory_item_base_unit() from public, anon, authenticated;
revoke all on function private.create_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric) from public, anon, authenticated;
revoke all on function private.update_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric,text,text) from public, anon, authenticated;
revoke all on function private.set_booking_status(uuid,text) from public, anon, authenticated;
revoke all on function private.record_stock_movement(uuid,uuid,text,numeric,text,uuid,uuid,text,text,uuid,uuid,uuid,uuid) from public, anon, authenticated;
revoke all on function private.create_task_with_checklist(uuid,uuid,uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,text,jsonb) from public, anon, authenticated;
revoke all on function private.update_task_core(uuid,uuid,uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,text) from public, anon, authenticated;
revoke all on function private.create_maintenance_issue(uuid,uuid,uuid,text,uuid,text,text,text[]) from public, anon, authenticated;

revoke all on function public.record_booking_payment(uuid,text,numeric,text,text,text,timestamptz) from public, anon;
grant execute on function public.record_booking_payment(uuid,text,numeric,text,text,text,timestamptz) to authenticated;

revoke all on function public.read_booking_payments_for_app(uuid,timestamptz,timestamptz,integer) from public, anon;
grant execute on function public.read_booking_payments_for_app(uuid,timestamptz,timestamptz,integer) to authenticated;

revoke all on function public.set_maintenance_issue_status(uuid,text,text,numeric) from public, anon;
grant execute on function public.set_maintenance_issue_status(uuid,text,text,numeric) to authenticated;

revoke all on function public.set_maintenance_issue_cost(uuid,numeric,text) from public, anon;
grant execute on function public.set_maintenance_issue_cost(uuid,numeric,text) to authenticated;
