# Operational Workflow Integrity — Phase 1: Booking Readiness & Check-in

## Status

**PASS WITH FIXES.** Phase 1 closes the reproduced check-in readiness gaps without adding a user-editable readiness flag, weakening Booking concurrency, widening authorization, or moving authority into frontend state.

- Repository: `chuotbeo8x/lom-the18thplace`
- Starting `main`: `dffb147dc4025ade7524e23df7454f57040c368b`
- Branch: `codex/operational-integrity-phase1-booking-readiness`
- Draft PR: #28
- Final implementation SHA validated by CI: `af264a46db53048c0716a395a7567667232f59ff`
- CI: run #247 — **SUCCESS**
- Deploy: **not performed**
- Merge: **not performed**
- Phase 2: **not started**

The report itself is a documentation-only closeout commit after the validated implementation SHA above; the PR head identifies that final report revision without requiring a self-referential hash inside this file.

## Prior boundaries reviewed and preserved

The implementation was checked against the existing authorization and integrity model, including:

- `AUTHORIZATION_INDEPENDENT_FINAL_REVIEW.md` and the Phase 1–4 authorization boundaries;
- `docs/SUPABASE_DATA_INTEGRITY.md`;
- `POST_MERGE_SUPABASE_CUTOVER_AUDIT_REPORT.md`;
- the ordered Booking, Task, Maintenance and authorization migrations in `supabase/migrations/`.

The following established rules remain intact:

- `create_booking_with_spaces`, `update_booking_with_spaces` and `set_booking_status` remain the trusted Booking lifecycle boundary;
- the `space_reservations` exclusion constraint remains the canonical collision/concurrency guard;
- direct browser writes to canonical Booking/reservation/Task lifecycle state remain closed;
- Location/role authorization remains owner/admin/assigned Location Manager/Reception for Booking lifecycle actions;
- Task lifecycle actions still use trusted Task RPCs and `private.can_work_task`;
- generated Task linkage remains protected;
- canonical Activity/audit effects remain server-controlled;
- Realtime/provider refresh behavior is unchanged except that frontend readiness is no longer treated as authority.

## Reproduced gaps

Four concrete gaps existed on the starting `main`:

1. `confirmed -> checked_in` only rejected a booked Space when it was not operationally `active` or was already `occupied`. Dirty/inspecting housekeeping, incomplete preparation, and full reservation validity were not part of the authoritative check-in gate.
2. `booking_pre_arrival` was generated but was not a prerequisite for check-in. A Booking could therefore be checked in while its preparation Task was still open.
3. `complete_task_with_operations` did not reject completion of a `booking_pre_arrival` Task with incomplete canonical checklist items.
4. `SupabaseAppProvider` called the client-side `validateCheckInReadiness(...)` as a precondition. That snapshot helper allowed `pending` and treated dirty housekeeping as a warning, so browser state was being used as a readiness decision point. Today also did not render the authoritative check-in error it already captured.

No separate check-in mutation path was found. `BookingsView` and `TodayView` both converge on `updateBookingStatus -> SupabaseBookingRepository.updateStatus -> public.set_booking_status`. `loc_bookings` reuses `BookingsView`; `CalendarView` is read-only; users without a Booking workspace receive `OperationalTodayView`, which has no check-in mutation.

## Canonical readiness definition

No `ready=true` field was introduced. Readiness is derived inside Postgres by `private.booking_check_in_readiness(p_booking_id)`.

A `confirmed -> checked_in` transition is allowed only when all of the following are true at the authoritative transaction boundary:

1. the Booking exists and is currently `confirmed`;
2. at least one canonical `booking` reservation exists for the Booking;
3. every Booking reservation is still active;
4. every reservation Location and Space Location matches the Booking Location;
5. every reservation interval still exactly matches `[booking.start_at, booking.end_at)`;
6. every booked Space has `operational_status = 'active'`;
7. no booked Space has `occupancy_status = 'occupied'`;
8. every booked Space has `housekeeping_status = 'clean'` — `dirty` and `inspecting` are not arrival-ready;
9. no active overlapping maintenance reservation or unresolved critical Maintenance issue blocks any booked Space;
10. the generated `booking_pre_arrival` Task exists in the Booking Location, is `completed`, and has no incomplete checklist item.

For a multi-Space Booking, failure of any condition on any one booked Space rejects the entire check-in transaction.

## Backend enforcement

Migration:

`supabase/migrations/20260913093000_operational_integrity_phase1_booking_readiness.sql`

### Booking transition

`private.set_booking_status_with_operations` now:

- keeps the existing Booking row lock and existing role authorization;
- preserves same-status idempotency;
- before check-in, locks canonical Booking reservation rows, the booked Space rows, and the generated pre-arrival Task row in deterministic order;
- derives blockers from canonical database state;
- raises a specific rejection if any blocker remains;
- calls the existing canonical status transition only after readiness passes;
- preserves the existing atomic occupancy update and all non-check-in lifecycle effects.

