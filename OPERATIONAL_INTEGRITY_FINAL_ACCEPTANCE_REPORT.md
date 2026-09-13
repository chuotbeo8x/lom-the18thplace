# Operational Workflow Integrity — Phase 5 Final Acceptance

## Decision

**FAIL / NOT COMPLETE** — final hosted/runtime acceptance is not proven. Two reproduced P1 defects are fixed on this branch and local regression validation passes. Native PostgreSQL/Bun/dependency validation on the exact branch is pending CI at this report checkpoint. No merge or deployment is authorized or performed.

## Repository and starting point

- Repository: `chuotbeo8x/lom-the18thplace`.
- Starting main SHA: `6b5f499ba7428b589d5f99bb6e50127efa5854a6`.
- Starting tree: `dd32b030a6fa06dc21d0513043e5eaa2b1f1d41f`.
- Branch: `codex/operational-integrity-phase5-final-acceptance`.
- GitHub confirmed Operational Phases 1–4 PRs #28, #29, #30 and #31 merged. Their successive merge SHAs were `65eda767f5507839b5db0abd49a5a81e37537faa`, `8cc12ab2395eda5c737f25e24a8a9623ce57e9fe`, `97c6df03188eca9151fff7026e480dd5a7e8fdaa` and the starting main above.
- Every starting file blob and the complete local tree were checked against that GitHub commit; an older local working copy was not treated as current main.
- Implementation/final SHA and PR: to be recorded after publishing this review branch and completing CI. The report itself cannot contain its own Git object hash; final report-head identity is supplied by PR metadata.

## Reproduced findings

### F1 — P1: critical Maintenance cannot be reported during an existing reservation/stay

On exact starting main, the public Booking RPC created a Booking for `now() - 1 hour` through `now() + 2 days`. Confirmation, legitimate pre-arrival completion and check-in produced `checked_in / occupied / clean`. Calling the authorized public `create_maintenance_issue` with severity `critical` then raised `23P01`, `space_reservations_space_id_during_excl`. The transaction left **zero issues, zero repair Tasks and zero maintenance blocks**. The real incident could not be recorded.

Cause: the issue RPC unconditionally attempted an active maintenance reservation `[now(), infinity)`, conflicting with the guest's existing active reservation. Previous isolated tests created Maintenance on an unreserved Space or inserted an issue fixture directly, which did not exercise this public-RPC journey.

Fix:

- Preserve the original exclusion constraint and all Booking reservations.
- Record the critical Issue and its normal repair Task. Reserve only the currently unreserved portions of its blocking interval.
- The existing unresolved critical Issue and Space operational state remain canonical safety signals, including during occupied dates.
- A private reservation trigger locks the Space and rejects new active Booking reservations while a critical Issue is unresolved, including dates released by checkout/cancellation/no-show. Unchanged existing commitments may remain; the existing check-in readiness RPC still rejects arrival.
- Keep generic Space activation blocked by unresolved critical Issues even if a Booking occupies the entire relevant reservation interval.
- Preserve critical-block restoration provenance across multiple incidents; only the last resolved incident may restore an originally active Space. Standalone `unavailable`/`maintenance` states remain intact.
- New helper/trigger functions are private and have no authenticated/anonymous EXECUTE grant. No RLS/grant/Booking exclusion weakening.

### F2 — P1: generated Booking work cannot be assigned through Tasks UI

Actual generated `booking_pre_arrival` and `booking_post_checkout` Tasks start unassigned. An assigned-only Housekeeping worker cannot complete them. The existing Tasks view exposed assignee selection only when creating a separate Task; it had no control to assign the canonical generated Task. The existing `updateTask -> update_task_core` boundary already supported this operation.

Fix: add scoped manager assignment of nonterminal generated Booking Tasks in the existing Kanban/list assignee area. It calls the existing trusted Task action, preserves Task identity/linkage/status and filters active, eligible workers at the Task's Location. Worker/read-only roles receive no assignment control. Provider refresh/revocation removes controls appropriately. No separate Task or new lifecycle is created.

### Severity summary

- P0: 0 reproduced.
- P1: 2 reproduced, 2 fixed in proposed code; hosted application remains pending.
- P2: no additional confirmed release-blocking operational defect classified at this checkpoint.

## Exact guest lifecycle evidence

`operationalIntegrityFinalAcceptance.test.ts` exercises a joined public-RPC journey with two Spaces and separate Reception, Location Manager, Housekeeping and Maintenance identities:

1. Reception creates Booking: canonical Booking `pending`, two active reservations, exactly one generated preparation and one blocked turnover Task.
2. Reception confirms: premature check-in fails on incomplete preparation.
3. Unassigned Housekeeping completion fails. Location Manager assigns the existing generated Tasks via `update_task_core`.
4. Assigned Housekeeping completes preparation; Housekeeping cannot check in the Booking.
5. Reception checks in: both Spaces become occupied.
6. Critical Maintenance is reported on an occupied Space through the public RPC. Booking remains checked in and both original reservations remain active.
7. Assigned technician starts/resolves the issue; technician closure is denied; manager closes. Maintenance resolution restores only its operational projection, never Booking occupancy or unrelated repair-Task completion.
8. Reception checks out: both reservations inactive, both Spaces vacant and dirty, existing turnover activated.
9. Direct housekeeping `clean` fails while turnover is incomplete.
10. Assigned Housekeeping completes the canonical turnover Task: both Spaces become clean and stay vacant. A repeated completion produces exactly one `TASK_COMPLETED` Activity and no duplicate generated Task.

