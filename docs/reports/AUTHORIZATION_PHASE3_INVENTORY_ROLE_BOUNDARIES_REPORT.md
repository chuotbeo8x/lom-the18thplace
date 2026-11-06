# Authorization Hardening — Phase 3: Inventory, Location Manager & Finance Boundaries

## Status

**PASS WITH FIXES.**

Phase 3 is complete for its defined scope. The implementation separates Organization-level Inventory catalog administration, Location-scoped stock operation, privileged stock movement semantics, Location Manager operational authority, and the currently implemented Accountant/finance/report surface at the authoritative PostgreSQL boundary.

No frontend deployment or merge was performed. Phase 4 was not started.

## Repository / branch

- Repository: `chuotbeo8x/lom-the18thplace`
- Starting `main`: `49d35433626a174faecdcb700c8ca3ce225c2169`
- Branch: `codex/auth-phase3-inventory-role-boundaries`
- PR: #24
- Final implementation SHA verified by CI and hosted closure: `9b4d38ad2edd5d193b21d7384c0ace7e2a923f81`
- Closure report is a report-only commit after that implementation SHA.

## Architecture preserved

The existing authorization model remains unchanged:

`authenticated user → active Organization membership → roles → assigned Locations → authoritative RLS / trusted RPC → provider/UI`

- Organization remains the ownership boundary.
- Location remains the primary operational and authorization boundary for non-admin users.
- Owner/Admin remain Organization-wide.
- Non-admin roles require explicit Location scope.
- Multi-role behavior remains additive without expanding Location scope.
- Browser capability checks remain UX projections only.
- Phase 1 read minimization and Phase 2 Space/Task/Maintenance action boundaries remain authoritative.

The canonical role taxonomy was not changed.

## Findings

### P0

0 reproduced.

### P1 — reproduced and fixed

1. **Location Manager could administer Organization-level Inventory items.**
   The previous `inventory_items` INSERT/UPDATE RLS admitted `location_manager`, even though Inventory items are Organization-level catalog definitions.

2. **Operational stock writers received overly broad movement authority.**
   Reception, Housekeeping and Maintenance could reach the broad stock RPC for privileged movement semantics such as `stock_in`, `stock_out`, `transfer`, `adjustment_*`, `damaged` and `lost` instead of being limited to ordinary operational consumption.

3. **Location Manager had broad direct `locations` UPDATE authority.**
   The prior RLS allowed a Location Manager to update arbitrary columns on an assigned Location, including columns outside the operational fields exposed by the product editor.

### Reproduced non-finding

Stock-location re-parenting was explicitly tested and **was already blocked before Phase 3** by the existing canonical-scope integrity guard (`canonical scope cannot be reassigned`). Phase 3 does not claim this as a new fix and does not replace that invariant.

### P2 / deferred

- `manageFinance` and `viewReports` are capability names ahead of a dedicated canonical Finance/Report mutation surface. No Finance module was invented.
- Full role-aware navigation and screen visibility remain Phase 4.
- Browser/password-session/PostgREST end-to-end authorization was not rebuilt as part of this phase; hosted verification is described precisely below.

## Corrections implemented

### Organization Inventory catalog

`inventory_items` INSERT and UPDATE are now Owner/Admin-only through `private.is_org_admin(organization_id)`.

`inventory_categories` were already Owner/Admin-only and were not broadened or redesigned.

Location Manager no longer receives frontend `manageInventoryItems` merely because it can manage local stock.

### Stock movement semantics

The eight existing canonical movement types remain unchanged:

- `stock_in`
- `stock_out`
- `transfer`
- `consumption`
- `adjustment_in`
- `adjustment_out`
- `damaged`
- `lost`

Authority is now split by movement type at the trusted database function:

- Owner/Admin: managerial movement semantics within valid Organization/Location scope.
- Location Manager: managerial movement semantics only for assigned Locations.
- Reception/Housekeeping/Maintenance: `consumption` only, for assigned Locations.
- Security/Accountant/Collaborator: no stock-write authority.

The RPC continues to validate canonical Location, Inventory item Organization, movement endpoint shape, related Booking/Task/Space/Maintenance references, positive quantities and sufficient stock.

Transfer remains a same-canonical-Location operation. Both endpoints must belong to the Location supplied to the trusted RPC. Cross-Location transfer is not a supported current workflow and remains denied.

Existing row locking, atomic balance/history writes and concurrency behavior were preserved.

### Direct Inventory DML

Authenticated INSERT/UPDATE/DELETE remains revoked on:

- `stock_balances`
- `stock_movements`

The supported stock mutation remains the trusted stock movement RPC. Phase 3 did not introduce a client-authoritative balance path.

### Location Manager boundary

The broad `locations_manager_update` policy was removed.

Direct `locations` UPDATE remains available only to Owner/Admin through the Organization-admin policy.

Location Manager updates supported operational metadata through the new trusted `update_location_operational` boundary, which validates role and Location assignment before changing only the existing operational editor fields:

- name
- code
- type
- description
- address
- contact phone/email
- cover image
- timezone
- default check-in/out times
- status