The exclusion constraint and existing reservation/update rules are unchanged. The native PostgreSQL concurrency audit remains green.

### Task authority

`private.complete_task_with_operations` retains `private.can_work_task` as the authorization boundary:

- owner/admin/assigned Location Manager remain Task managers;
- operational roles may work a Task only when they are the valid assigned worker at that Location;
- direct canonical Task completion remains closed;
- generated linkage remains immutable through the existing trusted Task boundary.

For `booking_pre_arrival`, completion now additionally requires:

- the linked Booking to be `confirmed`;
- every existing canonical checklist item to be completed.

Completing preparation does **not** mark a Space clean, active, vacant, or otherwise manufacture unrelated readiness. Those states must independently be canonical and valid when check-in is attempted.

## UI projection and rejection UX

Frontend readiness is no longer authoritative.

- `SupabaseAppProvider.updateBookingStatus` submits the lifecycle intent to the trusted RPC and returns the authoritative server rejection instead of deciding check-in readiness from its local Space snapshot.
- `BookingsView` already exposes check-in only for a confirmed Booking and surfaces the returned failure reason.
- `TodayView` now enables the check-in request only for a confirmed Booking and renders the trusted RPC rejection in an inline error callout. Typical reasons therefore include dirty housekeeping, incomplete preparation, maintenance blocking, occupancy, and invalid reservation state.
- `CalendarView` remains read-only.
- `loc_bookings` continues to reuse `BookingsView`; no second Location-specific mutation authority was introduced.
- `OperationalTodayView` remains the projection for users without Booking workspace access and does not expose check-in.

Frontend capability checks remain UX gates only; Postgres authorization/readiness remains authoritative.

## Regression tests

New focused suite:

`src/__tests__/operationalIntegrityPhase1BookingReadiness.test.ts`

It covers the required cases:

1. confirmed + fully ready -> check-in succeeds;
2. dirty Space -> check-in denied with housekeeping reason;
3. incomplete required pre-arrival Task -> denied;
4. active critical Maintenance state -> denied;
5. occupied Space -> denied;
6. multi-Space Booking with one unready Space -> whole check-in denied and no partial occupancy effect;
7. incomplete checklist prevents preparation completion; completing checklist + Task correctly makes check-in possible;
8. unauthorized user cannot complete an unassigned preparation Task, cannot directly manufacture Task completion, and cannot bypass readiness;
9. direct canonical reservation/Task mutation remains closed;
10. existing overlapping Booking exclusion behavior remains unchanged.

Existing database and independent-authorization regressions that intentionally entered `checked_in` were updated only to complete the now-mandatory pre-arrival Task first. No test was weakened to make the new invariant pass.

CI #246 initially failed five assertions in the new PGlite suite because expected SQL exceptions left the surrounding test transaction aborted before follow-up assertions. The production implementation was not changed. The test harness was corrected to isolate expected failures with savepoints, and CI #247 then passed.

## Validation

CI #247 on `af264a46db53048c0716a395a7567667232f59ff`:

- native PostgreSQL concurrency — **PASS**;
- dependency installation — **PASS**;
- lint / TypeScript validation — **PASS**;
- Test suite — **PASS**;
- independent Vitest run — **PASS**;
- dependency audit — **PASS**;
- production build — **PASS**;
- hosted Authorization Phase 1 integration — **SKIPPED by existing workflow condition**, not forced for this phase.

No hosted migration was applied and no deployment action was performed, consistent with the phase constraints.

## Limitations / explicit non-goals

- This phase does not redesign checkout/turnover or close generic post-checkout housekeeping bypasses; those belong to Phase 2 and were intentionally not started.
- The current canonical generator creates one unique `booking_pre_arrival` Task per Booking. Readiness therefore requires that generated Task rather than inventing a second preparation model.
- A historical, already-completed pre-arrival Task that somehow contains an incomplete checklist is fail-closed at check-in. Because terminal checklist edits are intentionally blocked, such inconsistent legacy data would require an explicit integrity repair rather than a readiness bypass.
- The existing client helper `validateCheckInReadiness` may remain as non-authoritative domain/advisory code, but the production Supabase provider no longer uses it to permit or deny check-in. It intentionally cannot replace Task/Maintenance/reservation evaluation in Postgres.
- No production/hosted Browser UAT was performed because this phase explicitly prohibited deployment/application of the new migration. The migration is exercised by the ordered PGlite database suite and the repository CI, including native PostgreSQL concurrency validation.

## Phase 1 conclusion

**Phase 1 is complete on the branch and ready for review, not merge.** A user cannot cause `confirmed -> checked_in` merely by changing Booking status unless the canonical reservation, every booked Space, Maintenance state, housekeeping state, and required pre-arrival preparation are all ready at the trusted database boundary.

Phase 2 has not been started and must wait until Phase 1 is reviewed and merged into `main` as required by its own start condition.
