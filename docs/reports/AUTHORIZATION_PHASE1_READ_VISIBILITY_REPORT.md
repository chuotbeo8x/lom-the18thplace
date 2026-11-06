# Authorization Hardening — Phase 1: Read Visibility & Data Exposure

## Status

**PASS WITH FIXES — with one explicitly accepted hosted-verification limitation.**

The Phase 1 implementation is complete and the authoritative read-boundary migration has been applied to the current The 18th Place Supabase integration/UAT project. Local, PGlite, native PostgreSQL, TypeScript, test, dependency-audit and production-build validation are green. The remaining hosted Auth → PostgREST → Realtime end-to-end matrix could not be completed because the CI fixture harness attempts to create a second owner identity through public Supabase signup while email confirmation is enabled. The user explicitly accepted removing that hosted fixture test from merge-blocking CI rather than weakening Auth/RLS or changing production authorization behavior.

This report does **not** claim that the full authenticated hosted WebSocket matrix was proven.

## Repository / branch

- Repository: `chuotbeo8x/lom-the18thplace`
- Starting `main`: `1632ffa2bbf7857150458833553bfd1ab786a753`
- Original Phase 1 branch: `codex/auth-phase1-read-visibility`
- Original Phase 1 implementation head before closure: `f3dde4a6e3e946b9eef30f00adcd82d4b93419ac`
- Closure branch: `codex/auth-phase1-read-visibility-final`
- Original PR: #21

## Architecture reviewed

Phase 1 preserved the existing LOM authorization architecture:

`authenticated user → active organization membership → roles → assigned locations → RLS / trusted read boundary → provider/bootstrap → Realtime → UI`

`Organization` remains the ownership boundary. `Location` remains the primary operational and authorization boundary for non-admin staff. Owner/Admin remain organization-wide. Non-admin roles require explicit Location assignment. Browser capability checks remain UX-only and are not authoritative.

The nine canonical roles remain unchanged:

- owner
- admin
- location_manager
- reception
- housekeeping
- maintenance
- security
- accountant
- collaborator

## Pre-fix read exposure

The audit reproduced broad read exposure in the original model:

- Organization members could receive Organization-wide People/membership data beyond operational need.
- Assigned operational roles could receive complete Booking rows containing guest contact data, identification, private notes and financial/payment fields.
- Activity data was broader than necessary for low-privilege operational roles.
- Asset procurement fields, Maintenance cost data and raw stock-movement internals were delivered more broadly than required.
- Realtime publication included DELETE/TRUNCATE events that could not be safely filtered using the intended row-authorization model.
- Revocation/session lifecycle required explicit regression coverage to ensure old scope was not retained in browser/provider state.

No cross-Organization P0 bypass was reproduced.

## Findings

### P0

0 reproduced.

### P1

Confirmed and addressed:

1. Broad Organization-wide People/membership exposure.
2. Full Booking guest PII, identity, private notes and financial/payment exposure to assigned operational roles without a supported need-to-know.
3. Broad Activity exposure.
4. Unnecessary Asset procurement field exposure.
5. Unnecessary Maintenance cost exposure.
6. Unnecessary stock-movement internal/history exposure.
7. Realtime DELETE/TRUNCATE publication risk.
8. Revocation/stale-snapshot risk requiring provider/session regression coverage.

### P2

Explicitly deferred:

- Collaborator Task visibility requiring task-context/assignment semantics.
- Accountant/Finance read model and reporting semantics.
- Role-aware navigation/screen availability.
- Organization-wide inventory catalog granularity that belongs to later capability/inventory work.

## Corrections implemented

Phase 1 tightened authenticated raw SELECT access for sensitive domains and introduced authoritative role/Location-aware read projections where field minimization was required.

Implemented outcomes include:

- Low-privilege People directory consumers no longer receive coworker email, phone, membership or Auth-linked internals merely to render staff names.
- Current-user bootstrap remains able to hydrate the signed-in Person, own membership, roles and assigned Locations.
- Location Manager presentation and operational assignee/directory use-cases are preserved with minimized projections.
- Housekeeping and Maintenance no longer receive Booking contact, identification, payment, financial or private-note fields.
- Security receives only the limited reservation-presence identity justified by current operational behavior.
- Accountant and Collaborator do not inherit Booking PII merely because they are assigned to a Location.
- Reception and Location Manager retain the full Booking information required by current supported reservation/check-in/check-out workflows inside authorized Locations.
- Multi-role `reception + accountant` preserves the legitimate additive union without escaping Location scope.
- Booking, Calendar and Asset presentation tolerate deliberately minimized projections.
- Activity, Asset procurement, Maintenance cost and stock-movement internals are constrained by role/read boundary.
- Realtime publication is configured to publish INSERT and UPDATE but not DELETE or TRUNCATE for the relevant Phase 1 publication path.

The fixes are database-authoritative; they are not UI-only redaction.

## Read-access model after Phase 1

### Owner / Admin

Organization-wide operational read access remains available inside their Organization. Admin governance differences from Owner remain write/elevation concerns and were not changed in Phase 1.

### Location Manager

Full operational read access required to manage assigned Locations. No sibling unassigned Location or cross-Organization access.

### Reception

Booking/guest data required for reservation and check-in/out is retained in assigned Locations. Organization-wide People/access administration data is not exposed merely because Reception needs a local operational directory.

### Housekeeping

Receives housekeeping-relevant Space/occupancy/task context and minimized Booking projection without guest email, phone, identification, financial/payment/private-note fields.

### Maintenance

Receives Maintenance/Asset/Space/task context needed for maintenance operations and a minimized Booking projection without guest contact/identity/payment/private-note fields.