Additional new scenarios cover Security reporting without lifecycle escalation; two critical incidents; maintenance blocking after checkout; cancellation and no-show while critical Maintenance remains; and Location/role/membership revocation before a stale assigned-worker action.

The existing Phase 1–4 suites are rerun unchanged for dirty/preparation-incomplete/critical/occupied/one-unready-Space check-in rejection; checklist guards; all-Space turnover; terminal convergence and completed history; direct-DML denial; standalone housekeeping; Maintenance provenance; and idempotency.

Generated Booking Tasks currently contain zero default checklist items. This acceptance does not pretend that fixture-added checklist rows are a shipped checklist template. Completion remains the authorized worker/manager's recorded attestation; existing tests separately verify that any canonical checklist items present must be completed.

## Roles, scope and UI/provider evidence

Owner, Location Manager, Reception, Housekeeping, Maintenance, Security and Collaborator are exercised by the full database/authorization and mounted component suites. Accountant is exercised for existing read-only projection boundaries. Authorization Phases 1–4 and the independent authorization regressions remain in the complete test run.

Evidence levels are distinct:

- Database/RLS/RPC/Activity: actual PostgreSQL-compatible PGlite database replay, synthetic users and `authenticated` role/JWT-claim semantics; not real Auth password sessions.
- Mounted UI: React component tests, including generated Task assignment and removal after scope/role reduction. Existing MainRouter/provider tests verify account changes, Location removal, role reduction, membership loss, listener cleanup, focus restoration and failed-refresh clearing.
- Realtime: existing provider event/refresh tests and publication contract coverage. These are not a hosted WebSocket/two-browser proof.
- Reload/session restoration at `confirmed-not-ready`, `ready`, `checked_in`, `checked_out-turnover-incomplete`: canonical states are exercised in database tests; fresh authenticated browser restoration of those exact states is **NOT PROVEN**.
- Browser: the real browser connected, but both `http://127.0.0.1:3000` and `http://localhost:3000` returned `net::ERR_BLOCKED_BY_CLIENT`. The local Vite server started successfully on loopback. No authenticated workflow was performed in that browser.
- Desktop/mobile viewport UAT and physical-device mobile: **NOT PROVEN**. Responsive regression tests are component/source coverage only.

## Validation checkpoint

| Gate | Result |
| --- | --- |
| Starting-main Vitest | 359/359, 46 files |
| New joined database acceptance before fix | 6 failed, 3 passed; expected critical-report failures |
| New Task UI regression before fix | 3 failed, 6 passed; missing generated assignment control |
| Joined database + Phase 4 + database integrity after fix | 82/82 |
| New Task UI after fix | 9/9 |
| Complete Vitest after fixes | 377/377, 48 files |
| TypeScript/lint | PASS |
| Production Vite build | PASS; pre-existing large-chunk warning |
| Bun / dependency audit / native PostgreSQL | Pending exact-branch CI |

The native audit has been extended to exercise concurrent Task completion (one effect), Booking-before-incident (both preserved), incident-before-Booking (Booking rejected, no partial generated work), and the existing overlapping-Booking winner/loser plus stock deadlock/atomic rollback checks. Native results will be recorded after the run; PGlite is not claimed as native concurrency.

## Hosted Supabase and migrations

Project: `nuqvsubteppsopuubgza`, ACTIVE_HEALTHY, PostgreSQL 17.6.

Read-only hosted verification found **32 applied migrations**, ending with `20260912191928 maintenance_status_oracle_hardening`. `private.booking_check_in_readiness(uuid)` is absent. Hosted data includes 3 Organizations, 4 Locations, 3 Spaces, 3 Bookings, 0 Tasks, 2 Maintenance Issues and 4 Auth users at inspection time.

Five already-merged Operational migrations are absent from hosted history:

- `20260913093000_operational_integrity_phase1_booking_readiness.sql`
- `20260913100000_operational_integrity_phase2_checkout_turnover.sql`
- `20260913110000_operational_integrity_phase3_cancel_noshow.sql`
- `20260913123000_operational_integrity_phase4_cross_domain_authority.sql`
- `20260913123500_operational_integrity_phase4_maintenance_space_provenance.sql`

This branch adds `20260913130000_operational_integrity_phase5_occupied_maintenance.sql`. It was created using Supabase CLI `migration new`, then ordered after the merged Phase 1–4 filenames (whose version names are later than the CLI's current timestamp). It has not been applied to hosted Supabase.

**Hosted migrations applied by Phase 5: none.** No application/Edge Function deployment, Auth configuration change, merge or production data mutation was performed. Because the current task says not to deploy, the current hosted schema is not upgraded silently and cannot be represented as the audited current-main runtime.

Security Advisor was run after authoring the database fix. It inspected the **unchanged hosted schema**, not the unapplied migration, and reported the two pre-existing warnings: intentional authenticated `public.update_location_operational` SECURITY DEFINER entry point, and disabled leaked-password protection. Remediation references: [function execution lint](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable), [password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). A post-application Advisor run remains required before hosted acceptance.

## Remaining blockers versus product backlog

Release/acceptance blockers: exact-branch native/Bun/dependency CI is pending at this checkpoint; hosted lacks the Operational migration chain; the fixed runtime has no hosted Auth/PostgREST/Realtime acceptance evidence. Final browser journey and session restoration are not proven.

Separate product backlog/non-goals: physical-device Android UAT; pre-existing Auth password-protection setting; default preparation/turnover checklist templates are not added by this phase; existing build chunk-size warning is not an operational lifecycle defect. No Finance workflows, workflow engine, module, redesign or Phase 6 are introduced.

Stop after this final acceptance report and its validation updates. Do not merge or deploy.
