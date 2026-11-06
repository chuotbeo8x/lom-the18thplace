# Authorization Hardening — Phase 4: Role-Aware UI, Navigation & Final Acceptance

## Status

**PASS WITH FIXES — final product/UI authorization acceptance complete, with browser/Auth nine-role E2E explicitly NOT PROVEN.**

Phase 4 closes the final Authorization Hardening scope by aligning navigation, screen entry, operational/read-only presentation and action affordances with the authoritative role/Location boundaries established in Phases 1–3.

The database remains authoritative. Phase 4 does not use hidden UI as a security boundary and contains no schema, migration, RLS, trusted-RPC or Auth-configuration change.

A full real-browser/password-session matrix for all nine roles was not created because the current hosted project does not have a ready nine-role credential set and the historical Phase 1 fixture harness falls back to public signup. Phase 4 deliberately does not weaken email confirmation, create SMTP-dependent CI identities, expose service-role credentials or mislabel database/component verification as browser E2E.

## Repository / branch

- Repository: `chuotbeo8x/lom-the18thplace`
- Starting `main`: `3972312b36240c2f3bea9c3b739444a54ce984d2`
- Branch: `codex/auth-phase4-ui-final-acceptance`
- PR: #25
- Final implementation SHA verified by CI: `238b5ee83838283d661b5593796cfbda5b3ec4c2`
- CI: #239 — **SUCCESS**
- This report is a report-only closure commit after the verified implementation SHA.

No frontend deployment was performed. No merge was performed as part of Phase 4 closure.

## Goal answered

Phase 4 answers:

> Does the application present each authenticated user with only the navigation, screens, records, controls and actions that belong to the authority already established for that user's actual roles and assigned Locations, while preserving legitimate read-only and operational workflows?

Within the evidence levels documented below, the answer is **yes**.

The final application model is:

`authenticated user → active Organization membership → roles → assigned Locations → authoritative RLS / trusted RPC → canonical provider state → selected Location → role-aware navigation → screen/action projection → mutation → canonical refresh / Realtime → UI convergence`

## Reproduced Phase 4 findings

### P0

0 reproduced.

### P1 — fixed

1. **Primary navigation advertised every supported domain to every authenticated role.**
   `AppShell` previously rendered the complete primary navigation set regardless of actual role responsibility.

2. **Arbitrary/stale `currentTab` state was accepted without authorization convergence.**
   A role reduction, Location revocation or restored stale screen identifier had no central UI projection layer even though the authoritative database boundary would still reject forbidden operations.

3. **Restricted users were still shown administration-oriented domain UI.**
   Useful operational/read-only access existed for People, Spaces and Inventory, but the previous views were structured around administrator controls. Merely disabling actions would still advertise authority the user did not have.

4. **Restricted Today / Location Overview calls-to-action could advertise destinations not available to the current role.**

### Final CI regression fixed during closure

CI #238 exposed four rendered Phase 4 tests failing before authorization assertions because test-renderer context fixtures did not include `stockMovements`, while `useApp()` scoped that collection with an unconditional `.filter()`.

The narrow correction makes stock-movement scoping treat an absent/partial collection as an empty array. This is a runtime-resilience fix only; it does not widen authorization, invent data or change canonical provider/database behavior.

## Central role-aware screen projection

Phase 4 extends the existing frontend authorization projection instead of creating a parallel ACL framework.

`permissionService` now owns the screen-level UX projection through:

- `canAccessAppView(...)`
- `getPrimaryNavigationViews(...)`
- `getLocationNavigationViews(...)`
- `resolveAuthorizedAppView(...)`

Desktop and mobile/off-canvas navigation use the same projection.

`resolveAuthorizedAppView(...)` also handles stale/restored screen state. A requested view that is no longer valid falls back to the current authorized Location overview where appropriate, otherwise to `Today`.

These functions are presentation logic only. Phase 1–3 RLS/trusted mutations remain the actual authority boundary.

## Final primary navigation matrix

