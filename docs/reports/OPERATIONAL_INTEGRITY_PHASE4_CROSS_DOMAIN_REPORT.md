# Operational Workflow Integrity — Phase 4: Cross-Domain Lifecycle Authority

## Verdict

**PASS WITH FIXES**

No P0 defect was reproduced. Three concrete P1 cross-domain lifecycle defects were reproduced and fixed narrowly. No generic redesign, workflow engine, new status system, deployment, or merge was performed.

## Starting point

- Repository: `chuotbeo8x/lom-the18thplace`
- Starting `main`: `97c6df03188eca9151fff7026e480dd5a7e8fdaa`
- Branch: `codex/operational-integrity-phase4-cross-domain-authority`
- Draft PR: #31
- Validated implementation/test SHA: `1efd56c84fde8099f1e5ce3b8960e68c43dac35c`
- CI #260: **SUCCESS**

Phase 1 Booking readiness, Phase 2 checkout/turnover, Phase 3 cancellation/no-show, Authorization Hardening, RLS, trusted mutation boundaries and reservation concurrency were treated as established boundaries and were not reopened except where a concrete cross-domain bypass was reproduced.

## Finding classification

### P0

None reproduced.

### P1-1 — Generic Space activation could contradict an active critical Maintenance block

**Reproduced. Fixed.**

`private.set_space_operational_status` allowed an Owner/Admin/Location Manager to request `active` while an active `maintenance` reservation still governed the Space. The Maintenance reservation continued to block check-in, so the database safety guard was not removed, but the canonical Space projection could claim `active` while Maintenance still owned a critical block.

Fix:

- generic Space activation now fails closed while any active Maintenance reservation exists for that Space;
- authorization and status validation still run server-side;
- standalone `active`, `maintenance` and `unavailable` operations remain available when no Maintenance block conflicts;
- the maintenance guard runs before an idempotent same-status return, so a stale `active` projection cannot be silently blessed while a block exists.

### P1-2 — Standalone housekeeping Task completion could bypass Booking turnover ownership

**Reproduced. Fixed.**

Phase 2 correctly blocked generic `set_space_housekeeping_status(..., 'clean')` while a checked-out Booking had incomplete turnover. However, `private.complete_task_with_operations` still made the Task's Space `clean` after completing **any** housekeeping Task. A standalone housekeeping Task on a checked-out Booking Space could therefore manufacture the exact housekeeping state owned by `booking_post_checkout`.

Fix:

- Task completion remains owned by the Task lifecycle;
- a legitimate standalone housekeeping Task may still become `completed`;
- its housekeeping side effect is suppressed while the Space is governed by any checked-out Booking with missing/incomplete `booking_post_checkout` work;
- the canonical generated `booking_post_checkout` Task remains the path that cleans every Booking Space after valid turnover completion;
- standalone housekeeping on an ungoverned Space remains unchanged;
- standalone housekeeping locks the Space before evaluating Booking-turnover governance, preventing a concurrent checkout from producing a stale-snapshot `clean` write after checkout has established `dirty`.

### P1-3 — Critical Maintenance resolution could erase a pre-existing standalone Space operational state

**Reproduced. Fixed.**

The previous Maintenance flow always projected a critical issue onto `operational_status='maintenance'`, then resolution could project the Space back to `active`. This could erase a legitimate standalone `unavailable` state. The same ambiguity existed for a Space already set to standalone `maintenance` before the critical issue.

Fix:

- critical Maintenance changes Space `active -> maintenance` only;
- a narrow provenance boolean, `maintenance_issues.space_block_restore_active`, records whether that specific issue actually applied the `active -> maintenance` projection;
- resolution restores `active` only when that provenance is true, no other active Maintenance reservation remains, and the current Space projection is still `maintenance`;
- pre-existing standalone `unavailable` and standalone `maintenance` states survive the full issue lifecycle;
- this boolean is provenance only, not a new lifecycle status or parallel workflow system.

### P2

No additional concrete cross-domain integrity defect requiring code change remained after the fixes above.

The generic Space status UI intentionally remains an intent surface. It may still offer `active` to a manager because standalone activation is legitimate outside a Maintenance block. The trusted RPC is authoritative and rejects the conflicting intent when a critical Maintenance reservation is active; the existing mutation error path surfaces that rejection. Frontend state is not promoted to lifecycle authority.

## Canonical ownership rules after Phase 4

### Booking-governed occupancy