Location Manager still cannot create Locations, administer sibling Locations or mutate Organization settings.

The Supabase repository update path now calls this trusted RPC instead of directly updating the Location row.

### Frontend alignment

Frontend authorization projections were narrowed without redesigning navigation:

- Organization Inventory catalog management is Owner/Admin-only.
- Location-scoped Inventory configuration remains manager-scoped.
- Stock action visibility is based on the exact movement type rather than treating `recordStockMovement` as authority for all movement semantics.
- Reception/Housekeeping/Maintenance advertise only ordinary consumption.
- Security/Accountant/Collaborator advertise no stock mutation.
- Location creation is separated from assigned-Location operational editing.
- Location Manager no longer carries generic Organization `manageSettings` or `manageInventoryItems` UX authority.

## Inventory authority matrix

| Operation | Owner/Admin | Location Manager | Reception / Housekeeping / Maintenance | Security / Accountant / Collaborator |
| --- | --- | --- | --- | --- |
| View Inventory | Organization-authorized view | Assigned Location scope | Assigned/read-projection scope | Existing Phase 1 restricted read boundary |
| View stock history | Existing Phase 1 projection | Assigned scope | Assigned/redacted scope | Existing restricted projection |
| Manage Organization catalog | Yes | No | No | No |
| Manage stock locations | Yes | Assigned Locations only | No | No |
| Ordinary `consumption` | Yes | Assigned Locations | Assigned Locations | No |
| `stock_in` / receive | Yes | Assigned Locations | No | No |
| `stock_out` | Yes | Assigned Locations | No | No |
| Same-Location transfer | Yes | Assigned Location, both endpoints local | No | No |
| `adjustment_in/out` | Yes | Assigned Locations | No | No |
| `damaged` / `lost` | Yes | Assigned Locations | No | No |
| Direct balance/history DML | No | No | No | No |
| Cross-Location transfer | Unsupported / denied | Denied | Denied | Denied |

## Location Manager acceptance matrix

| Operation | Result |
| --- | --- |
| View assigned Location | Yes |
| Update assigned Location operational metadata | Yes, trusted RPC |
| Direct arbitrary Location UPDATE | No; RLS filters the row / zero-row mutation |
| Create new Location | No |
| Delete Location | No authenticated delete path |
| Modify sibling Location | No |
| Modify Organization settings | No |
| Modify local Inventory thresholds | Yes, assigned Location |
| Manage local stock locations | Yes, assigned Location |
| Manage Organization Inventory catalog | No |
| Record local stock movement | Yes, by movement authority above |
| Adjust local stock | Yes |
| Same-Location transfer | Yes, both endpoints local |
| Cross-Location transfer | No / unsupported |
| Cross-Organization stock operation | No |

## Accountant acceptance matrix

| Operation | Result |
| --- | --- |
| Dedicated finance/report surface | N/A — not implemented |
| Raw Booking guest identity | No |
| Booking private notes | No |
| Raw Booking financial fields | No |
| Booking lifecycle mutation | No |
| Financial-only mutation | N/A — no authoritative finance mutation surface |
| Inventory administration | No |
| Stock consumption / adjustment | No |
| Location administration | No |
| People/access administration | No |
| Task administration | No |
| Maintenance lifecycle authority | No |

The schema audit found no standalone Finance/Report/Payment domain matching a dedicated finance module. Phase 3 therefore did not create one and did not reopen full Booking rows for Accountant.

## Multi-role verification

The required combinations remain additive without Location expansion:

- `location_manager + accountant`: local managerial stock adjustment allowed; Organization catalog and sibling Location remain denied.
- `reception + accountant`: local consumption allowed; privileged `stock_in` remains denied.
- `maintenance + accountant`: local consumption allowed; adjustment remains denied.
- `reception + maintenance`: local consumption allowed; transfer/adjustment authority is not created by combining the roles.

## Revocation / stale authorization

Authoritative hosted and local tests verify that stock authority is denied immediately when:

- the Location assignment is removed;
- membership becomes inactive;
- the managerial role is reduced to Accountant;
- a user is active but unassigned.

This proves that a stale browser capability snapshot cannot authorize the mutation after the database relationship has changed.

## Local / CI verification

CI #224 completed successfully on final implementation SHA `9b4d38ad2edd5d193b21d7384c0ace7e2a923f81`.

Results:

- Native PostgreSQL: PostgreSQL 17.10, **PASS**.
- Native migrations loaded: **30**.
- Native Booking exclusion/concurrency: **PASS**.
- Native Inventory opposing-transfer audit: **PASS**; total stock preserved and losing transaction left no partial movement rows.
- TypeScript/lint: **PASS**.
- `bun test`: **268 passed / 0 failed**, 821 expectations, 33 files.
- Vitest: **33 files / 268 tests passed**.
- Phase 1 read-visibility suite: **9/9 passed**.
- Phase 2 authorization suite: **32/32 passed**.
- Phase 3 authoritative suite: **15/15 passed**.
- Phase 3 frontend projections: **9/9 passed**.
- Phase 3 pre-fix reproduction: **1/1 passed**.
- Dependency audit: **0 vulnerabilities in 336 checked packages**.
- Production build: **PASS**.