| Role | Primary navigation |
| --- | --- |
| Owner | Today, Locations, Calendar, Bookings, Tasks, Maintenance, Assets, Inventory, People, Activity |
| Admin | Today, Locations, Calendar, Bookings, Tasks, Maintenance, Assets, Inventory, People, Activity |
| Location Manager | Today, Locations, Calendar, Bookings, Tasks, Maintenance, Assets, Inventory, People, Activity |
| Reception | Today, Calendar, Bookings, Tasks, Maintenance, Inventory, People |
| Housekeeping | Today, Calendar, Tasks, Maintenance, Inventory, People |
| Maintenance | Today, Calendar, Tasks, Maintenance, Assets, Inventory, People |
| Security | Today, Calendar, Tasks, Maintenance, Inventory, People |
| Accountant | Today, Inventory, People |
| Collaborator | Today, Tasks, Inventory, People |

This matrix deliberately preserves useful read-only/operational domains rather than equating lack of mutation authority with lack of screen usefulness.

## Final selected-Location navigation matrix

| Role | Selected-Location navigation |
| --- | --- |
| Owner | Overview, Spaces, Bookings, Tasks, Maintenance, Assets, Inventory, People, Activity |
| Admin | Overview, Spaces, Bookings, Tasks, Maintenance, Assets, Inventory, People, Activity |
| Location Manager | Overview, Spaces, Bookings, Tasks, Maintenance, Assets, Inventory, People, Activity |
| Reception | Overview, Spaces, Bookings, Tasks, Maintenance, Inventory, People |
| Housekeeping | Overview, Spaces, Tasks, Maintenance, Inventory, People |
| Maintenance | Overview, Spaces, Tasks, Maintenance, Assets, Inventory, People |
| Security | Overview, Spaces, Tasks, Maintenance, Inventory, People |
| Accountant | Overview, Inventory, People |
| Collaborator | Overview, Tasks, Inventory, People |

All non-admin Location views remain constrained by the canonical provider snapshot and explicit Location assignment.

## Important action projection

### Owner / Admin

Retain supported Organization-wide administration, including Location creation, People/access administration, Organization Inventory catalog administration and manager-level local operational actions.

### Location Manager

Retains manager workflows only inside assigned Locations:

- assigned-Location operational edit;
- Space structural management;
- Task board/assignment management;
- Maintenance manager lifecycle;
- Asset management;
- local stock locations and thresholds;
- managerial stock movement types.

Does **not** receive:

- Location creation;
- sibling-Location administration;
- Organization Inventory catalog administration;
- People/access administration;
- Organization settings authority.

### Reception

Receives:

- full authorized Booking workflow in assigned Locations;
- permitted Task creation/work;
- Maintenance reporting;
- ordinary Inventory `consumption` only;
- read-only local People directory;
- operational Space context without structural controls.

### Housekeeping

Receives:

- minimized Booking context through Calendar where Phase 1 permits it;
- assigned Task work;
- operational Space view with housekeeping-status mutation only;
- Maintenance reporting;
- ordinary Inventory `consumption` only;
- read-only local People directory.

### Maintenance

Receives:

- assigned Task work;
- Maintenance report/self-assignment/start/resolve where Phase 2 permits it;
- no manager-only Maintenance close;
- Asset workflow supported by existing authoritative RLS;
- ordinary Inventory `consumption` only;
- operational Space/read-only People context.

### Security

Receives:

- minimized reservation-presence context;
- assigned Task work;
- Maintenance reporting;
- read-only Space context;
- read-only Inventory/history projection;
- read-only People directory.

No stock-write, structural Space or lifecycle-manager controls are advertised.

### Accountant

Receives only currently supported useful product surfaces:

- Today;
- read-only Inventory/history projection;
- read-only People directory.

No Bookings administration, Booking PII, Booking lifecycle action, stock write, Location administration or invented Finance/Report module is advertised.

### Collaborator

Receives:

- assigned Task participation;
- read-only Inventory/history;
- read-only People directory;
- safe operational overview.

No Location-wide Task administration or unrelated management authority is advertised.

## Read-only operational views introduced/aligned

Phase 4 avoids the false choice between full administration and hiding a useful domain.

### People

Non-admin roles use a read-only operational directory based on the minimized canonical People projection already established in Phase 1. Access provisioning, profile/role administration and credential controls are absent.

### Spaces

Operational roles use a restricted Space presentation. Housekeeping gets only its established housekeeping-status action; other worker roles do not receive structural Space controls.

### Inventory

- Owner/Admin: Organization catalog plus valid local Inventory administration.
- Location Manager: local stock configuration and managerial movement semantics, but no Organization catalog administration.
- Reception/Housekeeping/Maintenance: ordinary consumption only.
- Security/Accountant/Collaborator: read-only Inventory/history presentation.