- Guest arrival/departure occupancy transitions are owned by Booking lifecycle RPCs.
- Browser Space editing does not write occupancy.
- `SupabaseSpaceActions` rejects occupancy changes from generic Space updates.
- direct authenticated canonical Space DML remains closed.
- Maintenance, Housekeeping and generic Task operations cannot manufacture Booking check-in/check-out or occupancy.

### Standalone Space housekeeping

- Housekeeping may use the trusted Space housekeeping operation for legitimate standalone cleaning state.
- Standalone housekeeping Tasks may complete normally.
- Neither path may manufacture `clean` while an incomplete checked-out Booking turnover owns that state.

### Booking-governed turnover

- Checkout owns `vacant + dirty` for all Booking Spaces.
- `booking_post_checkout` owns the canonical turnover-to-clean side effect.
- its existing checkout, active-state, checklist, vacancy, authorization, multi-Space and idempotency guards remain intact.

### Maintenance-governed operational blocking

- A critical Maintenance reservation is the canonical block.
- generic Space activation cannot clear or contradict an active block.
- Maintenance may project an originally active Space to `maintenance` and may restore it only when provenance proves that issue owned the projection.
- standalone `unavailable` / standalone `maintenance` are not erased merely because a Maintenance issue shares `operational_status`.

### Task lifecycle

- Task completion remains trusted and authorization-gated.
- Maintenance issue transitions do not mark repair Tasks completed.
- a Task may cause explicitly allowed domain side effects, but those side effects are now bounded by the owning domain's lifecycle rules.

### Inventory lifecycle

- stock balance mutation remains owned by the trusted `record_stock_movement` path;
- direct authenticated writes to canonical stock balances/movements remain closed;
- Booking/Task/Space/Maintenance references on stock movements are validated same-Location references and do not mutate those referenced domains.

## Adversarial mutation-path review

Reviewed paths included:

- Booking status RPCs and browser Booking repository;
- Space definition, occupancy, housekeeping and operational mutations;
- generated Booking Tasks and generic Tasks;
- checklist work and Task completion;
- Maintenance issue create/assign/status lifecycle and maintenance reservations;
- Inventory movement/balance mutation;
- browser service/repository calls;
- generic status controls;
- same-status/idempotency paths;
- provider Realtime refresh and stale authorization behavior.

No browser direct-update path was found for Booking status, Task status/completion, Maintenance status, stock balances/movements or Booking-owned Space occupancy. Trusted server functions re-check current Location/role authority, so a stale form after membership/role revocation cannot promote frontend capability state into canonical authority.

The provider Realtime set already includes `spaces`, `bookings`, `space_reservations`, `tasks`, `task_checklist_items`, `maintenance_issues`, inventory tables and membership/scope tables. Canonical mutations therefore continue through the existing debounced bootstrap refresh path; Realtime does not replace RLS or trusted mutation authorization.

## Targeted regression coverage

`src/__tests__/operationalIntegrityPhase4CrossDomainAuthority.test.ts` contains 9 focused cases:

1. generic Space activation cannot clear an active critical Maintenance block;
2. standalone `unavailable` survives critical Maintenance creation/resolution;
3. standalone `maintenance` survives critical Maintenance creation/resolution;
4. an originally active Space is restored only when Maintenance provenance shows the critical issue applied the projection;
5. standalone housekeeping Task completion cannot clean a Booking-governed turnover Space;
6. unrelated standalone housekeeping Task still cleans an ungoverned Space;
7. canonical `booking_post_checkout` still cleans every governed Booking Space;
8. Maintenance role cannot manufacture Booking occupancy or Booking lifecycle state;
9. legitimate standalone manager Space operations remain available without a Maintenance block.

Existing Phase 1/2/3, Authorization, database integrity and provider lifecycle tests remain part of the full CI Test/Vitest runs.

## Validation

Validated implementation/test SHA `1efd56c84fde8099f1e5ce3b8960e68c43dac35c` with CI #260:

- native PostgreSQL migration replay/concurrency: **PASS**;
- dependency install: **PASS**;
- lint / TypeScript validation: **PASS**;
- full Test suite: **PASS**;
- Vitest: **PASS**;
- dependency audit: **PASS**;
- production build: **PASS**;
- hosted Authorization Phase 1 integration: **SKIPPED by the existing workflow condition**.

No hosted migration was applied and no production deployment was performed.

## Phase 4 conclusion

Cross-domain lifecycle authority now follows the intended rule: broad operational access does not let one domain directly manufacture another domain's canonical lifecycle state. Legitimate standalone Space and Task operations remain functional, while Booking turnover, Booking occupancy, Maintenance critical blocking and Inventory balances retain their owning trusted lifecycles.

Phase 4 stops here. PR #31 remains unmerged and undeployed.
