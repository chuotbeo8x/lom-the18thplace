-- Duplicate protection for retried staff saves.
--
-- When the network drops after the server has already saved a payment, a stock
-- movement, a task or a maintenance issue, the app shows an error and staff press
-- Save again. Without a key the second press writes a second row.
--
-- One shared mechanism covers all four saves:
--   * The app sends p_client_request_id: a key that stays the same while staff
--     resend the same form, and changes when the form content changes or after a
--     save succeeds.
--   * private.client_requests remembers (user, action, key) -> saved row id.
--   * The public RPC returns the remembered id instead of saving again.
--   * A transaction-scoped advisory lock on the key makes two parallel sends of the
--     same key wait for each other, so the second one sees the first one's row.
--
-- The new parameter is optional and comes last, so existing positional and named
-- calls keep working. The old signatures are dropped so PostgREST never sees two
-- overloads for the same named call.

create table if not exists private.client_requests (
  user_id uuid not null,
  action text not null,
  request_key text not null,
  result_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, action, request_key)
);

create index if not exists client_requests_created_idx on private.client_requests(created_at);

alter table private.client_requests enable row level security;
revoke all on table private.client_requests from public, anon, authenticated;

-- Returns the row id already saved for this key, or null when the caller should save.
-- Takes the key's advisory lock first; the lock is held until the transaction ends.
create or replace function private.client_request_existing(p_action text, p_request_key text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := nullif(trim(p_request_key), '');
  v_user uuid := (select auth.uid());
  v_id uuid;
begin
  if v_key is null then return null; end if;
  if v_user is null then raise exception 'authentication required'; end if;
  if length(v_key) > 200 then raise exception 'invalid client request id'; end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user::text || '|' || p_action || '|' || v_key, 0));

  select cr.result_id into v_id
  from private.client_requests cr
  where cr.user_id = v_user and cr.action = p_action and cr.request_key = v_key;

  return v_id;
end;
$$;