Catalog, threshold, stock-location and privileged movement controls are absent where the backend does not authorize them.

### Today / Location overview

Calls-to-action are projected through the same screen authorization mapping instead of advertising unavailable administration destinations.

## Location scope and stale selection

The provider's RLS-authorized Location snapshot remains canonical.

Phase 4 adds frontend convergence so that:

- non-admin users only select Locations present in their current authorized provider state;
- a Location-scoped destination requires valid Location scope;
- if the selected Location becomes invalid, screen entry fails closed while provider state converges;
- changing Location remounts Location-scoped view state, preventing old Location modal/detail state from surviving the switch.

Owner/Admin remain Organization-wide according to the established model.

## Session / revocation acceptance

Existing provider lifecycle regressions, together with the new screen projection, cover the current supported lifecycle:

- account switch clears the old Organization immediately;
- membership revocation is revalidated on focus and clears the operational channel/state;
- removing the final Location assignment clears the selected Location;
- hidden-tab → foreground transition revalidates authorization;
- stale/out-of-order refresh results are discarded;
- failed refresh does not preserve an old successful privileged snapshot;
- subscriptions and scheduled refresh work are cleaned up on unmount;
- stale/restored unauthorized screen IDs resolve to a safe authorized destination;
- reload does not restore an arbitrary privileged `currentTab`; the current product starts from safe `Today` state.

The provider starts behind its neutral authorization/bootstrap gate rather than rendering a cached prior-user privileged snapshot.

## Multi-role acceptance

Required combinations are explicitly covered by Phase 4 regression tests.

### Location Manager + Accountant

- assigned-Location Inventory manager view/action union: allowed;
- sibling Location: denied;
- Organization Inventory catalog: still denied.

### Reception + Accountant

- Bookings workflow: allowed from Reception role;
- ordinary Inventory consumption: allowed;
- privileged `stock_in`: denied.

### Maintenance + Accountant

- Assets/technician workflow: allowed from Maintenance role;
- Bookings administration: denied;
- Inventory adjustment: denied.

### Reception + Maintenance

- union of legitimate Booking + Asset/technician workflows: allowed;
- Activity administration: denied;
- Task assignment authority: denied;
- stock transfer/adjustment: denied;
- manager-only Maintenance close: denied.

No tested multi-role combination expands Location scope.

## Phase 1 preservation

Phase 4 contains no Phase 1 read-policy or projection change.

Regression evidence remains green:

- Phase 1 authorization read-visibility suite: **9/9 passed**.
- Restricted People UI renders only fields present in the minimized backend projection.
- Lower operational roles do not receive the full Bookings administration screen merely because they have Calendar/operational context.
- Accountant does not gain Booking rows/PII/private notes/financial fields through the Phase 4 UI.

## Phase 2 preservation

No Space/Task/Maintenance trusted mutation or RLS boundary changed.

- Phase 2 authorization suite: **32/32 passed**.
- Worker Space presentation does not reintroduce structural actions.
- Task create/assign/assigned-work distinctions remain intact.
- Maintenance report/technician/manager lifecycle distinctions remain intact.

## Phase 3 preservation

No Inventory/Location Manager/Accountant database boundary changed.

Regression evidence remains green:

- Phase 3 authoritative suite: **15/15 passed**.
- Phase 3 frontend projection suite: **9/9 passed**.
- Phase 3 pre-fix reproduction suite: **1/1 passed**.

Phase 4 UI now reflects those backend distinctions more accurately instead of broadening them.

## Local / CI verification

CI #239 completed successfully on implementation SHA `238b5ee83838283d661b5593796cfbda5b3ec4c2`.

Results:

- Native PostgreSQL version: **17.10**.
- Native migrations loaded: **30**.
- Native Booking concurrency/exclusion audit: **PASS**.
- Native opposing Inventory transfer audit: **PASS**; total stock preserved and losing transaction left zero partial movement rows.
- Native audit cleanup: **PASS**.
- TypeScript / lint: **PASS**.
- `bun test`: **300 passed / 0 failed**, **944 expectations**, **36 files**.
- Vitest: **36 files / 300 tests passed**.
- Phase 4 role-aware UI suite: **23 passed**.
- Phase 4 restricted operational views: **3 passed**.
- Phase 4 Inventory projection: **6 passed**.
- Total focused Phase 4 regression tests: **32 passed**.
- Provider lifecycle: **7/7 passed**.
- Database integrity: **64/64 passed**.
- Dependency audit: **0 vulnerabilities in 336 checked packages**.
- Production build: **PASS**.

