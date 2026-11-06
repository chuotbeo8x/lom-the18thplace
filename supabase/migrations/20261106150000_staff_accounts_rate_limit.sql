-- Rate limiting for privileged Edge Functions (staff-accounts).
--
-- Edge Function instances are ephemeral and run in parallel, so an in-memory counter
-- cannot bound a caller. This fixed-window counter lives in the database and is
-- consumed atomically. It is called only over the function's privileged database
-- connection; browsers (anon/authenticated) can neither read the table nor call the
-- function.

create table if not exists private.edge_rate_limits (
  actor_id uuid not null,
  bucket text not null,
  window_start timestamptz not null,
  request_count integer not null,
  primary key (actor_id, bucket)
);

alter table private.edge_rate_limits enable row level security;
revoke all on table private.edge_rate_limits from public, anon, authenticated;

-- Returns true and counts the request when the caller is within p_limit requests for
-- the current p_window_seconds window; returns false (without counting) otherwise.
create or replace function private.consume_rate_limit(
  p_actor uuid,
  p_bucket text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_window interval := make_interval(secs => greatest(p_window_seconds, 1));
  v_start timestamptz;
  v_count integer;
begin
  if p_actor is null or p_bucket is null or p_limit is null or p_limit < 1 then
    return false;
  end if;

  insert into private.edge_rate_limits (actor_id, bucket, window_start, request_count)
  values (p_actor, p_bucket, v_now, 0)
  on conflict (actor_id, bucket) do nothing;

  -- Row lock serializes concurrent requests of the same caller.
  select window_start, request_count into v_start, v_count
  from private.edge_rate_limits
  where actor_id = p_actor and bucket = p_bucket
  for update;

  if v_start + v_window <= v_now then
    update private.edge_rate_limits
      set window_start = v_now, request_count = 1
      where actor_id = p_actor and bucket = p_bucket;
    return true;
  end if;

  if v_count >= p_limit then
    return false;
  end if;

  update private.edge_rate_limits
    set request_count = request_count + 1
    where actor_id = p_actor and bucket = p_bucket;
  return true;
end;
$$;

revoke all on function private.consume_rate_limit(uuid, text, integer, integer) from public, anon, authenticated;
