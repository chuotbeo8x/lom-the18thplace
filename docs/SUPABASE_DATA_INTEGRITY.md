# Supabase Data Integrity and Trusted Boundaries

## 1. Purpose

This document describes which rules are canonical in Postgres/Supabase and which operations must go through trusted database functions.

The frontend may validate for UX, but database constraints, RLS and trusted mutation functions are authoritative.

## 2. Supabase project

Project ref:

`nuqvsubteppsopuubgza`

Region: Singapore (`ap-southeast-1`).

Current migration history is materialized under `supabase/migrations/`. See `supabase/migrations/REMOTE_HISTORY.md` for the applied chain.

## 3. Exposed-table security model

All exposed application tables are expected to have RLS enabled.

General principles:

- `anon` must not receive application data access.
- `authenticated` access is filtered by Organization membership and Location scope.
- Organization owner/admin can access all Locations in their Organization.
- non-admin members are limited to explicitly assigned Locations.
- child-table access must inherit valid parent access.
- UPDATE policies must preserve both row visibility and post-update authorization.
- do not authorize from user-editable metadata.

RLS is not optional defense here; it is the browser-facing authorization boundary.

## 4. Private helper functions

Private-schema helpers implement access predicates such as:

- organization membership checks;
- organization admin checks;
- Location access checks;
- Location-role checks.

These helpers are part of the authorization model. Do not duplicate them in client code as the authoritative rule.

## 5. Trusted function pattern

Privileged lifecycle logic is implemented as private `SECURITY DEFINER` functions with tightly controlled behavior and `search_path=''`, exposed through public `SECURITY INVOKER` wrappers where appropriate.

Do not move privileged functions into exposed public `SECURITY DEFINER` endpoints casually.

## 6. Booking trusted boundary

Frontend Booking lifecycle operations must use public trusted RPCs:

- `create_booking_with_spaces`
- `update_booking_with_spaces`
- `set_booking_status`

Do not directly mutate canonical Booking/reservation lifecycle rows from the browser to bypass these operations.

### Reservation collision integrity

Booking/maintenance/internal blocking intervals are stored in `space_reservations`.

The database exclusion constraint is the concurrency guard. Browser conflict checks are only advisory and exist for faster UX feedback.

A successful client-side conflict check is never permission to bypass the database constraint.

### Booking transition rules

Canonical allowed transitions include:

```text
draft -> inquiry | pending | cancelled
inquiry -> pending | confirmed | cancelled
pending -> confirmed | cancelled | no_show
confirmed -> checked_in | cancelled | no_show
checked_in -> checked_out
```

Same-status requests may be treated idempotently by trusted logic. Terminal states must not gain arbitrary transitions in the frontend.

### Lifecycle effects

Trusted status changes coordinate reservation and operational state. Important effects include:

- reservation blocking/unblocking;
- Space occupancy state;
- housekeeping state after checkout;
- operational Task generation.

These effects must stay atomic or consistently database-controlled.

## 7. Inventory trusted boundary

Canonical inventory movement uses:

`record_stock_movement`

The operation is responsible for validating movement semantics and atomically updating canonical state.

The browser must not directly insert/update/delete:

- `stock_balances` to represent a movement;
- `stock_movements` as an independent substitute for balance mutation.

Transfer, stock-out, consumption, adjustment and similar actions must preserve non-negative and atomic balance invariants.

## 8. Task trusted boundary

Canonical Task writes use trusted RPCs:

- `create_task_with_checklist`
- `update_task_core`
- `set_task_checklist_item_completed`
- `complete_task_with_operations`

Direct authenticated INSERT/UPDATE on canonical Task/checklist lifecycle paths was intentionally restricted.

### Task completion

Completion is not a generic field update. It can have operational effects and therefore must use `complete_task_with_operations`.

Do not make `update_task_core` accept completed-state shortcuts merely to simplify frontend code.

### Cross-reference integrity

Task references to Space, Booking, Asset or Maintenance issue must belong to the same valid Location/Organization scope.

## 9. Maintenance trusted boundary

Canonical Maintenance lifecycle uses:

- `create_maintenance_issue`
- `set_maintenance_issue_status`

Critical Space issues can create active maintenance reservation rows and mark the Space as unavailable/maintenance according to trusted logic. Resolution must unwind these effects correctly.

Do not restore generic direct browser INSERT/UPDATE as an easier implementation path.

## 10. People / access mutation

People profiles and authenticated access are related but distinct.

Where access assignment is required, frontend code uses trusted access logic such as `set_person_access` instead of assuming a Person row itself grants login or authorization.

A Person with an email address is not automatically an authenticated member.

## 11. Activity trust boundary

Activity/audit rows explain canonical operations.

Trusted RPCs may already emit activity entries. Frontend orchestration must not duplicate those entries.

When auditing activity behavior, verify both:

1. the canonical state transition occurred;
2. exactly the intended audit records were produced.

## 12. Realtime publication

The migration chain publishes operational tables used by the frontend, including core membership/location data and operational entities such as Bookings, reservations, Tasks, Maintenance, inventory and activity.

RLS still governs what authenticated clients can observe. Realtime publication is not authorization.

## 13. Known proven integrity checks

The integration work has already demonstrated, in transaction-scoped database verification, the following behaviors:

- Organization isolation under RLS;
- valid Booking creation;
- overlapping active reservation rejection;
- Booking status-machine enforcement;
- check-in / checkout operational effects;
- checkout reservation release;
- housekeeping dirty state after checkout;
- operational Task generation;
- atomic inventory stock-in and transfer balances;
- cross-Location reference rejection.

Additional targeted verification demonstrated:

- direct Task INSERT rejected;
- trusted Task create/update/complete succeeds;
- direct canonical Task completion update rejected;
- direct Maintenance INSERT rejected;
- trusted critical Maintenance create succeeds;
- critical issue creates maintenance reservation;
- Space enters maintenance state;
- resolving issue releases maintenance reservation and restores Space state.

Do not describe these as a full multi-session load/concurrency test. The Postgres exclusion constraint is the canonical concurrency guard, but real parallel load testing is a separate concern.

## 14. Security hard rules for future changes

Never fix a failing client flow by:

- granting broader anonymous/authenticated table permissions;
- disabling RLS;
- weakening Location scoping;
- moving trusted mutations back to direct CRUD;
- placing service-role credentials in frontend env;
- trusting `user_metadata` for authorization;
- making a privileged public function callable without explicit authorization checks;
- weakening exclusion/FK/check constraints.

When a permission error appears, first determine whether the caller is unauthorized, the policy is wrong, or the intended action belongs in a trusted RPC.

## 15. Post-DDL verification

After any DDL/RLS/function change:

1. run targeted test queries for the changed invariant;
2. run the relevant database regression scenarios;
3. run Supabase Security Advisor;
4. inspect generated migration SQL;
5. ensure frontend code still calls the intended public RPC boundary.
