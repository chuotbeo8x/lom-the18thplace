-- A website visitor can resend a booking after the website timed out waiting for LOM.
-- The resend carries the same Idempotency-Key but a Turnstile token that was already spent
-- on the first send. The gateway used to check that token first, refuse the resend, and the
-- website then started over with a new key, so the guest got a second booking.
-- The gateway now asks this function first: a booking already saved under the same key and
-- the same request comes straight back, before the token check and the hourly booking limit.
create or replace function private.public_booking_replay(
  p_idempotency_key text,
  p_request_hash text
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_key text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_row private.public_booking_idempotency%rowtype;
begin
  if v_key is null or length(v_key) < 8 or length(v_key) > 128 then
    return null;
  end if;

  select * into v_row
  from private.public_booking_idempotency
  where idempotency_key = v_key;

  if not found then
    return null;
  end if;
  if v_row.request_hash <> coalesce(p_request_hash, '') then
    raise exception 'idempotency_conflict';
  end if;
  return v_row.response_payload;
end;
$$;

revoke all on function private.public_booking_replay(text, text) from public, anon, authenticated;
