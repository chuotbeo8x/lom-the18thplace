-- Data fix: before PR #42 the booking form sent currency 'USD' for every booking it
-- created, although all amounts were entered in VND (confirmed by the owner on
-- 2026-11-07). The column default and every RPC default are already 'VND', and the
-- form now sends 'VND', so only rows written by the old form are affected.
-- Amounts are unchanged; only the currency label is corrected.
update public.bookings
set currency = 'VND'
where currency = 'USD';
