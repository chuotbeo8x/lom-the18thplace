# Authorization Hardening — Phase 2: Action & Lifecycle Boundaries

## Status

**PASS WITH FIXES — closure verified.**

Phase 2 is complete on `codex/auth-phase2-action-boundaries`. The implementation narrows Space, Task and Maintenance actions so broad domain participation no longer implies structural, assignment, lifecycle or cross-Location authority.

The authoritative database boundary is verified on the hosted The 18th Place Supabase integration/UAT project. CI is green, including dedicated Phase 2 regressions, native PostgreSQL concurrency, TypeScript, dependency audit and production build.

This report does **not** claim a browser/Auth/PostgREST network E2E matrix. Hosted role verification was executed directly against the hosted PostgreSQL authorization boundary using existing Auth identities, `authenticated` role/JWT claim simulation, synthetic transactional fixtures and full rollback. No public signup, SMTP dependency or persistent test identity/data was introduced.

## Repository / branch

- Repository: `chuotbeo8x/lom-the18thplace`
- Starting `main`: `e8d24e81938735ca721b49ea72831394d42aa1d1`
- Branch: `codex/auth-phase2-action-boundaries`
- PR: #23
- Verified implementation head before report-only closure commit: `d3b7cc58e3f757414e3a3c888c85ca6aab00cb26`
- CI: #214 — **SUCCESS**

## Goal

Phase 2 answered:

> Can every authenticated role perform only the operational actions that belong to its actual responsibility and assigned Location — without broad capability names accidentally granting structural, lifecycle, assignment or cross-role authority?

The resulting rule is:

> Participation in an operational domain does not grant administration of the domain.

Organization remains the ownership boundary. Location remains the primary operational/authorization boundary for non-admin staff. Owner/Admin remain Organization-wide. Browser capability checks are UX projections only; the database/trusted RPC boundary is authoritative.

## Scope preserved

Phase 2 did not:

- redesign the role taxonomy;
- introduce a generic ACL/permission system;
- change Finance/Accountant semantics reserved for Phase 3;
- redesign Inventory authorization reserved for Phase 3;
- perform role-aware navigation redesign reserved for Phase 4;
- weaken Phase 1 read visibility;
- move Booking occupancy authority into generic Space writes;
- deploy the frontend or merge the PR.

## Findings and corrections

### Space

The previous broad `manageSpaces` concept was not sufficient to describe safe write authority. Phase 2 separates structural definition, operational state and housekeeping state.

After Phase 2:

- Owner/Admin may structurally manage Spaces Organization-wide.
- Location Manager may structurally manage Spaces only in assigned Locations.
- Housekeeping may change only housekeeping state in its assigned Location.
- Reception, Maintenance, Security, Accountant and Collaborator do not receive structural Space authority merely from operational participation.
- Maintenance-related Space availability remains lifecycle-controlled; Maintenance staff cannot arbitrarily flip generic operational status.
- Occupancy remains Booking-lifecycle-owned and cannot be changed through generic Space update.
- Direct authenticated `INSERT/UPDATE` on `public.spaces` is revoked; supported mutations go through trusted actions.

### Task

Task administration is separated from assigned work.

After Phase 2:

- Owner/Admin/Location Manager can administer the Task board inside valid scope.
- Reception may create only a self-assigned `guest_service` Task starting in `todo`.
- Housekeeping, Maintenance, Security and Collaborator do not gain arbitrary Location-wide Task creation.
- Operational workers may work/complete only Tasks assigned to their exact Person identity.
- Collaborator cannot arbitrarily edit Task definition, reassign Tasks or mutate another worker's Task.
- Assignees must be active at the Task Location.
- Cross-Location Task mutation is denied.
- Terminal Task state remains protected.
- Direct authenticated Task table writes remain closed; trusted Task actions remain authoritative.

### Maintenance

Maintenance reporting is separated from assignment and lifecycle authority.

After Phase 2:

- Reception, Housekeeping and Security may report an issue in their assigned Location.
- Report-only roles cannot assign, resolve or close issues.
- Maintenance technicians may self-assign where allowed and may start/resolve work only when assigned to the issue in the correct Location.
- A Maintenance technician cannot close a resolved issue; close remains managerial.
- Owner/Admin/Location Manager may triage, assign a valid local technician, progress and close within valid scope.
- Cross-Location technician assignment and lifecycle transitions are rejected.
- Critical Maintenance continues to block Booking availability until the trusted resolution path releases the block.
- Direct authenticated Maintenance table mutation remains closed.

## Frontend alignment

Frontend action availability was aligned to the narrower authoritative actions without turning client checks into security authority.

Key UX projections now distinguish:

- Space definition management;
- Space operational-status management;
- Space housekeeping-status work;
- Task create vs assign vs assigned-work actions;
- Maintenance report vs assign vs triage/start/resolve/close.

The shared role capability map remains for navigation/UX compatibility, while dedicated action predicates express the narrower Phase 2 actions. Database enforcement remains the source of truth.

## Dedicated regression coverage

`src/__tests__/authorizationPhase2.test.ts` covers 32 Phase 2 authorization cases, including:

- all managerial Space roles;
- all non-manager Space denials;
- Housekeeping-only housekeeping status;
- Location Manager sibling-Location denial;
- Collaborator assigned-only Task work;
- Reception self-assigned guest-service Task creation;
- arbitrary Task creation denial for operational workers;
- Location-valid Task assignee enforcement;
- cross-Location Task mutation denial;
- Maintenance report-only roles;
- assigned technician start/resolve but not close;
- manager triage/assignment/lifecycle/close;
- cross-Location technician assignment denial;
- critical-Maintenance Booking blocking/release;
- direct Maintenance DML denial;
- additive `reception + maintenance` multi-role behavior without structural or Location escape;
- explicit Phase 1 Maintenance read-boundary preservation.