### Security

Receives limited reservation-presence identity and relevant operational context, not complete Booking PII/financial/private-note data.

### Accountant

Does not automatically receive Booking PII from Location assignment. Finance/reporting-specific read semantics remain Phase 3.

### Collaborator

Does not automatically receive Booking PII. Task-context granularity remains Phase 2.

## Tests and fixtures

Phase 1 added dedicated authorization regressions using controlled data representing:

- Organization A
  - Location A1
  - Location A2
- Organization B
  - Location B1

Coverage includes all relevant roles, sibling-Location isolation, cross-Organization isolation, direct raw-table recovery attempts, projection field minimization, multi-role union, Location revocation and provider/session stale-state behavior.

Current test result on the Phase 1 implementation head:

- `bun test`: **211 passed / 0 failed**
- Phase 1 read-visibility regressions: **9 passed**
- Vitest suite: **29 files / 211 tests passed**
- Native PostgreSQL concurrency audit: **PASS**
- Dependency audit: **no vulnerabilities found in checked dependency set**
- Production build: **PASS**
- TypeScript/lint gate: **PASS**

## Hosted Supabase migration

The Phase 1 migration was applied successfully to the current The 18th Place integration/UAT Supabase project.

- Remote migration version: `20260910120549`
- Semantic migration: `authorization_phase1_read_visibility`
- Exactly one Phase 1 semantic migration was pending when applied.
- No database reset was performed.
- No historical migration replay was performed.
- No schema recreation was performed.
- No unrelated migration was applied.

Hosted inspection verified the resulting policies/read boundaries and Realtime publication configuration.

## Hosted PostgREST / Auth / Realtime evidence

### Proven hosted

- Phase 1 migration is present on the hosted project.
- Resulting RLS/policy/read-projection definitions were inspected hosted.
- Realtime publication configuration is hosted with INSERT=true, UPDATE=true, DELETE=false, TRUNCATE=false for the Phase 1 publication behavior under test.
- Controlled Organization/Location fixture data was created for hosted verification.

### Not fully proven hosted

The full authenticated role-by-role sequence:

`Auth session → direct PostgREST/raw-table attempt → trusted projection → Realtime subscription → role/location revocation → reconnect → account switch`

was **not completed end-to-end**.

The blocker is the hosted test harness fixture creation path, not an authorization assertion. The harness signs in or falls back to public signup for a second Organization owner. With Supabase email confirmation enabled, signup returns no authenticated session; earlier attempts also encountered built-in email rate limiting. The latest retry reached the same deterministic confirmation requirement:

`ownerB signup created no authenticated session (email confirmation is enabled)`

No hosted authorization assertion failed before this point.

The user explicitly accepted making this hosted fixture test non-blocking/manual rather than weakening email confirmation, RLS, Auth settings or production authorization boundaries.

## Realtime

Locally/PGlite/native-PostgreSQL-backed regressions cover publication semantics and provider revocation behavior.

Hosted publication state was verified, but the actual role-authenticated WebSocket matrix is **NOT PROVEN** due to the Auth fixture limitation described above.

This limitation must remain visible in future security reviews; it must not be rewritten as a hosted Realtime PASS.

## Revocation / session restoration

Local/provider regression tests prove:

- removing the last authorized Location clears selected Location scope;
- revoked membership clears operational provider state;
- stale snapshots are discarded;
- account changes clear previous Organization state;
- ordinary refreshes do not create duplicate subscriptions;
- hidden-tab lifecycle revalidates on return;
- unmount cancels scheduled refresh/revalidation work.

The equivalent full hosted Auth/WebSocket lifecycle remains not proven for the same fixture reason.

## CI history

- CI #202: local/native/test/build gates passed on the original Phase 1 head before hosted completion work.
- CI #205/#206: reached hosted integration after local gates; hosted fixture setup failed before authorization assertions because of Supabase Auth signup/email-confirmation behavior.
- Latest retry after the expected SMTP rate-limit window again passed Native PostgreSQL, lint, tests, Vitest, dependency audit and build, then failed only at `ownerB` signup because email confirmation is enabled.

The hosted fixture step is specific to the original `codex/auth-phase1-read-visibility` PR branch and does not run for ordinary future PR branches.

## Test-data cleanup

Controlled Phase 1 fixtures are uniquely tagged with:

`authp1-uat-20260910-12b440`

No ambiguous/non-test records were intentionally modified or deleted as part of closure. Any remaining uniquely tagged fixtures may be removed during a later dedicated UAT cleanup pass after confirming they are no longer needed for manual hosted verification.

## Deferred work

### Phase 2

- Collaborator task-context visibility.
- Finer Task authorization based on assignment/context.
- Split broad Space/Maintenance/Task capabilities into narrower action permissions.

### Phase 3

- Accountant/Finance read model.
- Reporting/financial visibility semantics.
- Inventory organization-vs-location capability refinement.

### Phase 4

- Role-aware navigation and screen availability.
- Final cross-role authorization acceptance.

## Final assessment

Phase 1 implementation materially improves the canonical read boundary and removes confirmed P1 overexposure without changing the nine-role architecture or weakening trusted database authorization.

The code/database changes are accepted for merge based on:

- no reproduced P0;
- confirmed P1 fixes;
- 211/211 local tests green;
- native PostgreSQL concurrency green;
- dependency audit green;
- build green;
- migration applied hosted and policies inspected;
- explicit user acceptance that the remaining hosted Auth/WebSocket fixture proof is non-blocking.

The report deliberately records the remaining hosted end-to-end proof as **NOT PROVEN**.

Phase 2 was not started.
