# LOM — Independent Final Authorization Review

Date: 2026-09-12.

**Final status: PASS WITH FIXES — for the reviewed PR, with three documented P2 residual findings.**

The answer for the unchanged starting `main` is **yes**: two concrete P1 defects remained after Phases 1–4. Both are reproduced and fixed on the review branch. This is not a clean bill of health for the unchanged hosted application: the branch has not been merged, the frontend has not been deployed, and the new migration has not been applied to the hosted database.

## Revision and reviewer

- Repository: `chuotbeo8x/lom-the18thplace`.
- Starting and rechecked `main`: `56ea54fef50e1689464f72715ccf950fc024a724`.
- Reviewer: Codex, independent adversarial review. Astra was the requested model; an exact runtime model identifier is not exposed to this session. No separate model/sub-agent review is claimed.
- Branch: `codex/auth-independent-final-review`.
- [Draft PR #26](https://github.com/chuotbeo8x/lom-the18thplace/pull/26).
- Final implementation/test SHA: `37be3c4582f52538a8f384ac28eac890726b8051`.
- [Full passing CI #243](https://github.com/chuotbeo8x/lom-the18thplace/actions/runs/34712028363).
- This report is a report-only closure after that verified SHA. The exact enclosing report-commit SHA is returned in the review closeout.

All 174 starting repository blobs were retrieved at the pinned SHA and checked against their Git blob hashes. This workspace used a verified source snapshot and GitHub Git-data operations, not a locally cloned Git history. Only `src/App.tsx` differs among the original source files; the migration, two test files and this report are additions.

## Sources and authoritative boundaries inspected

The four required reports were treated as claims, then compared with code and database behavior:

- `AUTHORIZATION_PHASE1_READ_VISIBILITY_REPORT.md`.
- `AUTHORIZATION_PHASE2_ACTION_BOUNDARIES_REPORT.md`.
- `AUTHORIZATION_PHASE3_INVENTORY_ROLE_BOUNDARIES_REPORT.md`.
- `AUTHORIZATION_PHASE4_FINAL_ACCEPTANCE_REPORT.md`.

Implementation inspection covered the 30 starting migrations, including the final effective definitions after replacements; `docs/CODEX_START_HERE.md` and the linked architecture, integrity, frontend, audit and migration guidance; `supabase/functions/staff-account/*`; `src/App.tsx`; `AppShell`; the shared context/provider; bootstrap/auth/refresh services; permission and domain action services; every Supabase repository/reader/mapper; and the relevant Today, Location Overview, People, Space, Booking, Calendar, Task, Maintenance, Asset and Inventory views and dialogs.

Key SQL boundaries inspected were `has_location_role`, `can_access_location`, `is_org_admin`, the five `read_*_for_app` projections, Space RPCs, Task creation/update/checklist/completion RPCs, Maintenance report/assign/status RPCs, Booking creation/update/status and generated Task functions, `record_stock_movement`, `update_location_operational`, profile/access/invitation/bootstrap functions, staff-account prepare/finish, scope/reference triggers, grants, policies and Realtime publication settings.

The hosted project `nuqvsubteppsopuubgza` was inspected independently. It still has 30 migrations, ending at hosted version `20260910234315 authorization_phase3_inventory_role_boundaries`. Repository and hosted versions differ for the authorization migration filenames as documented in migration history. Hosted tests used synthetic transactional fixtures, an existing Auth subject selected internally, `SET LOCAL ROLE authenticated`, and rollback. No Auth identity was created or modified.

## Findings

### P0

None reproduced.

### P1-1 — Guest identity leaked through generated Task titles — fixed in PR

`private.ensure_booking_operational_tasks` copied `bookings.customer_name` into both arrival and turnover Task titles. The Task SELECT policy permits local members to read Tasks, and bootstrap loads those rows even for Accountant. Restricting Booking reads therefore did not prevent guest identity from reaching these callers.

Hosted reproduction created a real Booking through `public.create_booking_with_spaces`, then read as Accountant in the assigned Location:

```text
raw Booking rows: 0
read_bookings_for_app: []
Task title: Pre-arrival inspection & turnover for PRIVATE_REVIEW_GUEST_20260912
Task title: Post-checkout housekeeping & space reset (PRIVATE_REVIEW_GUEST_20260912)
```

The same automatic copy exposes identity to Housekeeping, Maintenance and Collaborator; the native matrix also reproduced it for `maintenance + accountant`. This is a server-delivered field leak, independent of whether a navigation item is hidden.

Fix: `20260912104132_authorization_independent_final_review.sql` replaces the generator with neutral titles. Existing generated arrival/turnover titles, including completed/cancelled history, are reset to those safe labels. Space context remains in descriptions. IDs, Booking linkage, assignees, checklist, due dates, status, completion notes/timestamps and audit history are preserved; normal row `updated_at` changes are expected. Manual Task titles are not rewritten. Existing custom titles on these two generated system Task types are reset as part of removing historical copied identity.

The unused frontend `generateOperationalTasksForBooking` helper still contains legacy labels; repository call-site inspection found no production caller or persistence path. It was not refactored speculatively.

Regression evidence: six restricted-role payload cases, Booking edit/regeneration, historical backfill with lifecycle/checklist/history preservation, and immediate read/mutation denial after last-Location revocation. The historical test executes the old generator and observes the leak before applying the new SQL.

### P1-2 — Canonical authorization refresh retained old editor data and controls — fixed in PR

`MainRouter` keyed mounted screen state only by selected Location or `all`. Realtime bootstrap can replace the canonical role/Location snapshot while the same screen remains mounted. A focus check can then see the already-updated membership as current and leave the old child state intact.

Two rendered reproductions failed on starting application code in [CI #241](https://github.com/chuotbeo8x/lom-the18thplace/actions/runs/34689069904):

1. Maintenance assigned to A and B opens Asset B in the global Assets screen. A canonical refresh removes B. The form still displays B's private supplier value although B's rows have disappeared from the provider.
2. `location_manager + maintenance` opens a Maintenance assignment dialog. Roles reduce to Maintenance. The same screen remains available and the manager-only assignment dialog remains visible.

Database enforcement was not bypassed by these dialogs. The defect is retained revoked data/authority projection, not proof of a successful unauthorized write.

Fix: the screen key now includes Organization, current Person, status, sorted roles, sorted assignments, the authorized Location set and selection. A changed authority discards old entity/modal state; ordinary data refresh and reordered equivalent sets preserve unsaved edits. Both failing cases and the preservation control pass after the fix.

### P2 — documented, not automatically fixed

| ID | Concrete residual finding | Evidence and impact |
| --- | --- | --- |
| P2-1 | Existing Task reassignment is missing from the UI. | `TasksView` supports assignee selection only while creating a Task. It never calls the existing `updateTask` action, and no other production view calls it. Generated Booking Tasks start unassigned. Managers can use the trusted backend assignment operation, but cannot delegate/reassign existing Tasks through the current board. This limits the Phase 4 claim of complete Task assignment workflow preservation. |
| P2-2 | Collaborator cannot complete an assigned post-checkout Task through the UI. | `canCompleteTask` requires a matching checked-out Booking in the browser array, while Collaborator's Booking projection is intentionally empty. Hosted SQL confirmed that an assigned Collaborator can successfully complete that checked-out turnover Task through the authoritative RPC with `read_bookings_for_app = []`. The Task board's completion button remains disabled. No extra Booking data should be exposed merely to solve this UX gap. |
| P2-3 | Maintenance same-status RPC leaks a limited status signal outside Location scope. | The effective `private.set_maintenance_issue_status` returns when requested status equals current status before checking manager/technician authority. With a known sibling issue UUID, Accountant and all four reviewed combinations received success for `resolved` on an already-resolved sibling issue. The early return performs no lifecycle mutation or block release, but distinguishes a matching status from rejected alternatives. This is a low-severity information/success-response defect; blanket claims that every unauthorized RPC call rejects are not preserved. |

These findings remain visible in the final result. P2-1/P2-2 are missing workflows, not new authority requirements. P2-3 does not yield row contents, a valid unauthorized transition or a critical-block bypass. They were documented under the requested P2 decision rule rather than expanding this review into a further implementation phase.

## Prior phase claims and boundary results

| Area | Independent result |
| --- | --- |
| Phase 1 read minimization | Raw RLS and the established projections are preserved, but its overall no-Booking-PII claim was false through generated Tasks (P1-1). Fixed in PR. |
| Phase 2 Space/Task/Maintenance writes | Actual structural, assignment and lifecycle mutation restrictions are preserved. P2-3 qualifies RPC rejection semantics; P2-1/P2-2 qualify frontend workflow completeness. |
| Phase 3 Inventory/Location Manager/Accountant | Catalog, movement-type, endpoint, direct-DML and local manager boundaries are preserved. Accountant gains no Finance-derived mutation surface. The inherited guest-identity claim required P1-1's fix. |
| Phase 4 navigation/session/UI | Primary/mobile/local navigation and screen resolution are preserved. Full editor convergence was not preserved (P1-2); two legitimate Task workflows remain limited (P2-1/P2-2). |

- **People/access:** raw coworker profiles/memberships/invitations are not broadly readable. Restricted directory projections omit coworker email/phone, Auth IDs and membership internals. Self hydration is retained. Location Manager's richer operational directory stays local, including intersection of coworker Location assignments. People/access administration remains Owner/Admin-only.
- **Booking/reservations:** full reads and lifecycle writes are limited to Owner/Admin and assigned Location Manager/Reception. Housekeeping/Maintenance receive minimized context; Security additionally receives the established guest-name presence identity. Accountant/Collaborator receive no Booking projection. Alternate repository `getById`/`getByLocation` raw reads remain subject to the tightened table policy. P1-1 closes the discovered Task side channel.
- **Activity/Assets/Maintenance/Inventory reads:** Activity is Organization-admin or assigned-manager scoped. Operational projections retain the established procurement/cost/internal-field redactions. Maintenance intentionally retains full Asset and Maintenance reads for its existing supported workflow. No alternative view or raw table path was found to defeat those redactions. Activity text submitted through `log_activity` is not proof that a canonical business mutation occurred; caller identity and scope are server-derived/checked.
- **Spaces:** definition and operational state are manager-only within scope; Housekeeping has only its housekeeping-state action. Generic APIs contain no occupancy mutation parameter. Direct Space writes are closed. Booking lifecycle owns occupancy; critical Maintenance reservations remain authoritative availability blocks.
- **Tasks:** managers administer within valid scope. Reception creates only self-assigned `guest_service` work in `todo`. Other workers cannot create arbitrary Tasks. Worker update/checklist/completion requires the exact assigned Person and current Location access. Assignees must be active and assignable locally; terminal/system linkage protections remain intact. Task completion does not replace Maintenance lifecycle resolution.
- **Maintenance:** Reception/Housekeeping/Security report only. A technician can self-assign at report creation where supported, then start/resolve assigned local work. Existing-issue assignment and close remain managerial. Cross-Location technician assignment rejects. Resolution releases critical reservations through the trusted lifecycle; no alternate direct status write was found. P2-3 is a no-op response exception.
- **Inventory:** only Owner/Admin administer Organization categories/items. Location Manager manages stock locations/thresholds only locally. Canonical types are `stock_in`, `stock_out`, `transfer`, `consumption`, `adjustment_in`, `adjustment_out`, `damaged`, `lost`; arbitrary adjustment/reconciliation aliases are not accepted. Reception/Housekeeping/Maintenance can perform only ordinary `consumption`. Security/Accountant/Collaborator cannot write stock. Both transfer endpoints must belong to the supplied authorized Location; cross-Location transfers are currently unsupported even for managers. Balance locking, history insertion and rollback stay atomic.
- **Location Manager/Accountant:** Location creation, deletion, sibling administration, Organization settings, Organization catalog and Organization-wide People administration are not inherited through broad legacy capability names. Assigned Location operational editing remains available to managers through the explicit RPC. `manageFinance`/`viewReports` do not create Booking, Inventory, Location, People, Task or Maintenance authority for Accountant. No Finance functionality was added.

## Direct backend bypass review

Hosted catalog inspection found all 21 application tables have RLS enabled; none allow anonymous SELECT. Authenticated DELETE/TRUNCATE is absent on all 21. On Bookings, reservations, Spaces, Tasks/checklists, Maintenance, balances, movement history and Activity, authenticated INSERT/UPDATE is absent at both table and column-grant levels.

Remaining direct CRUD grants were checked against effective policies and scope/reference triggers: Organization/Location governance and People/catalog writes are Organization-admin scoped; Asset writes are the established local manager/Maintenance union; stock locations/thresholds are local manager scoped. The legacy membership UPDATE grant has no matching UPDATE policy and did not constitute a writable path.

No public views/materialized views provide a definer read escape. All 28 public function signatures were inspected for execution grants. Anonymous execution is closed. Public `update_location_operational` intentionally uses SECURITY DEFINER, an empty search path, and the local role guard; `rls_auto_enable` is not callable by authenticated users. Other public wrappers use invoker semantics around checked private implementations. Staff prepare/finish helpers are not executable by anon/authenticated, and the Edge flow verifies the caller, protects elevated/shared identities, and keeps credential provisioning separate from browser data.

The hosted adversarial matrix exercised direct Task/balance/history writes for all four role combinations and Accountant: all rejected with `42501`. A denied Organization UPDATE can validly return zero affected rows under RLS; that was observed and was not counted as a successful mutation. No unauthorized canonical DML bypass was reproduced. P2-3 remains a limited RPC status signal.

## Multi-role review

The following were inspected in code, covered by the existing suites, and exercised against hosted PostgreSQL with explicit assignment to A but not B:

| Roles | Booking projection in A | Inventory in A | Task assignment / Maintenance close | Organization catalog / sibling B |
| --- | --- | --- | --- | --- |
| Location Manager + Accountant | Full, from manager | Managerial types allowed | Allowed, from manager | Denied |
| Reception + Accountant | Full, from Reception | Consumption only | Denied | Denied |
| Maintenance + Accountant | Minimized, no guest identity/notes/finance in Booking projection | Consumption only | Denied | Denied |
| Reception + Maintenance | Full, from Reception | Consumption only | Denied | Denied |

Additive roles did not expand Location scope or turn Accountant into Organization admin. The pre-fix Task title leak affected Maintenance + Accountant despite its safe Booking projection. The editor reproduction additionally used Location Manager + Maintenance reduced to Maintenance.

## Revocation and mounted-session behavior

| Change/path | Evidence and result |
| --- | --- |
| One Location removed while another remains | Real `MainRouter`/Asset form reproduction failed before P1-2 and passes after canonical context refresh. |
| Last Location removed | Hosted same-subject SQL returned zero local Tasks/Locations and an empty Booking projection. New DB regression denies completion; existing mounted provider test clears selection and shows no-Location access. |
| Role reduced | Hosted role matrix and Phase 3 tests deny former managerial writes. New rendered Maintenance dialog test confirms the old controls disappear. |
| Membership deactivated | Hosted transaction returned no Organization row, Tasks or People projection. Mounted focus test clears old provider state/channel. Own identity/bootstrap rows are not treated as operational access. |
| Account switch / sign-out / sign-in | Auth callback invalidates outstanding loads and clears data/selection; provider tests verify old-account data cannot be republished. New login bootstraps afresh behind the access gate. |
| Reload / restored view | No privileged tab is restored from storage; initial Today and centralized view resolution use current scope. This is code/component evidence, not browser reload E2E. |
| Realtime | INSERT/UPDATE events schedule a debounced canonical refresh; one channel survives ordinary refresh and is removed on unmount/account loss. App publication excludes DELETE/TRUNCATE. The separate platform messages publication is not an application-table bypass. |
| Focus / foreground / missed revocation event | Membership is revalidated on focus/visibility return and every 30 seconds while visible. Hidden tabs do not poll. Stale data can remain until revalidation; database policy does not depend on that UI delay. Errors clear the successful snapshot. |

The new editor tests mount the actual router/views with changing canonical context. They do not simulate a real WebSocket transport. Existing provider tests separately cover channel, auth-event, foreground and asynchronous refresh lifecycle.

## Validation evidence

Full existing CI passed on `37be3c4582f52538a8f384ac28eac890726b8051` in run #243:

| Gate | Result |
| --- | --- |
| TypeScript (`bun run lint`) | PASS |
| `bun test` | 312 passed, 0 failed, 38 files |
| Vitest (`bun run test`) | 312 passed, 38 files |
| Phase 1 authorization | 9/9 |
| Phase 2 authorization | 32/32 |
| Phase 3 authorization + frontend + pre-fix reproduction | 15 + 9 + 1 passed |
| Phase 4 UI/operational/Inventory | 23 + 3 + 6 passed |
| Independent review regressions | 9 database + 3 rendered UI passed |
| Provider lifecycle | 7/7 |
| Database integrity | 64/64 |
| Native PostgreSQL 17.10, 31 migrations | PASS; distinct backend connections |
| Native Booking overlap | Loser waited on winner, then `23P01`; one Booking, one reservation, two Tasks |
| Native opposing Inventory transactions | One `40P01` loser, balances 94/105, total 199, two committed movement rows, zero loser partial rows |
| Native cleanup | Server stopped and temporary directory removal verified |
| Dependency audit | 0 vulnerabilities in 336 checked packages |
| Production build | PASS; existing non-blocking chunk-size warning remains |

CI #241 intentionally reproduced the two pre-fix UI failures (301 pass / 2 fail). CI #242 passed the fixes' assertions but exposed incorrect test teardown after an expected SQL denial; rollback was moved before role reset. No application guard or assertion was weakened. CI #243 then passed everything.

A separate hosted transaction collected 83 read/action/revocation observations. It confirmed the original guest leak, required role unions, endpoint rejection, direct-DML denial, Collaborator's legitimate backend completion and the P2 same-status signal. Rollback cleanup was rechecked: zero synthetic Organization, Person and Task rows remained.

## Changes, limitations and closure

Code changes are limited to `src/App.tsx`, the new migration, and the two independent regression files. The migration filename was generated by the real Supabase CLI 2.117.0 in a temporary CI step, retrieved, then populated. That temporary workflow change was fully removed; the final CI workflow matches starting main byte-for-byte. No policy, grant, canonical relationship, financial/stock algorithm, Auth setting or provisioning implementation was weakened or redesigned.

**NOT PROVEN:** a real nine-role browser/password-session → PostgREST → Realtime WebSocket matrix, physical mobile behavior, real browser reload/account switching for every role, and deployed behavior after this migration. The branch-specific historical signup/SMTP fixture step was skipped, not silently counted as a pass. Tests ran on the existing GitHub CI runner because this workspace lacks Bun/PostgreSQL/dependencies; local execution is not claimed. Hosted role/JWT-subject SQL simulation is database-boundary evidence, not Auth credential or HTTP transport E2E.

The externally configured list of exposed API schemas was not proven through an HTTP probe; private helpers are not public RPC wrappers in the reviewed schema. No new hosted migration was applied, so hosted data still has the pre-fix generator. Applying the PR's migration and deploying its frontend would require later authorization. The three P2 findings above remain unresolved and this report does not claim zero residual defects. The pre-existing Auth leaked-password-protection advisor warning remains unchanged and outside this review's role/Location fixes.

The independent review is complete at the stated evidence levels. No merge, deploy or Authorization Phase 5 was performed.
