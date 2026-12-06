-- Phase 4 Ops/DB hygiene: add covering indexes for remaining unindexed foreign keys
-- identified by Supabase Performance Advisor (0001_unindexed_foreign_keys).
create index if not exists public_booking_idempotency_booking_idx
  on private.public_booking_idempotency (booking_id);

create index if not exists public_booking_idempotency_location_idx
  on private.public_booking_idempotency (location_id);

create index if not exists booking_payments_recorded_by_person_idx
  on public.booking_payments (recorded_by_person_id);
