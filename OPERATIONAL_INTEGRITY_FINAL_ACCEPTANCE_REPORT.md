# Operational Workflow Integrity — Phase 5 Final Acceptance

## Decision

**FAIL / NOT COMPLETE** — the existing hosted system cannot receive final acceptance. Two P1 defects were reproduced on exact current main and narrowly fixed in this PR. The hosted system still lacks all five merged Operational Phase 1–4 migrations, and an authenticated, rollback-only hosted reproduction confirms that critical Maintenance reporting still fails during a stay. The proposed code passes local regression validation; exact-code CI results are recorded below. No merge or deployment was performed.

The guest lifecycle is verified at the database/RPC and component/provider test layers on the proposed code. A complete hosted Auth → UI → RPC → PostgreSQL → Realtime journey, with the required reload points, is **NOT PROVEN**. Passing automated tests is not represented as passing that runtime acceptance.

## Repository and starting point

- Repository: `chuotbeo8x/lom-the18thplace`.
- Starting main SHA: `6b5f499ba7428b589d5f99bb6e50127efa5854a6`.
- Starting tree: `dd32b030a6fa06dc21d0513043e5eaa2b1f1d41f`.
- Branch: `codex/operational-integrity-phase5-final-acceptance`.
- GitHub confirmed Operational Phases 1–4 PRs #28, #29, #30 and #31 merged. Their successive merge SHAs were `65eda767f5507839b5db0abd49a5a81e37537faa`, `8cc12ab2395eda5c737f25e24a8a9623ce57e9fe`, `97c6df03188eca9151fff7026e480dd5a7e8fdaa` and the starting main above.
- Every starting file blob and the complete local tree were checked against that GitHub commit; an older local working copy was not treated as current main.
- Final code/test SHA: `b357f8fd42b13995258f819fde68c01ac33e13b1`.
- Draft PR: [#32](https://github.com/chuotbeo8x/lom-the18thplace/pull/32), against `main`.
- Exact-code CI: [run #264](https://github.com/chuotbeo8x/lom-the18thplace/actions/runs/34749747884). The later report-only commit does not change the tested implementation. Its final SHA is the PR head recorded in the PR description and delivery message; a committed file cannot contain its own Git object hash.

## Reproduced findings

### F1 — P1: critical Maintenance cannot be reported during an existing reservation/stay

On exact starting main, the public Booking RPC created a Booking for `now() - 1 hour` through `now() + 2 days`. Confirmation, legitimate pre-arrival completion and check-in produced `checked_in / occupied / clean`. Calling the authorized public `create_maintenance_issue` with severity `critical` then raised `23P01`, `space_reservations_space_id_during_excl`. The transaction left **zero issues, zero repair Tasks and zero maintenance blocks**. The real incident could not be recorded.

Cause: the issue RPC unconditionally attempted an active maintenance reservation `[now(), infinity)`, conflicting with the guest's existing active reservation. Previous isolated tests created Maintenance on an unreserved Space or inserted an issue fixture directly, which did not exercise this public-RPC journey.

Fix:

- Preserve the original exclusion constraint and all Booking reservations.
- Record the critical Issue and its normal repair Task. Reserve only the currently unreserved portions of its blocking interval.
- The existing unresolved critical Issue and Space operational state remain canonical safety signals, including during occupied dates.
- A private reservation trigger locks the Space and rejects new active Booking reservations overlapping an unresolved critical Issue's interval, including dates released by checkout/cancellation/no-show. Unchanged existing commitments may remain; the existing check-in readiness RPC still rejects arrival.
- Preserve the original incident time boundary: a historical Booking entirely before the incident remains admissible. Preserve existing reservation IDs/ranges on guest-detail-only edits, so an occupied guest's contact details remain editable during the incident. Both cases first failed against the initial proposed fix and passed after its narrow correction.
- Keep generic Space activation blocked by unresolved critical Issues even if a Booking occupies the entire relevant reservation interval.
- Preserve critical-block restoration provenance across multiple incidents; only the last resolved incident may restore an originally active Space. Standalone `unavailable`/`maintenance` states remain intact.
- New helper/trigger functions are private and have no authenticated/anonymous EXECUTE grant. No RLS/grant/Booking exclusion weakening.

### F2 — P1: generated Booking work cannot be assigned through Tasks UI

Actual generated `booking_pre_arrival` and `booking_post_checkout` Tasks start unassigned. An assigned-only Housekeeping worker cannot complete them. The existing Tasks view exposed assignee selection only when creating a separate Task; it had no control to assign the canonical generated Task. The existing `updateTask -> update_task_core` boundary already supported this operation.

Fix: add scoped manager assignment of nonterminal generated Booking Tasks in the existing Kanban/list assignee area. It calls the existing trusted Task action, preserves Task identity/linkage/status and filters active, eligible workers at the Task's Location. Worker/read-only roles receive no assignment control. Provider refresh/revocation removes controls appropriately. No separate Task or new lifecycle is created.

### Severity summary

- P0: 0 reproduced.
- P1: 2 reproduced, 2 fixed in proposed code; hosted application remains pending.
- P2: no additional reproduced operational defect requiring a code change. Evidence limitations and existing product backlog are listed separately below.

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

Additional new scenarios cover Security reporting without lifecycle escalation; two critical incidents; maintenance blocking after checkout; confirmed cancellation, confirmed no-show and pending no-show while critical Maintenance remains; historical Booking admission; guest-contact edits during a critical stay; private-helper privilege denial; and Location/role/membership revocation before a stale assigned-worker action.

Canonical state and required alternatives are covered as follows. These are database replay assertions and source/component contracts; they are not screenshots or live hosted UI observations.

| Scenario / point | Canonical result and authority evidence | UI/provider evidence |
| --- | --- | --- |
| Create and reserve | `pending`; one active canonical reservation per Space; one preparation Task and one blocked turnover Task per Booking; Reception public RPC | Existing Booking mutation/provider tests |
| Confirm / work due | `confirmed`; preparation incomplete blocks arrival; generator sets preparation due at `start_at - 2 hours`; completion before confirmation is rejected | Existing Booking/Today operational projections; due-time rule also inspected in SQL |
| Preparation and readiness | Manager assigns existing Task; assigned Housekeeping completes; any present checklist must be complete; trusted readiness derives from every Space and canonical Task | New mounted assignment tests; existing readiness projection tests |
| Dirty / incomplete / critical / occupied / one unready Space | Every check-in attempt fails closed in unchanged Phase 1 database tests | Existing readiness blockers; UI is not the authority |
| Arrival / stay | Booking `checked_in`; intended Spaces `occupied`; Housekeeping cannot perform Booking check-in | Existing Booking/Space projections; exact browser restoration not proven |
| Critical issue during stay | Issue plus one repair Task persists; original Booking reservations and occupancy stay intact; technician starts/resolves; manager alone closes among those two roles | Existing Maintenance authority components; successful live hosted report not proven |
| Checkout | Booking `checked_out`; all intended reservations inactive; Spaces `vacant + dirty`; existing turnover activated once | Phase 2 checkout/turnover projections |
| Turnover | Direct or unrelated Task clean bypass denied; authorized canonical turnover completion cleans all intended Spaces; retry has one completion Activity | New generated-task assignment and existing Task/Space projections |
| Confirmed → cancelled | Reservations released; obsolete open work cancelled; completed history and Task IDs retained; no manufactured checkout/occupancy | Phase 3 Calendar/Today terminal projections |
| Confirmed/pending → no_show | Equivalent release and obsolete-work convergence; Space remains truthful; unresolved Maintenance still blocks; no checkout effect | Phase 3 terminal projections and Realtime table contract |
| Revocation while mounted | Backend rejects after Location removal, role reduction or membership deactivation; Task remains `todo`; RLS removes inaccessible data | Mounted editor/provider tests clear stale controls/data and revalidate on focus |
| Activity and retries | Joined journey has three Booking status changes, one turnover completion Activity after two calls, and exactly two generated Booking Tasks | Existing Activity visibility/redaction and refresh contracts |

The existing Phase 1–4 suites are rerun unchanged for dirty/preparation-incomplete/critical/occupied/one-unready-Space check-in rejection; checklist guards; all-Space turnover; terminal convergence and completed history; direct-DML denial; standalone housekeeping; Maintenance provenance; and idempotency.

Generated Booking Tasks currently contain zero default checklist items. This acceptance does not pretend that fixture-added checklist rows are a shipped checklist template. Completion remains the authorized worker/manager's recorded attestation; existing tests separately verify that any canonical checklist items present must be completed.

## Roles, scope and UI/provider evidence

Owner, Location Manager, Reception, Housekeeping, Maintenance, Security and Collaborator are exercised by the full database/authorization and mounted component suites. Accountant is exercised for existing read-only projection boundaries. Authorization Phases 1–4 and the independent authorization regressions remain in the complete test run.

| Role | Exercised boundary |
| --- | --- |
| `owner` | Organization-wide authorized management, incident reporting, scoped canonical actions; no privileged bypass of readiness/turnover guards |
| `location_manager` | Assigned-Location management, generated Task assignment and Maintenance closure; other Location isolation |
| `reception` | Booking creation/confirmation/check-in/checkout; full necessary Booking projection; no Task assignment administration |
| `housekeeping` | Assigned Task work, denied unassigned completion and Booking transition; redacted Booking projection |
| `maintenance` | Assigned technician start/resolve, denied manager close and Booking occupancy mutation |
| `security` | Critical issue reporting without assignment/lifecycle escalation; restricted presence projection |
| `collaborator` | Restricted assigned work/read boundaries; no Booking rows or generated Task assignment administration |
| `accountant` | Relevant read-only boundaries; no Booking rows or operational assignment/write authority |

The joined scenario uses separate identities where stated; it does not claim that every role executed every step. Location/Organization isolation, multi-role unions and revoked-membership visibility are exercised in the dedicated authorization suites.

Evidence levels are distinct:

- Database/RLS/RPC/Activity: actual PostgreSQL-compatible PGlite database replay, synthetic users and `authenticated` role/JWT-claim semantics; not real Auth password sessions.
- Mounted UI: React component tests, including generated Task assignment and removal after scope/role reduction. Existing MainRouter/provider tests verify account changes, Location removal, role reduction, membership loss, listener cleanup, focus restoration and failed-refresh clearing.
- Realtime: existing provider event/refresh tests and publication contract coverage. These are not a hosted WebSocket/two-browser proof.
- Reload/session restoration at `confirmed-not-ready`, `ready`, `checked_in`, `checked_out-turnover-incomplete`: canonical states are exercised in database tests; fresh authenticated browser restoration of those exact states is **NOT PROVEN**.
- Browser: the real browser connected, but both `http://127.0.0.1:3000` and `http://localhost:3000` returned `net::ERR_BLOCKED_BY_CLIENT`. The local Vite server started successfully on loopback. No authenticated workflow was performed in that browser.
- Desktop/mobile viewport UAT and physical-device mobile: **NOT PROVEN**. Responsive regression tests are component/source coverage only.

## Validation

| Gate | Result |
| --- | --- |
| Starting-main Vitest | 359/359, 46 files |
| New joined database acceptance before fix | 6 failed, 3 passed; expected critical-report failures |
| New Task UI regression before fix | 3 failed, 6 passed; missing generated assignment control |
| Joined database + Phase 4 + database integrity after fix | 82/82 |
| New Task UI after fix | 9/9 |
| Initial fixes, exact-code CI #262 | Bun + Vitest 377/377 each; native concurrency, lint, audit and build PASS |
| Pending no-show/private-helper additions, CI #263 | Bun + Vitest 379/379 each; native concurrency, lint, audit and build PASS |
| Admission-preservation regressions before correction | 2 failed, 11 passed; contact edit and historical Booking incorrectly blocked |
| Final database acceptance + database integrity | 77/77 |
| Complete local Vitest on final code | 381/381, 48 files |
| TypeScript/lint | PASS |
| Final code Bun | PASS: 381 tests, 0 failures, 1,187 assertions, 48 files; Bun 1.4.2 |
| Final code Vitest | PASS: 381/381, 48 files |
| Dependency audit | PASS: no vulnerabilities found, 336 packages checked |
| Production build | PASS; pre-existing large-chunk warning only |
| Final code native PostgreSQL concurrency | PASS in run #264; detailed results below |

The full unfiltered suite includes Authorization Phases 1–4, independent authorization regressions, Operational Integrity Phases 1–4, database integrity, provider/revocation lifecycle, stale-edit protections, responsive regressions and existing presentation/inventory/dependency checks. No existing test or CI gate was removed, skipped manually or weakened. Native PostgreSQL and Bun were run by the repository's existing Windows CI runner; local PGlite is not claimed as native concurrency.

Native audit evidence uses separate sessions, verifies real blocking through `pg_blocking_pids`, and replays all **38 migrations** into an isolated PostgreSQL **17.10** instance:

- Overlapping Booking race: PID **42844** wins, PID **48872** waits and loses with `23P01`; exactly **1 Booking, 1 reservation, 2 generated Tasks**.
- Concurrent completion of the same preparation Task: **2 calls, 1 completion Activity**.
- Booking takes Space lock first, critical report waits: both commit; **1 original Booking reservation, 1 repair Task, 0 overlapping active reservations**.
- Critical report takes Space lock first, new Booking waits: Booking rejected with `23P01`; **0 partial Bookings, 0 partial generated Tasks**.
- Existing stock deadlock/rollback scenario: transaction A loses with `40P01`, B commits; balances **[105, 94]**, total **199**, **2 committed movement rows**, **0 loser partial rows**. Neither the stock logic nor its original assertions were changed.
- Audit reports `NATIVE_AUDIT_PASS`, stops the instance and verifies cleanup with `NATIVE_AUDIT_CLEANUP_VERIFIED`.

The workflow's hosted Authorization Phase 1 step is conditional on a different branch name and is **skipped** here. Its skipped status is not hosted acceptance evidence.

## Hosted Supabase and migrations

Project: `nuqvsubteppsopuubgza`, ACTIVE_HEALTHY, PostgreSQL 17.6.

Hosted inspection found **32 applied migrations**, ending with `20260912191928 maintenance_status_oracle_hardening`. `private.booking_check_in_readiness(uuid)` is absent. Hosted data included 3 Organizations, 4 Locations, 3 Spaces, 3 Bookings, 0 Tasks, 2 Maintenance Issues and 4 Auth users at inspection time.

An isolated, rollback-only hosted transaction also reproduced F1 using the public RPCs under `authenticated` and an existing Auth user's JWT claim, with synthetic Organization/Location/Person/Space data. After check-in, the critical report raised `23P01`; canonical state remained **Booking `checked_in`, Space `occupied`, Issue count 0, repair Task count 0**. This is native hosted PostgreSQL/RPC evidence, not a password login or PostgREST/browser session. A follow-up query confirmed **0 fixture Organizations, Locations, People, Spaces, Bookings and Issues** after rollback, with **4 Auth users and 32 migrations** unchanged. No Auth user was created.

Five already-merged Operational migrations are absent from hosted history:

- `20260913093000_operational_integrity_phase1_booking_readiness.sql`
- `20260913100000_operational_integrity_phase2_checkout_turnover.sql`
- `20260913110000_operational_integrity_phase3_cancel_noshow.sql`
- `20260913123000_operational_integrity_phase4_cross_domain_authority.sql`
- `20260913123500_operational_integrity_phase4_maintenance_space_provenance.sql`

This branch adds `20260913130000_operational_integrity_phase5_occupied_maintenance.sql`. It was created using Supabase CLI `migration new`, then ordered after the merged Phase 1–4 filenames (whose version names are later than the CLI's current timestamp). It has not been applied to hosted Supabase.

**Hosted migrations applied by Phase 5: none.** No application/Edge Function deployment, Auth configuration change, merge or committed hosted data mutation was performed. The task says not to deploy; the current hosted schema was therefore not upgraded and cannot be represented as the audited current-main runtime. There are **six unapplied migrations** including this proposed fix.

Security Advisor was run after authoring the database fix. It inspected the **unchanged hosted schema**, not the unapplied migration, and reported the two pre-existing warnings: intentional authenticated `public.update_location_operational` SECURITY DEFINER entry point, and disabled leaked-password protection. Remediation references: [function execution lint](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable), [password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). A post-application Advisor run remains required before hosted acceptance.

## Code change scope

Only six files differ from starting main: this report; one narrow Maintenance/reservation migration; the existing Tasks view assignment control; two final acceptance test files; and meaningful additions to the existing native concurrency audit. No dependency/lockfile, RLS policy, Booking exclusion constraint, workflow configuration or unrelated production component was changed. Task/Maintenance authority remains in the existing trusted RPCs.

## Remaining blockers and NOT PROVEN

Release/acceptance blockers:

1. F1 is reproduced on hosted and remains unresolved there. The Phase 1–4 migration chain plus Phase 5 fix are unapplied; the reviewed runtime does not match hosted.
2. The fixed runtime has no complete hosted Auth/PostgREST/Realtime lifecycle acceptance evidence. Post-application Security Advisor validation also remains outstanding.

Explicitly **NOT PROVEN**: real authenticated desktop/responsive browser UAT; live multi-client Realtime convergence; live revocation while an authenticated operational form is mounted; and browser reload/session restoration at confirmed-but-not-ready, ready, checked-in and checked-out-with-turnover-incomplete. Component/provider/database tests provide narrower evidence for these behaviors. No physical device was tested.

## Separate product backlog and non-goals

Physical-device Android UAT; pre-existing Auth password-protection setting; optional default preparation/turnover checklist templates; and the existing build chunk-size warning are separate from the reproduced operational defects. This phase adds no Finance workflow, generic workflow engine, module, redesign or subsequent Operational Integrity phase.

Final status: **FAIL / NOT COMPLETE**. Stop at this report and draft PR. No merge or deployment performed.