A final test correction was required after CI #222: PostgreSQL RLS can reject an unauthorized UPDATE by filtering the target row and returning zero affected rows instead of throwing an exception. The tests were corrected to assert zero affected rows and unchanged canonical data. No policy was weakened to satisfy these tests.

## Hosted Supabase migration

Hosted project: current The 18th Place integration/UAT Supabase project.

Before application, remote migration history contained exactly 29 migrations and ended with Phase 2. Phase 3 was absent.

Exactly one Phase 3 semantic migration was then applied:

- Remote version: `20260910234315`
- Name: `authorization_phase3_inventory_role_boundaries`

No database reset, schema recreation or historical migration replay was performed.

## Hosted authorization verification

Hosted verification used the real hosted PostgreSQL schema and `authenticated` Postgres role/JWT `sub` claim semantics with an existing Auth identity UUID. Synthetic Organization/Location/Inventory/membership data existed only inside explicit transactions that ended in `ROLLBACK`.

### Nine-role Inventory matrix

**16/16 hosted checks passed**, covering:

- Owner catalog + adjustment allowed.
- Admin catalog allowed.
- Location Manager Organization catalog denied.
- Location Manager local `stock_in` and same-Location transfer allowed.
- Location Manager sibling transfer endpoint denied.
- Reception consumption allowed; `stock_in` denied.
- Housekeeping consumption allowed; adjustment denied.
- Maintenance consumption allowed; transfer denied.
- Security consumption denied.
- Accountant consumption denied.
- Collaborator consumption denied.

### Location / multi-role / revocation matrix

**28/28 hosted checks passed**, including:

- Location Manager trusted operational edit allowed only on assigned Location.
- Sibling Location RPC denied.
- Direct Location UPDATE by Location Manager affects zero rows.
- Local stock-location and threshold administration allowed; sibling administration denied.
- Location creation denied to Location Manager.
- Organization update denied to Location Manager.
- Cross-Organization stock operation denied.
- Direct stock balance UPDATE denied.
- Direct stock history INSERT denied.
- Owner/Admin direct governed Location updates remain allowed.
- All four required multi-role combinations behaved additively without Location escape.
- Location assignment removal, membership deactivation and role reduction took effect immediately at the database boundary.

### Phase 1 preservation hosted

A rollback-only Accountant fixture confirmed:

- raw Booking row containing guest identity/private/financial fields was invisible;
- `read_bookings_for_app(...)` returned an empty projection for Accountant.

### Phase 2 preservation hosted

Hosted privilege inspection after Phase 3 confirms authenticated direct INSERT/UPDATE remain closed for:

- `tasks`
- `maintenance_issues`
- `spaces`

The Phase 2 trusted public Task, Maintenance and Space RPCs remain present. Full Phase 2 behavior also remained green in the 32-test authorization suite on CI #224.

## Hosted fixture cleanup

All hosted synthetic verification transactions were rolled back.

A final residue query across the synthetic ID prefixes used for Phase 3 found **0 rows** in:

- organizations
- locations
- people
- memberships
- inventory items
- stock locations
- stock movements
- bookings

No test fixture was intentionally retained.

## Security Advisor

The post-migration Supabase Security Advisor reports two warnings:

1. `public.update_location_operational(...)` is an authenticated-callable `SECURITY DEFINER` function. This is intentional: it is the public trusted mutation endpoint and immediately delegates to the private implementation, which validates authenticated membership role and exact Location scope before mutation. Private execution remains revoked from authenticated callers.
2. Supabase Auth leaked-password protection is disabled. This is pre-existing and outside Phase 3 authorization scope; Auth settings were not weakened or changed.

These warnings are recorded rather than misrepresented as a clean advisor run.

## NOT PROVEN

The hosted role matrix is **database-authoritative hosted verification**, not a claim of full browser/password-session/PostgREST end-to-end coverage.

It proves that the hosted PostgreSQL policies/functions enforce the intended authority when invoked with `authenticated` role and the real Auth identity UUID in `request.jwt.claim.sub`.

Phase 3 did not recreate the earlier public-signup/SMTP fixture harness and did not weaken email confirmation or Auth configuration to obtain browser sessions.

Full role-aware browser/navigation acceptance remains Phase 4.

## Final assessment

Phase 3 closes the reproduced authority gaps without redesigning Inventory, changing the role taxonomy, inventing Finance, weakening stock invariants or reopening earlier authorization work.

Completion criteria are met:

- Phase 1 read boundaries preserved.
- Phase 2 action/lifecycle boundaries preserved.
- Inventory authority explicitly classified.
- Organization catalog vs Location stock authority separated.
- Location Manager Organization-vs-Location authority explicitly classified.
- Accountant authority explicitly classified without inventing a Finance module.
- Direct authenticated bypass attempts tested.
- Cross-Location and cross-Organization isolation tested.
- Multi-role behavior tested.
- Revocation behavior tested.
- Full CI green on the final implementation SHA.
- Hosted Phase 3 migration applied and verified.
- Hosted synthetic fixtures fully rolled back.

Phase 4 was not started.