The build retains the existing/non-blocking large-chunk warning; this is not an authorization regression.

The old Phase 1 hosted integration CI step is branch-specific and was skipped on Phase 4, as expected. It was not re-enabled because its public-signup fallback conflicts with the Phase 4 fixture guardrails.

## Hosted PostgreSQL evidence

Read-only hosted inspection performed during Phase 4 confirmed that the UAT database still contains the merged Phase 1, Phase 2 and Phase 3 authorization migrations, ending with:

`20260910234315 authorization_phase3_inventory_role_boundaries`

The hosted authoritative definitions still reflect the expected established boundaries, including:

- raw Booking SELECT limited to the intended higher-trust Booking roles;
- Asset writes permitted only for the roles already established by the current product model;
- Organization Inventory catalog writes restricted to Organization Admin;
- stock-location/threshold writes manager-scoped at Location level;
- direct Location create/update governance remaining Organization-admin scoped except the trusted assigned-Location operational update RPC;
- stock mutation semantics remaining under the trusted Inventory boundary.

This is **hosted PostgreSQL boundary evidence**, not browser/Auth E2E evidence.

No Phase 4 migration was required or applied.

## Browser evidence

### NOT PROVEN — full nine-role browser/Auth acceptance matrix

No Phase 4 frontend deployment was performed, as required by the stop conditions.

The current hosted project does not provide a complete ready-to-use nine-role password credential set. The historical Phase 1 hosted harness also contains a public-signup fallback and depends on Auth/email-confirmation behavior unsuitable for this final acceptance phase.

Phase 4 therefore did **not**:

- create public-signup CI users;
- disable email confirmation;
- alter Auth settings;
- expose a service-role key to the browser;
- claim component tests or PostgreSQL JWT-claim simulation as browser evidence.

Rendered/component-level UI behavior is **PROVEN locally/CI**. Authoritative backend behavior is **PROVEN through existing Phase 1–3 tests and hosted PostgreSQL inspection**. Full real-session browser testing for all nine roles remains **NOT PROVEN** and is recorded as a limitation rather than hidden.

## Security observations

Phase 4 did not create new Supabase security conditions.

Existing project observations remain:

1. `public.update_location_operational(...)` is an intentionally authenticated-callable `SECURITY DEFINER` trusted endpoint whose private implementation validates role and exact Location scope.
2. Supabase Auth leaked-password protection is disabled. This predates Phase 4 and remains outside the Phase 4 UI/final-acceptance scope.

No Auth setting was weakened during this phase.

## Files / architecture impact

Phase 4 is limited to frontend role-aware presentation and tests. The PR contains no database migration or backend authorization change.

The implementation centralizes screen projection in the existing permission service and introduces focused operational/read-only views instead of duplicating ad hoc role matrices throughout the UI.

The responsive shell/mobile off-canvas behavior from the completed Responsive UI/UX Audit remains green in regression tests.

## Final assessment

Phase 4 satisfies the final Authorization Hardening completion criteria at the implemented and verifiable layers:

- role-aware primary navigation is centralized and tested for all nine roles;
- selected-Location navigation is centralized and tested for all nine roles;
- stale/restored unauthorized screens fail closed to safe destinations;
- legitimate read-only operational workflows remain available;
- privileged administration controls are not advertised to lower-authority roles;
- required multi-role unions remain additive without Location expansion;
- provider/session revocation and account-switch behavior remains green;
- Phase 1 sensitive-read boundaries remain green;
- Phase 2 Space/Task/Maintenance action boundaries remain green;
- Phase 3 Inventory/Location Manager/Accountant boundaries remain green;
- native Booking and Inventory concurrency invariants remain green;
- full local/CI suite is green on the final implementation SHA;
- no schema/RLS/RPC/Auth change was introduced;
- no deploy or merge was performed.

The only material acceptance limitation is intentionally explicit: **full real-browser/password-session authorization acceptance across all nine roles is NOT PROVEN** because the required safe credential matrix is not available without violating the phase's Auth/test-fixture constraints.

Within that limitation, Phase 4 is **PASS WITH FIXES** and ready for review once CI is green on the report-only closure head.

There is no Phase 5.