-- Remembers the saved row id for this key and drops keys older than 7 days.
create or replace function private.client_request_remember(p_action text, p_request_key text, p_result_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := nullif(trim(p_request_key), '');
  v_user uuid := (select auth.uid());
begin
  if v_key is null or v_user is null or p_result_id is null then return; end if;

  insert into private.client_requests(user_id, action, request_key, result_id)
  values (v_user, p_action, v_key, p_result_id)
  on conflict (user_id, action, request_key) do nothing;

  delete from private.client_requests
  where user_id = v_user and created_at < now() - interval '7 days';
end;
$$;

revoke all on function private.client_request_existing(text, text) from public, anon, authenticated;
revoke all on function private.client_request_remember(text, text, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- record_booking_payment
-- ---------------------------------------------------------------------------
drop function if exists public.record_booking_payment(uuid, text, numeric, text, text, text, timestamptz);

create function public.record_booking_payment(
  p_booking_id uuid,
  p_type text,
  p_amount numeric,
  p_method text,
  p_reference_no text default null,
  p_note text default null,
  p_received_at timestamptz default now(),
  p_client_request_id text default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.client_request_existing('record_booking_payment', p_client_request_id);
begin
  if v_id is not null then return v_id; end if;
  v_id := private.record_booking_payment(
    p_booking_id, p_type, p_amount, p_method, p_reference_no, p_note, p_received_at
  );
  perform private.client_request_remember('record_booking_payment', p_client_request_id, v_id);
  return v_id;
end;
$$;

revoke all on function public.record_booking_payment(uuid, text, numeric, text, text, text, timestamptz, text) from public, anon;
grant execute on function public.record_booking_payment(uuid, text, numeric, text, text, text, timestamptz, text) to authenticated;

-- ---------------------------------------------------------------------------
-- record_stock_movement
-- ---------------------------------------------------------------------------
drop function if exists public.record_stock_movement(uuid, uuid, text, numeric, text, uuid, uuid, text, text, uuid, uuid, uuid, uuid);

create function public.record_stock_movement(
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
  p_maintenance_issue_id uuid default null,
  p_client_request_id text default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.client_request_existing('record_stock_movement', p_client_request_id);
begin
  if v_id is not null then return v_id; end if;
  v_id := private.record_stock_movement(
    p_location_id, p_inventory_item_id, p_type, p_quantity, p_unit,
    p_from_stock_location_id, p_to_stock_location_id, p_reason, p_note,
    p_booking_id, p_task_id, p_space_id, p_maintenance_issue_id
  );
  perform private.client_request_remember('record_stock_movement', p_client_request_id, v_id);
  return v_id;
end;
$$;

revoke all on function public.record_stock_movement(uuid, uuid, text, numeric, text, uuid, uuid, text, text, uuid, uuid, uuid, uuid, text) from public, anon;
grant execute on function public.record_stock_movement(uuid, uuid, text, numeric, text, uuid, uuid, text, text, uuid, uuid, uuid, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- create_task_with_checklist
-- ---------------------------------------------------------------------------
drop function if exists public.create_task_with_checklist(uuid, uuid, uuid, uuid, uuid, text, text, text, text, uuid, timestamptz, text, jsonb);

create function public.create_task_with_checklist(
  p_location_id uuid,
  p_space_id uuid default null,
  p_booking_id uuid default null,
  p_asset_id uuid default null,
  p_maintenance_issue_id uuid default null,
  p_title text default '',
  p_description text default null,
  p_type text default 'other',
  p_priority text default 'normal',
  p_assigned_to_person_id uuid default null,
  p_due_at timestamptz default null,
  p_status text default 'todo',
  p_checklist jsonb default '[]'::jsonb,
  p_client_request_id text default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.client_request_existing('create_task_with_checklist', p_client_request_id);
begin
  if v_id is not null then return v_id; end if;
  v_id := private.create_task_with_checklist(
    p_location_id, p_space_id, p_booking_id, p_asset_id, p_maintenance_issue_id,
    p_title, p_description, p_type, p_priority, p_assigned_to_person_id,
    p_due_at, p_status, p_checklist
  );
  perform private.client_request_remember('create_task_with_checklist', p_client_request_id, v_id);
  return v_id;
end;
$$;

revoke all on function public.create_task_with_checklist(uuid, uuid, uuid, uuid, uuid, text, text, text, text, uuid, timestamptz, text, jsonb, text) from public, anon;
grant execute on function public.create_task_with_checklist(uuid, uuid, uuid, uuid, uuid, text, text, text, text, uuid, timestamptz, text, jsonb, text) to authenticated;

-- ---------------------------------------------------------------------------
-- create_maintenance_issue
-- ---------------------------------------------------------------------------
drop function if exists public.create_maintenance_issue(uuid, uuid, uuid, text, uuid, text, text, text[]);

create function public.create_maintenance_issue(
  p_location_id uuid,
  p_space_id uuid,
  p_asset_id uuid,
  p_reported_by_label text,
  p_assigned_to_person_id uuid,
  p_severity text,
  p_description text,
  p_images text[] default '{}',
  p_client_request_id text default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.client_request_existing('create_maintenance_issue', p_client_request_id);
begin
  if v_id is not null then return v_id; end if;
  v_id := private.create_maintenance_issue(
    p_location_id, p_space_id, p_asset_id, p_reported_by_label,
    p_assigned_to_person_id, p_severity, p_description, p_images
  );
  perform private.client_request_remember('create_maintenance_issue', p_client_request_id, v_id);
  return v_id;
end;
$$;

revoke all on function public.create_maintenance_issue(uuid, uuid, uuid, text, uuid, text, text, text[], text) from public, anon;
grant execute on function public.create_maintenance_issue(uuid, uuid, uuid, text, uuid, text, text, text[], text) to authenticated;
