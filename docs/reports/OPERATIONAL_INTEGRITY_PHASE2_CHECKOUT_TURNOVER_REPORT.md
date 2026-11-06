# Operational Workflow Integrity — Phase 2: Checkout & Turnover

## Verdict

**PASS WITH FIXES.**

The checkout and housekeeping turnover lifecycle now has a single authoritative path:

```text
checked_in
  -> checked_out
  -> all Booking Spaces vacant + dirty
  -> booking_post_checkout becomes active
  -> authorized Task work/checklist completion
  -> trusted Task completion
  -> all Booking Spaces clean
```

A user can no longer make a checked-out Booking Space operationally clean by calling the generic housekeeping status RPC while the required Booking turnover remains incomplete. The database, not frontend state, decides whether that transition is allowed.

No deployment or hosted migration application was performed. This Phase 2 branch is not merged.

## Repository state

- Repository: `chuotbeo8x/lom-the18thplace`
- Starting `main` after Phase 1 merge: `65eda767f5507839b5db0abd49a5a81e37537faa`
- Branch: `codex/operational-integrity-phase2-checkout-turnover`
- Final implementation SHA: `9a567f20b039f47d98592802cfd96c4f8263dfee`
- Draft PR: #29
- Phase 2 migration: `supabase/migrations/20260913100000_operational_integrity_phase2_checkout_turnover.sql`

The report is committed after the final implementation SHA. The PR head containing this report is therefore a documentation-only descendant of the implementation SHA; PR metadata and CI identify that final branch head without attempting a self-referential hash inside this file.

## Investigation and reproduced gaps

The review traced:

- `set_booking_status(..., 'checked_out')` through the public wrapper and private lifecycle implementation;
- `space_reservations` release behavior;
- Booking Space `occupancy_status` and `housekeeping_status` effects;
- generated `booking_post_checkout` Task creation and lifecycle;
- `complete_task_with_operations`;
- checklist mutation;
- generic Space housekeeping mutation;
- Task authorization via manager / assigned-worker rules;
- multi-Space Booking behavior;
- Housekeeping Space UI projection;
- retry/idempotency and Activity behavior;
- existing native PostgreSQL booking concurrency verification.

Concrete gaps reproduced from the starting state:

1. **Generic housekeeping clean bypass.** After a valid checkout had made a Booking Space `dirty`, an authorized Housekeeping user or manager could call `set_space_housekeeping_status(..., 'clean')` directly. That path did not require the generated `booking_post_checkout` Task to be completed.
2. **Turnover Task exposed too early.** `booking_post_checkout` was generated as `todo` when the Booking operational Tasks were created, even before checkout. Completion itself was guarded, but the Task lifecycle did not accurately represent real operational activation.
3. **Premature checklist work.** Post-checkout checklist items could be changed before checkout because checklist authorization checked Task authority but not the Booking departure state.
4. **Turnover checklist was not authoritative at completion.** `complete_task_with_operations` required checkout but did not require all post-checkout checklist items to be complete.
5. **Manager cancellation could invalidate required turnover.** The generic Task update path could move a generated post-checkout Task to `cancelled`, which could leave a required Booking turnover without a valid completion path.

Existing behavior that was already correct and preserved:

- `checked_in -> checked_out` is the only normal checkout transition;
- the canonical Booking status transition releases the Booking reservation;
- checkout sets every reserved Booking Space to `vacant + dirty`;
- the generated Task key is unique per Booking, so duplicate generated turnover Tasks are not created;
- repeated same-status Booking calls are idempotent before operational side effects;
- completed Task retries return before repeating effects or Activity;
- generated Task linkage/type is immutable;
- direct authenticated table mutation of canonical Space/Task lifecycle state remains closed;
- multi-Space turnover completion already targets all Booking Spaces.

## Canonical lifecycle after Phase 2

### Before checkout

