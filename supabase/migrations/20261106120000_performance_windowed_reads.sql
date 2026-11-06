-- Performance: bounded reads for datasets that grow without limit.
--
-- Both functions wrap the existing authorization-reviewed readers instead of
-- re-implementing them, so row visibility and field redaction stay exactly those of
-- private.read_bookings_for_app / private.read_stock_movements_for_app. They only
-- reduce what is sent to the browser on every (Realtime-triggered) re-read.
-- SECURITY INVOKER: the wrapped private readers perform their own membership checks.

-- Bookings overlapping [p_from, p_to], plus, whatever their dates:
--   * every booking currently checked in (an in-house stay is always relevant);
--   * every booking referenced by an open task, because open booking-originated work
--     (e.g. post-checkout turnover, which requires its booking to be checked_out)
--     must stay actionable however long it stays open.
-- The open-task lookup runs as the caller (SECURITY INVOKER), so it only sees tasks the
-- caller can already see. NULL bounds are open.
create or replace function public.read_bookings_window_for_app(
  p_organization_id uuid,
  p_from timestamptz,
  p_to timestamptz
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(e.booking order by e.ord), '[]'::jsonb)
  from jsonb_array_elements(private.read_bookings_for_app(p_organization_id)) with ordinality as e(booking, ord)
  where (
      (e.booking->>'end_at')::timestamptz >= coalesce(p_from, '-infinity'::timestamptz)
      and (e.booking->>'start_at')::timestamptz <= coalesce(p_to, 'infinity'::timestamptz)
    )
    or e.booking->>'booking_status' = 'checked_in'
    or (e.booking->>'id')::uuid in (
      select t.booking_id
      from public.tasks t
      where t.booking_id is not null
        and t.status in ('todo', 'in_progress', 'blocked')
    );
$$;

-- Newest p_limit stock movements (the private reader already orders newest first).
create or replace function public.read_stock_movements_recent_for_app(
  p_organization_id uuid,
  p_limit integer
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(recent.movement order by recent.ord), '[]'::jsonb)
  from (
    select e.movement, e.ord
    from jsonb_array_elements(private.read_stock_movements_for_app(p_organization_id)) with ordinality as e(movement, ord)
    order by e.ord
    limit least(greatest(coalesce(p_limit, 200), 1), 100000)
  ) as recent;
$$;

revoke all on function public.read_bookings_window_for_app(uuid, timestamptz, timestamptz) from public, anon;
revoke all on function public.read_stock_movements_recent_for_app(uuid, integer) from public, anon;
grant execute on function public.read_bookings_window_for_app(uuid, timestamptz, timestamptz) to authenticated;
grant execute on function public.read_stock_movements_recent_for_app(uuid, integer) to authenticated;
