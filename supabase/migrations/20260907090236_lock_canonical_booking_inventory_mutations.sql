alter function public.create_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric) set schema private;
alter function private.create_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric) security definer;
alter function private.create_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric) set search_path = '';

alter function public.update_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric,text,text) set schema private;
alter function private.update_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric,text,text) security definer;
alter function private.update_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric,text,text) set search_path = '';

alter function public.set_booking_status(uuid,text) set schema private;
alter function private.set_booking_status(uuid,text) security definer;
alter function private.set_booking_status(uuid,text) set search_path = '';

alter function public.record_stock_movement(uuid,uuid,text,numeric,text,uuid,uuid,text,text,uuid,uuid,uuid,uuid) set schema private;
alter function private.record_stock_movement(uuid,uuid,text,numeric,text,uuid,uuid,text,text,uuid,uuid,uuid,uuid) security definer;
alter function private.record_stock_movement(uuid,uuid,text,numeric,text,uuid,uuid,text,text,uuid,uuid,uuid,uuid) set search_path = '';

create function public.create_booking_with_spaces(
  p_location_id uuid, p_space_ids uuid[], p_customer_name text, p_start_at timestamptz, p_end_at timestamptz,
  p_type text default 'overnight', p_guest_count integer default 1, p_customer_email text default null,
  p_customer_phone text default null, p_source text default null, p_notes text default null,
  p_special_requests text default null, p_base_amount numeric default 0, p_cleaning_fee numeric default 0,
  p_tax_amount numeric default 0, p_discount_amount numeric default 0, p_total_amount numeric default 0,
  p_currency text default 'VND', p_deposit_amount numeric default 0
) returns uuid language sql security invoker set search_path = '' as $$
  select private.create_booking_with_spaces(p_location_id,p_space_ids,p_customer_name,p_start_at,p_end_at,p_type,p_guest_count,p_customer_email,p_customer_phone,p_source,p_notes,p_special_requests,p_base_amount,p_cleaning_fee,p_tax_amount,p_discount_amount,p_total_amount,p_currency,p_deposit_amount);
$$;

create function public.update_booking_with_spaces(
  p_booking_id uuid, p_space_ids uuid[], p_customer_name text, p_start_at timestamptz, p_end_at timestamptz,
  p_type text, p_guest_count integer, p_customer_email text default null, p_customer_phone text default null,
  p_customer_identification text default null, p_source text default null, p_booking_status text default 'pending',
  p_payment_status text default 'unpaid', p_base_amount numeric default 0, p_cleaning_fee numeric default 0,
  p_tax_amount numeric default 0, p_discount_amount numeric default 0, p_total_amount numeric default 0,
  p_currency text default 'VND', p_deposit_amount numeric default 0, p_notes text default null,
  p_special_requests text default null
) returns void language sql security invoker set search_path = '' as $$
  select private.update_booking_with_spaces(p_booking_id,p_space_ids,p_customer_name,p_start_at,p_end_at,p_type,p_guest_count,p_customer_email,p_customer_phone,p_customer_identification,p_source,p_booking_status,p_payment_status,p_base_amount,p_cleaning_fee,p_tax_amount,p_discount_amount,p_total_amount,p_currency,p_deposit_amount,p_notes,p_special_requests);
$$;

create function public.set_booking_status(p_booking_id uuid,p_status text)
returns void language sql security invoker set search_path = '' as $$
  select private.set_booking_status(p_booking_id,p_status);
$$;

create function public.record_stock_movement(
  p_location_id uuid,p_inventory_item_id uuid,p_type text,p_quantity numeric,p_unit text,
  p_from_stock_location_id uuid default null,p_to_stock_location_id uuid default null,p_reason text default null,p_note text default null,
  p_booking_id uuid default null,p_task_id uuid default null,p_space_id uuid default null,p_maintenance_issue_id uuid default null
) returns uuid language sql security invoker set search_path = '' as $$
  select private.record_stock_movement(p_location_id,p_inventory_item_id,p_type,p_quantity,p_unit,p_from_stock_location_id,p_to_stock_location_id,p_reason,p_note,p_booking_id,p_task_id,p_space_id,p_maintenance_issue_id);
$$;

revoke all on function private.create_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric) from public, anon;
revoke all on function private.update_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric,text,text) from public, anon;
revoke all on function private.set_booking_status(uuid,text) from public, anon;
revoke all on function private.record_stock_movement(uuid,uuid,text,numeric,text,uuid,uuid,text,text,uuid,uuid,uuid,uuid) from public, anon;
grant execute on function private.create_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric) to authenticated;
grant execute on function private.update_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric,text,text) to authenticated;
grant execute on function private.set_booking_status(uuid,text) to authenticated;
grant execute on function private.record_stock_movement(uuid,uuid,text,numeric,text,uuid,uuid,text,text,uuid,uuid,uuid,uuid) to authenticated;

revoke all on public.bookings from authenticated;
revoke all on public.space_reservations from authenticated;
revoke all on public.stock_balances from authenticated;
revoke all on public.stock_movements from authenticated;
grant select on public.bookings, public.space_reservations, public.stock_balances, public.stock_movements to authenticated;

drop policy if exists bookings_rpc_insert on public.bookings;
drop policy if exists bookings_rpc_update on public.bookings;
drop policy if exists reservations_rpc_insert on public.space_reservations;
drop policy if exists reservations_rpc_update on public.space_reservations;
drop policy if exists reservations_rpc_delete on public.space_reservations;
drop policy if exists balances_rpc_insert on public.stock_balances;
drop policy if exists balances_rpc_update on public.stock_balances;
drop policy if exists movements_rpc_insert on public.stock_movements;

revoke all on function public.create_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric) from public, anon;
revoke all on function public.update_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric,text,text) from public, anon;
revoke all on function public.set_booking_status(uuid,text) from public, anon;
revoke all on function public.record_stock_movement(uuid,uuid,text,numeric,text,uuid,uuid,text,text,uuid,uuid,uuid,uuid) from public, anon;
grant execute on function public.create_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric) to authenticated;
grant execute on function public.update_booking_with_spaces(uuid,uuid[],text,timestamptz,timestamptz,text,integer,text,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric,text,numeric,text,text) to authenticated;
grant execute on function public.set_booking_status(uuid,text) to authenticated;
grant execute on function public.record_stock_movement(uuid,uuid,text,numeric,text,uuid,uuid,text,text,uuid,uuid,uuid,uuid) to authenticated;