## CI validation

CI #214 completed successfully on the PR merge ref containing implementation head `d3b7cc58e3f757414e3a3c888c85ca6aab00cb26`.

Results:

- Native PostgreSQL 17 concurrency audit: **PASS**
- Migrations loaded by native audit: **29**
- TypeScript/lint gate: **PASS**
- `bun test`: **243 passed / 0 failed**, 30 files, 678 expectations
- Dedicated Authorization Phase 2 suite: **32 passed**
- Vitest: **30 files / 243 tests passed**
- Dependency audit: **no vulnerabilities found** in 336 checked packages
- Production build: **PASS**

The historical Phase 1 hosted CI step is branch-specific and was skipped on this Phase 2 branch as intended; Phase 2 hosted verification was performed manually against the current integration/UAT database instead of reintroducing the old public-signup fixture dependency.

## Hosted Supabase migration

The semantic Phase 2 migration is present on the active The 18th Place Supabase integration/UAT project.

- Repository migration: `supabase/migrations/20260910215000_authorization_phase2_action_boundaries.sql`
- Hosted migration history version: `20260910224153`
- Semantic migration name: `authorization_phase2_action_boundaries`
- Project status during closure: active/healthy
- PostgreSQL major version: 17

The migration was already present when closure verification began, so it was **not applied a second time**.

## Hosted authoritative-boundary verification

Hosted inspection confirmed:

- `authenticated` has no direct `INSERT/UPDATE` privilege on `public.spaces`;
- `authenticated` has no direct `INSERT/UPDATE` privilege on `public.tasks`;
- `authenticated` has no direct `INSERT/UPDATE` privilege on `public.maintenance_issues`;
- public trusted action wrappers are `SECURITY INVOKER`;
- trusted action wrappers are executable by `authenticated` and not by `anon`.

A synthetic hosted role matrix was then executed inside a single transaction using existing Auth user IDs. The fixture created an isolated Organization with two Locations and local/cross-Location staff relationships, exercised the actions as `authenticated`, and rolled back completely.

Hosted matrix result: **PASS**.

Verified hosted behavior included:

- Owner structural Space action across Organization Locations: allowed;
- Admin structural Space action across Organization Locations: allowed;
- Location Manager structural Space action in assigned Location: allowed;
- Location Manager sibling-Location structural escape: denied;
- Location Manager assignment of local Maintenance technician: allowed;
- Location Manager assignment of technician from another Location: denied;
- Reception self-assigned guest-service Task: allowed;
- Reception arbitrary Task type: denied;
- Reception Maintenance report: allowed; resolve: denied;
- Housekeeping housekeeping-state action: allowed;
- Housekeeping structural/operational Space action: denied;
- direct authenticated Space DML: denied;
- assigned Maintenance technician start/resolve: allowed; close: denied;
- Security Maintenance report: allowed; lifecycle escalation and arbitrary Task create: denied;
- Accountant Space/Task/Maintenance operational administration: denied;
- Collaborator completion of own assigned Task: allowed;
- Collaborator mutation of another worker's Task and arbitrary Task creation: denied;
- additive Reception + Maintenance multi-role behavior: allowed only for the union of legitimate actions;
- multi-role structural Space escalation and sibling-Location Task escape: denied.

A separate hosted regression verified that Phase 2 did not reopen Phase 1 Maintenance reads: Reception could report an issue but could not read the raw `maintenance_issues` row afterward. Result: **PASS**.

Test cleanup was verified after rollback: `0` rows remained for the hosted Phase 2 synthetic Organization tag.

## Security advisor

Supabase Security Advisor did not report a new Phase 2 RLS/function finding during closure verification.

One project-level warning remains: Supabase Auth leaked-password protection is disabled. This is outside the Phase 2 action/lifecycle scope and was not changed here. It should be considered separately as Auth hardening/configuration work rather than used to expand this PR.

## Hosted evidence limitation

The hosted matrix proves the database-authoritative role/Location/action boundary using the real hosted schema, real `authenticated` database role semantics and existing Auth identity UUIDs.

It is **not** a claim that each role was exercised through a real browser session or HTTP PostgREST request with a separately provisioned password credential. Phase 1 already documented why public-signup-driven hosted fixtures are unsuitable for merge-blocking CI when email confirmation is enabled. Phase 2 deliberately avoids weakening Auth or recreating that fixture failure mode.

## Deferred work

### Phase 3

- Inventory organization-vs-location capability refinement.
- Location Manager inventory authority review.
- Accountant/Finance authorization model.
- Stock movement-type/action refinement where required.

### Phase 4

- Role-aware navigation and screen availability.
- Final whole-product authorization acceptance across all roles.
- Browser/product-level visibility/action polish after authoritative boundaries are complete.

## Final assessment

Phase 2 closes the identified Space, Task and Maintenance action/lifecycle overreach without broadening Phase 1 reads or weakening existing Booking, inventory, task-completion or maintenance integrity invariants.

Acceptance evidence is sufficient for Phase 2 closure:

- dedicated 32-case Phase 2 regression suite green;
- full 243-test suite green in Bun and Vitest;
- native PostgreSQL concurrency green;
- dependency audit green;
- production build green;
- hosted migration present;
- direct authenticated DML closed for the three target domains;
- hosted nine-role/action matrix plus multi-role and cross-Location denial behavior passed;
- Phase 1 Maintenance read boundary re-verified hosted;
- hosted synthetic fixtures fully rolled back with zero residue.

**Phase 2 is ready for review/merge.**

No frontend deployment was performed. No merge was performed as part of this closure verification.
