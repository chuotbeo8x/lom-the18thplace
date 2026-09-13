# Operational Workflow Integrity — Phase 3: Cancellation & No-show Convergence

## Starting point

- Repository: `chuotbeo8x/lom-the18thplace`
- Starting `main`: `8cc12ab2395eda5c737f25e24a8a9623ce57e9fe`
- Branch: `codex/operational-integrity-phase3-cancel-noshow`
- Phase 1 and Phase 2 boundaries are treated as established and were not reopened.

## Reproduced defects

### 1. Generated Booking Tasks did not converge when a Booking became terminal

On starting `main`, `private.set_booking_status_with_operations` released Booking reservations for `cancelled` / `no_show`, but did not transition generated `booking_pre_arrival` / `booking_post_checkout` Tasks. As a result, pre-arrival work could remain operationally actionable even though the Booking was terminal.

### 2. Terminal Booking update paths could still call task generation

`public.update_booking_with_spaces` calls `private.ensure_booking_operational_tasks` after a successful Booking detail update. The previous implementation did not treat `cancelled` / `no_show` as a no-generation boundary, so a terminal Booking could manufacture missing obsolete generated work on a later update path.

### 3. Calendar projected `no_show` as active occupancy

The shared Calendar projection excluded `cancelled` but not `no_show`, even though both terminal states release Booking reservations. This could make Calendar disagree with canonical reservation state.

## Implemented lifecycle rule

`cancelled` and `no_show` remain distinct canonical Booking states. No payment/refund behavior was added.

For either terminal state:

- canonical Booking reservations are released by the existing Booking lifecycle;
- Space occupancy is not fabricated over a contradictory already-occupied legacy row;
- incomplete generated `booking_pre_arrival` work becomes `cancelled`;
- incomplete generated `booking_post_checkout` work becomes `cancelled` and never becomes active as if checkout occurred;
- already `completed` generated work stays completed with its Task ID, checklist and completion evidence intact;
- generated Tasks are never deleted by terminal convergence;
- `ensure_booking_operational_tasks` returns after converging existing generated Tasks and does not insert missing work for a terminal Booking;
- same-status Booking retries remain idempotent;
- Calendar no longer treats `cancelled` or `no_show` as active occupancy.

## Concurrency / authority

`private.set_booking_status_with_operations` still enforces the established Booking-management roles and now locks generated Booking Tasks before terminal convergence. This serializes cancellation/no-show against concurrent work on those generated Tasks without broadening Task authority.

No RLS, role, Booking transition, reservation exclusion, Task completion, Maintenance, Inventory, or Phase 1/2 authority boundary was weakened.

## UI / Realtime convergence

Existing Today and Location Overview projections already exclude terminal Tasks (`completed` / `cancelled`) from active operational work. Booking arrival/departure projections already exclude terminal Booking states. The provider's existing Realtime table set includes `bookings`, `space_reservations`, `spaces`, and `tasks`, so the canonical terminal transaction triggers the existing debounced bootstrap refresh path. A regression contract locks those inputs.

Calendar required one narrow correction: `no_show` now follows `cancelled` for occupancy projection while preserving the canonical Booking status itself.

## Focused regression coverage

`src/__tests__/operationalIntegrityPhase3CancellationNoshow.test.ts` covers the ten requested cases:

1. pending -> cancelled releases reservation;
2. confirmed -> no_show releases reservation and preserves the distinct state;
3. obsolete pre-arrival Task becomes terminal and cannot be completed;
4. post-checkout Task does not become falsely active;
5. completed historical preparation remains completed;
6. generated Task IDs/history are preserved without deletion;
7. later terminal Booking updates do not regenerate missing obsolete work;
8. multi-Space reservations and occupancy remain correct;
9. unauthorized operational caller cannot cancel a Booking;
10. retries / later updates do not duplicate Booking status Activity.

Additional focused projection and Realtime contract tests cover Calendar, Today/open-work semantics, and canonical refresh inputs.

## Validation

Validated implementation/test head:

- `411731c4cf0af703ae66674249e504dab4df082c`
- CI #255: **SUCCESS**

Applicable validation passed:

- native PostgreSQL migration replay and concurrency audit;
- TypeScript/lint;
- full `bun test` suite, including all 10 Phase 3 database regressions;
- independent Vitest run;
- dependency audit;
- production build.

The hosted Authorization Phase 1 integration step remained skipped by its pre-existing workflow condition. No hosted migration was applied and no production deployment was performed.

## Phase 3 conclusion

**PASS WITH FIXES.**

Terminal Booking state now converges dependent generated work without deleting history, manufacturing checkout work, or inventing financial semantics. Cancellation and no-show remain distinct Booking states while sharing only the operational terminal behavior supported by the existing domain.

Phase 4 was not started. This branch/PR is intentionally left unmerged and undeployed at the end of Phase 3.