A generated `booking_post_checkout` Task may already exist so its identity/linkage remains stable, but it is **not active work**. Its canonical status is `blocked` until the linked Booking is actually `checked_out`.

Before checkout:

- turnover checklist mutation is rejected;
- turnover completion is rejected;
- a manager/worker cannot move the generated turnover Task from `blocked` to an active work state;
- the generated turnover Task cannot be cancelled through the generic Task administration path.

No manually editable readiness/turnover flag was introduced.

### Checkout

The trusted Booking lifecycle remains the only checkout authority. A valid transition must still be:

```text
checked_in -> checked_out
```

Inside the trusted transaction, the Booking, relevant Booking reservations, Booking Spaces and generated turnover Task are locked in a stable order before effects are applied.

A successful checkout:

1. updates the canonical Booking status through the existing trusted status machine;
2. releases the Booking reservation through the existing canonical reservation logic;
3. sets **all** Booking Spaces to `occupancy_status = vacant`;
4. sets **all** Booking Spaces to `housekeeping_status = dirty`;
5. activates the existing unique `booking_post_checkout` Task as `todo` rather than creating a second Task.

A repeated `checked_out` request returns before these effects, so it cannot re-dirty a Space after turnover, reopen a completed Task, or append duplicate Booking Activity.

### Turnover work

Turnover work remains inside the existing trusted Task boundary:

- Task manager authority is unchanged;
- operational workers may work a Task only when validly assigned under the existing Task authorization model;
- direct Task table completion remains closed;
- generated linkage/type stays immutable;
- post-checkout checklist work requires the Booking to be `checked_out` and the Task not to be blocked;
- post-checkout completion requires the Booking to be `checked_out`, the Task to be active (`todo` or `in_progress`), and every canonical checklist item to be complete;
- all Booking Spaces are locked and must be vacant before turnover completion can make them clean.

Completing the turnover Task does not fabricate unrelated Booking or operational state. Its Booking-specific side effect is narrowly limited to setting the linked Booking Spaces' housekeeping status to `clean`.

## Housekeeping status authority

The distinction is now explicit.

### Booking-governed turnover

For a Space that belongs to a `checked_out` Booking whose `booking_post_checkout` Task is missing or not completed:

```text
set_space_housekeeping_status(space, 'clean') -> rejected
```

The authoritative path to `clean` is completion of the required generated turnover Task through `complete_task_with_operations`.

Direct authenticated table mutation remains denied as before.

### Standalone housekeeping

A Space that is not currently governed by an incomplete checked-out Booking turnover keeps the existing housekeeping workflow. Authorized Housekeeping/manager roles can still move that Space among legitimate standalone housekeeping states such as:

```text
dirty -> inspecting -> clean
```

This Phase therefore closes the Booking-specific bypass without removing legitimate independent housekeeping operations.

## Existing/historical generated Tasks

The migration preserves Task IDs, Booking linkage and completed work.

For pre-existing `booking_post_checkout` rows that were in lifecycle states incompatible with the new invariant:

- pre-checkout `todo` / `in_progress` Tasks are normalized to `blocked`;
- invalid cancelled generated turnover Tasks are restored to `todo` when the Booking is already checked out, otherwise `blocked`;
- completed turnover Tasks remain completed.

This avoids creating a second turnover store or replacing existing historical Task identity.

## UI projection

The frontend remains advisory only.

`OperationalSpacesView` derives pending turnover from the current canonical Booking + Task snapshot and:

- shows a clear notice that the room is waiting for post-checkout turnover;
- disables the Housekeeping view's `clean` option while the turnover is incomplete;
- continues to route housekeeping mutations through the trusted Space RPC;
- surfaces server mutation errors if canonical state changes between render and action.

Task eligibility helpers also reflect that a post-checkout Task is not completable while blocked / before checkout and that checklist-backed completion requires completed checklist items.

No frontend-derived value grants permission or substitutes for the database checks.

The full manager Space editor intentionally remains a generic status editor rather than duplicating Booking authority. If it attempts `clean` during an incomplete Booking turnover, the trusted RPC rejects it and the existing mutation error surface reports that rejection. This is a UX distinction, not an authorization bypass.

## Regression coverage

Focused database regression file:

`src/__tests__/operationalIntegrityPhase2CheckoutTurnover.test.ts`

It verifies all required cases:

1. checkout releases the reservation and produces `vacant + dirty`;
2. the post-checkout Task is blocked before departure and activates exactly once at checkout with stable Task identity;
3. premature checklist work, completion and manual activation are denied;
4. valid checklist-backed turnover completion changes the Space to clean;
5. multi-Space turnover cleans every linked Space;
6. generic housekeeping clean and direct canonical table mutation cannot bypass required turnover;
7. retry checkout remains idempotent and cannot re-dirty/reopen completed turnover;
8. unrelated standalone housekeeping remains functional;
9. an unauthorized role cannot complete the turnover Task;
10. checkout/Task retries do not duplicate Booking or Task completion Activity.

Additional UI/presentation regression coverage verifies:

- pending checked-out turnover projection, including fail-closed treatment when its generated Task is unexpectedly missing;
- unrelated/non-checked-out Spaces are not treated as Booking turnover;
- frontend eligibility mirrors the trusted turnover prerequisites without becoming authority.

All existing Phase 1 readiness tests remain green, including multi-Space check-in readiness and reservation collision behavior.

## Validation

Implementation SHA `9a567f20b039f47d98592802cfd96c4f8263dfee`:

- GitHub Actions CI #252: **SUCCESS**
- native PostgreSQL concurrency: **PASS**
- migration replay: **PASS** (34 migrations in the native audit)
- TypeScript lint / `tsc --noEmit`: **PASS**
- full Test step: **PASS**
- independent Vitest step: **PASS**
- dependency audit: **PASS**
- production build: **PASS**
- existing hosted Authorization Phase 1 integration step: **SKIPPED by its existing workflow condition**

No test, RLS rule, trusted RPC boundary, exclusion constraint or authorization check was weakened to obtain a green result.

## Preserved integrity and authorization boundaries

Phase 2 preserves:

- Phase 1 Booking check-in readiness enforcement;
- Booking reservation exclusion/collision integrity;
- native PostgreSQL concurrency behavior;
- multi-Space Booking semantics;
- Organization / Location authorization;
- Authorization Hardening Phases 1–4;
- independent authorization hardening fixes;
- Task manager / assigned-worker authority;
- generated Task immutable linkage;
- direct canonical DML restrictions;
- Activity/audit idempotency;
- existing Realtime/provider lifecycle.

## Limitations

1. The Phase 2 migration was **not applied to the hosted Supabase project** in this task, because deployment was explicitly prohibited. Validation is migration replay/PGlite plus the existing native PostgreSQL concurrency pipeline.
2. The hosted Authorization Phase 1 integration job remains conditional and was skipped by the existing CI configuration. This Phase does not claim fresh hosted PostgREST/Auth evidence.
3. The Housekeeping operational Space view proactively disables `clean` during pending Booking turnover. The generic manager Space editor relies on authoritative RPC rejection instead of duplicating the Booking lifecycle rule in another frontend control.
4. The generated turnover Task retains its existing assignment model. Managers may administer it; operational workers must satisfy the existing assigned-worker authorization. Phase 2 does not introduce auto-assignment or a new staffing workflow.
5. No new workflow engine, readiness column, turnover table, scheduler or background process was introduced.

## Closure

The Phase 2 operational invariant is now:

> Checkout is the authoritative transition that releases occupancy, makes every Booking Space dirty, and activates exactly one required turnover Task. A Booking-governed Space cannot become clean until that turnover is validly completed through the trusted Task lifecycle.

Phase 2 is complete on its branch. It has **not** been merged or deployed.
