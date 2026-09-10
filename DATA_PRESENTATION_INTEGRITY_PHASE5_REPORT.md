# LOM — Data Presentation Integrity Audit — Phase 5

Phase 5 audits whether supported UI mutations converge back to canonical Supabase truth and remain consistent across refresh, Realtime, navigation and fresh-load boundaries. It is not a UI redesign, schema cleanup, architecture rewrite or feature phase.

Final audit result: **PASS WITH FIXES**.

Final severity totals: **P0 = 0 / P1 = 5 / P2 = 1**.

## 1. Starting SHA

- Repository: `chuotbeo8x/lom-the18thplace`
- Exact starting `main`: `0b9778c91e0e17b517c71940e42c7943d6e3218e`
- Phase 1–4 were already complete and merged at the starting point.
- Previous findings were not reopened unless Phase 5 reproduced a mutation-convergence regression.
- No deploy was performed.
- No merge was performed.
- Phase 6 was not started.

Evidence: **VERIFIED BY CODE INSPECTION**.

## 2. Branch

- Branch: `codex/data-presentation-integrity-phase5`
- Draft PR: `#15`
- Final implementation SHA: `7147787e64b409a4e482757c8ceabca6eccd28e5`
- Implementation CI: `#178`, workflow run `34442577473`, **SUCCESS**.

The commit containing the completed 26-section report was `6b03d7c463258611538f1e8438a8905cc4d9a053`, and its exact-head CI was `#179`, workflow run `34442952261`, **SUCCESS**. This small follow-up records that already-completed documentation CI in the report; its own final head SHA and exact-head CI are recorded in Draft PR #15 and the final handoff because a Git commit cannot recursively embed its own SHA.

Evidence: **VERIFIED BY CODE INSPECTION** and **VERIFIED BY CI**.

## 3. Mutation inventory

The inventory was built from actual current UI entry points before Phase 5 fixes. Unsupported or service-only mutations were not promoted into product flows.

| Domain | Supported UI mutation | Canonical boundary | Authorization boundary | Canonical rows/effects | Result / convergence | Affected presentation surfaces |
|---|---|---|---|---|---|---|
| Booking | Create | `create_booking_with_spaces` trusted RPC | authenticated Location role/capability + DB role checks | Booking, Space reservations, generated operational work/activity where applicable | RPC UUID → provider refresh; Realtime also refreshes | Bookings, Calendar, Today, Location Overview |
| Booking | Status/check-in/check-out lifecycle | `set_booking_status` trusted RPC and established lifecycle helpers | Location role + DB lifecycle checks | Booking status, active reservation state and lifecycle side effects | trusted result → provider refresh | Bookings, Calendar, Today, Location Overview, related tasks/spaces where applicable |
| Task | Create | `create_task_with_checklist` trusted RPC | Location task role | Task + checklist + activity | UUID → refresh | Tasks, Today, Location Overview |
| Task | Checklist toggle | `set_task_checklist_item_completed` trusted RPC | Task Location role + terminal-state checks | exact checklist item | RPC completion → refresh | Tasks, Today/detail projections |
| Task | Complete | `complete_task_with_operations` trusted RPC | Location role + lifecycle prerequisites | Task completion plus canonical Space/operational effects where required | trusted result → refresh | Tasks, Today, Location Overview, Space housekeeping where applicable |
| Maintenance | Create | `create_maintenance_issue` trusted RPC | Location maintenance role | issue + related reservation/task/activity where applicable | UUID → refresh | Maintenance, Today, Calendar, Location Overview, related Space |
| Maintenance | Resolve/status lifecycle | `set_maintenance_issue_status` trusted RPC | Location role + lifecycle rules | issue status/resolution, maintenance reservation/Space effects | trusted result → refresh | Maintenance, Today, Calendar, Location Overview, Space |
| Location | Create | direct table action | RLS / organization admin | one Location | returned canonical row → auxiliary activity → refresh | Locations, shell/workspace selection, timezone-dependent projections |
| Location | Multi-field edit | direct table action | RLS / Location manager/admin roles | exact Location row | canonical returned row → activity → refresh | Locations, shell, all Location-derived labels/timezone projections |
| Space | Create | direct table action | Location-scoped RLS | one Space | returned row → activity → refresh | Spaces, Calendar, Today, Location Overview, Booking relation labels |
| Space | Multi-field edit | direct table action | Location-scoped RLS | exact Space | returned row → activity → refresh | Spaces plus related cross-module surfaces |
| Space | Operational/occupancy/housekeeping status | provider → Space update action | Location-scoped RLS | exact Space | update → activity → refresh | Spaces, Today, Calendar/Booking readiness, Location Overview |
| Asset | Create/edit | direct table action | Location-scoped RLS | exact Asset | returned/create or checked update → activity → refresh | Assets, Maintenance relationship labels |
| Person | Profile create/edit | `save_person_profile` trusted RPC | organization admin | Person and, when access parameters are present, membership/access relationships | RPC → refresh | People, assignee labels, Location-manager derivation, access presentation |
| Staff access | Provision/reset | `staff-accounts` Edge Function + private trusted DB functions/Auth admin boundary | authenticated Owner/Admin with server-side recheck | exact Person/Auth user/membership/Location assignments; reset targets DB-resolved Auth identity | server result → refresh | People/access/session behavior |
| Inventory Category | Create | direct table insert | organization-admin RLS | category | returned ID → auxiliary activity → refresh | Inventory catalog/filter/aggregate surfaces |
| Inventory Item | Create | direct table insert | organization membership + management role RLS | item | returned ID → activity → refresh | Inventory catalog/cards/settings/movement selection |
| Stock Location | Create | direct table insert | Location-management RLS | stock location | returned ID → activity → refresh | stock-location cards, movement source/destination choices |
| Inventory threshold | Set/update | `location_inventory_settings` upsert | Location-management RLS | one Location × Item threshold | upsert → activity → refresh | item minimum/status, low/out warning/aggregate presentation |
| Stock Movement | Record | `record_stock_movement` transactional RPC | Location inventory role + special adjustment rules | movement + locked canonical balances + activity | result → canonical provider re-read; Realtime refresh | ledger, balances, item cards, low/out counts, stock-location cards |

Additional inventory conclusions:

- `update_booking_with_spaces` exists at repository/service level, but the current Booking UI does not expose a supported multi-field edit form.
- `TasksView` contains an update branch, but the current UI has no actual entry point that places an existing Task into that edit mode; supported Task mutations are create/checklist/complete.
- Inventory Item and Stock Location update services/provider actions exist, but no current user-facing edit entry point was found for them.
- No current product UI exposes a physical delete mutation for these operational domains. Phase 5 therefore did not invent delete flows.

Evidence: **VERIFIED BY CODE INSPECTION**, with trusted mutation contracts additionally **VERIFIED BY HOSTED DATA** and **VERIFIED BY DATABASE/INTEGRATION TEST** where applicable.

## 4. Create findings

### F1 — Booking commit acknowledgement was incorrectly coupled to a second read

**Severity: P1. Fixed.**

Before Phase 5, `create_booking_with_spaces` could successfully commit and return the canonical Booking UUID, after which the repository performed `getById()`. If that immediate read failed or returned no row because of a transient read-after-write/transport problem, the repository reported `success:false` even though the canonical Booking already existed. A normal retry could then create another valid Booking rather than recovering the first result.

The fix treats the trusted RPC's returned UUID as the canonical commit acknowledgement. The follow-up `getById()` is enrichment only: when it succeeds, the created Booking object is returned; when it is temporarily unavailable, the create still returns success and the shared provider refresh/realtime path converges presentation to canonical state.

Other create flows were inspected for generated canonical identity, relationship IDs, default/lifecycle state and refresh behavior. Trusted Task/Maintenance/Booking creates use server-generated IDs and canonical transactional boundaries. Direct CRUD creates use database-returned IDs/rows; no temporary UI identity becomes canonical.

Evidence for F1: **VERIFIED BY COMPONENT/UNIT TEST** and trusted Booking transaction/concurrency semantics **VERIFIED BY DATABASE/INTEGRATION TEST**. Hosted populated Booking create UAT is **ENVIRONMENT-BLOCKED**.

## 5. Update findings

### F6 — stale edit modal could replay snapshot A over newer canonical B

**Severity: P1. Fixed for confirmed supported flows.**

The stale-edit concern was reproduced rather than inferred only from code shape. Actual supported multi-field forms initialized local state from canonical entity A and retained that local state while the provider could refresh to newer entity B. Saving from the still-open form replayed the full local A-shaped payload, so a user changing field X could silently restore unrelated fields that another canonical update had changed in B.

Confirmed affected UI entry points:

- Location full edit;
- Space full edit;
- Space operational/occupancy/housekeeping status modal;
- Asset full edit;
- Person profile/access edit, including provisioning an already-open existing Person from stale profile/access state.

The canonical A→B reproduction was encoded as component regressions: open from A → rerender provider with same ID/newer `updatedAt` B and an unrelated changed field → edit X in the unchanged local form → Save. After the fix the underlying mutation function is not called and the modal exposes a conflict error.

The narrow fix compares the snapshot's `id + updatedAt` against the current provider-visible canonical entity immediately before Save. If the current entity is absent or has a different `updatedAt`, Save rejects; the form is not blindly resynchronized and unsaved typing is preserved.

This is deliberately not described as universal database serializability. It prevents the confirmed case where canonical B has already reached the provider before Save. A remote write that occurs after the last provider refresh and races the subsequent database write remains governed by existing DB/RPC semantics; Phase 5 did not add broad row-version infrastructure without stronger evidence.

Non-findings from the edit-flow matrix:

| Flow | Current edit-form status | Lost-update conclusion |
|---|---|---|
| Booking multi-field edit | no current user-facing edit entry point | no stale-modal finding |
| Task multi-field edit | code branch exists but no current UI entry point opens an existing Task for edit | no supported-flow finding |
| Maintenance | create + lifecycle/status patch only | no full stale-form finding |
| Inventory Category | create-only UI | no stale edit form |
| Inventory Item | update service/provider exists; no current edit UI found | no supported-flow finding |
| Stock Location | update service/provider exists; no current edit UI found | no supported-flow finding |
| Inventory threshold | actual editable control; handled separately by F5 draft/base guard | fixed separately |

No mass refactor was performed.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST**, **VERIFIED BY CODE INSPECTION**, and availability of canonical `updated_at` fields **VERIFIED BY HOSTED DATA**.

## 6. Delete / archive / deactivate findings

No current in-scope physical delete UI was found, so Phase 5 does not claim delete convergence evidence or invent delete behavior.

Canonical lifecycle/inactive fields exist in several domains, but a service method existing without an exposed product action was not treated as a supported delete/archive mutation. Person status is editable as part of Person profile semantics; Inventory catalog `active` state is preserved canonically, while the current UI does not expose a broad catalog deactivate editor.

No defect was reproduced in which a supported delete/archive action disappeared optimistically and later resurrected, because no such current action exists in the audited UI surface.

Evidence: **VERIFIED BY CODE INSPECTION**.

## 7. Lifecycle mutation findings

### F3 — stale/missing Space status target could silently no-op

**Severity: P1. Fixed.**

`updateSpaceStatuses` previously looked up the target in current provider state and returned normally when the Space was no longer present. Because the UI mutation wrapper treats a resolved Promise as success, an obsolete status action could appear complete despite no canonical mutation.

The provider now rejects with a real error when the Space no longer exists in the current snapshot. F6 additionally guards an already-open Space status modal when the same Space still exists but has advanced to a newer canonical version.

Booking lifecycle remains authoritative in trusted database functions. Existing database tests preserve valid transition rules, double check-in/out prevention, reservation release and generated operational effects. Task completion and Maintenance status transitions remain trusted RPC operations; Phase 5 did not move lifecycle authority into presentation code.

Evidence: F3 **VERIFIED BY COMPONENT/UNIT TEST**; Booking/Task/Maintenance lifecycle rules **VERIFIED BY DATABASE/INTEGRATION TEST** and trusted function definitions **VERIFIED BY HOSTED DATA**.

## 8. Inventory mutation findings

### F4 — ambiguous Stock Movement failure did not immediately reconcile presentation

**Severity: P2. Fixed.**

The Stock Movement RPC already preserved transactional truth and correctly returned failure for database/transport errors. The provider, however, refreshed canonical Inventory state only when `result.success` was true. A transport disconnect can be commit-ambiguous from the client viewpoint, so presentation could remain on the pre-attempt snapshot until a later Realtime event or reload.

The provider now performs a canonical refresh after every Stock Movement attempt, regardless of the returned success flag, then returns the original result unchanged. Therefore a `40P01`, `40001` or transport failure is still reported as failure and never invented as success; the re-read exists only to converge presentation to whatever canonical state actually exists.

### F5 — threshold writes on every keystroke could lose final intent and overwrite newer canonical data

**Severity: P1. Fixed.**

The minimum-stock input previously invoked the backend from `onChange`. The shared mutation hook correctly suppresses repeated submissions while one request is pending, but this meant normal multi-digit typing could persist an intermediate value while later keystrokes were ignored.

The threshold control now keeps a local draft while typing and commits only the final valid value on blur/Enter. It stores the canonical base value from edit start. If Realtime/provider refresh changes the canonical threshold before commit, the stale draft is rejected rather than overwriting the new value.

Inventory transactional truth remains entirely server-side. No balance is calculated as authoritative browser state, and no RPC/concurrency rule was weakened.

Evidence: F4/F5 **VERIFIED BY COMPONENT/UNIT TEST**; transport failure non-success tests **VERIFIED BY COMPONENT/UNIT TEST**; transactional balance/concurrency **VERIFIED BY DATABASE/INTEGRATION TEST**.

## 9. Read-after-write findings

Normal supported mutation convergence remains:

`UI intent → validation → trusted RPC/RLS write → canonical commit/result → provider refresh → shared canonical collections → all list/detail/aggregate surfaces`.

Realtime is an additional convergence trigger rather than mutation authority.

F1 was the principal create read-after-write defect: a secondary read incorrectly changed the interpretation of an already-committed create. F2 was the analogous direct-CRUD post-commit defect involving auxiliary activity logging. F4 addresses commit-ambiguous Inventory attempts by forcing a canonical read even when the client result remains failure.

Fresh navigation/reload uses `loadSupabaseBootstrap`, so no Phase 5 fix creates a UI-only record that disappears on reload. Existing provider generation logic discards stale refreshes and does not retain a previously successful snapshot as current truth after a failed canonical refresh.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST**, **VERIFIED BY CODE INSPECTION**, with canonical transactional invariants **VERIFIED BY DATABASE/INTEGRATION TEST**.

## 10. Failed mutation findings

### F2 — auxiliary Activity failure could falsely fail a committed direct mutation

**Severity: P1. Fixed.**

For direct-table CRUD, the canonical entity write was already committed before the provider separately called `log_activity`. If that auxiliary append failed, the Promise previously rejected and the UI could claim the whole mutation failed even though a reload showed the new canonical entity.

`logActivity` now handles this post-commit auxiliary failure as best-effort: it warns and allows the provider to continue to canonical refresh. This does **not** make activity logging atomic and does not hide failures of trusted canonical mutation RPCs. Trusted RPCs that own activity inside their transaction remain atomic under their existing database contract.

Other failure paths remain preserved:

- authorization/RLS rejection does not mutate UI canonical state;
- trusted lifecycle/invariant violations remain failures;
- direct Asset update already requires exactly one returned row, so zero-row target/scope mismatch is not success;
- stale Space target now rejects (F3);
- stale edit snapshot now rejects (F6);
- Stock Movement `40P01`, `40001` and transport disconnect remain `success:false` while provider re-reads canonical state (F4);
- invalid NaN/numeric/domain values remain protected by existing database validation tests.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST** and **VERIFIED BY DATABASE/INTEGRATION TEST**.

## 11. Duplicate-submit / idempotency findings

The common `useMutation` hook uses an in-flight ref guard and disables relevant controls while a mutation is pending. This prevents ordinary click + click / Enter + click duplicate submissions for form actions routed through it.

No generic idempotency infrastructure was introduced. Phase 5 found one concrete interaction bug related to this suppression: F5 incorrectly placed persistence on every threshold keystroke, so intentionally suppressing concurrent mutations discarded later user intent. The fix moves threshold persistence to a single final commit event rather than weakening duplicate-submit protection.

Booking concurrency/idempotent lifecycle behavior remains enforced in trusted database boundaries. Existing tests continue to prove double lifecycle operations do not duplicate canonical side effects where product semantics prohibit them.

F1 also removes an avoidable retry trigger: a committed Booking is no longer mislabeled failed merely because the enrichment read failed.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST**, **VERIFIED BY CODE INSPECTION**, and lifecycle/concurrency behavior **VERIFIED BY DATABASE/INTEGRATION TEST**.

## 12. Location-transition race findings

The provider owns one canonical organization snapshot plus `currentLocationId`; changing Location does not create a second Location-specific canonical store.

Existing generation invalidation and Location scoping prevent obsolete refresh generations from publishing over a newer account/scope. Create/edit forms that permit Location choice use canonical IDs rather than display names. Immutable scope fields remain disabled where established in earlier phases.

For the newly confirmed stale-edit class, an entity disappearing from the current authorized/provider snapshot before Save is now rejected by the shared edit snapshot guard on affected actual edit flows. This covers a Location/access transition that makes an open target no longer current rather than silently submitting stale local data.

No new cross-Location P0 mutation was reproduced.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST** and **VERIFIED BY CODE INSPECTION**.

## 13. Account / access-transition findings

Phase 1 session/authorization architecture remains authoritative and unchanged.

Existing provider regressions verify:

- account A → account B clears old canonical presentation immediately;
- auth identity change invalidates prior refresh generation;
- revoked membership clears operational state/channel on revalidation;
- removal of the final Location assignment clears obsolete selected Location;
- old channels are removed;
- failed refresh does not preserve an old successful snapshot as current truth.

Staff provisioning continues to use the Edge Function/private trusted boundary. Existing tests cover ambiguous commit handling: a newly created Auth identity is not enabled as if provisioning succeeded when the DB commit outcome is uncertain.

F6 adds a UI-level guard for an already-open Person edit whose current Person version has changed or disappeared from provider state before profile/access Save. It does not replace server authorization.

No stale successful mutation response was reproduced that repopulates a different signed-in account. P0 remains zero.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST**, staff/database boundaries **VERIFIED BY DATABASE/INTEGRATION TEST**, and hosted authorization contracts **VERIFIED BY HOSTED DATA**.

## 14. Realtime convergence findings

Realtime remains a convergence mechanism only. The provider subscribes to canonical operational/reference tables including Organizations, memberships/Location assignments, Locations, Spaces, People, Bookings/reservations, Tasks/checklist items, Assets, Maintenance, Inventory catalog/settings/locations/balances/movements and Activity Logs.

Each event schedules a debounced canonical bootstrap refresh. Realtime payloads are not applied as authoritative domain state.

Existing tests verify one channel across ordinary refreshes, burst debouncing, old-channel cleanup and stale-generation protection. F6 intentionally does not disable Realtime or overwrite active form input when B arrives: the provider may update normally, the local draft remains, and Save detects the advanced canonical `updatedAt` before replaying stale fields.

Duplicate Realtime events therefore result in canonical re-reads, not duplicate records. Realtime after a failed mutation also cannot by itself convert that failure into success state; canonical re-read determines presented data.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST** and **VERIFIED BY CODE INSPECTION**.

## 15. Cross-surface mutation reconciliation

Important mutation-to-surface reconciliation paths are:

- Booking create/status → Bookings list → Calendar → Today arrivals/departures → Location Overview and related generated operational work;
- Task create/checklist/complete → Tasks → Today → Location Overview; completion can update canonical Space housekeeping through the trusted operation;
- Maintenance create/resolve → Maintenance → Today/open attention → Calendar maintenance blocking → Location Overview → related Space/reservation state;
- Location create/edit → Location list/shell/workspace → all Location name/timezone-dependent presentation after shared refresh;
- Space create/edit/status → Spaces → Calendar/Today/Location Overview → Booking readiness/relationship labels as applicable;
- Asset create/edit → Assets → Maintenance relationship labels;
- Person/profile/access → People → Task/Maintenance assignee labels → Location manager derivation → access/session behavior;
- Stock Movement → movement ledger + canonical balances → item cards → low/out counts → stock-location summaries;
- minimum-stock threshold → item minimum → stock status → warning/aggregate presentation.

All use the same refreshed provider snapshot; Phase 5 introduced no second canonical store and no authoritative optimistic aggregates.

Evidence: **VERIFIED BY CODE INSPECTION**, focused changed paths **VERIFIED BY COMPONENT/UNIT TEST**, and core transaction effects **VERIFIED BY DATABASE/INTEGRATION TEST**.

## 16. Fresh-load verification

A full application reload/fresh session re-enters `loadSupabaseBootstrap`; it does not hydrate from local optimistic mutation objects. The canonical Supabase query path therefore remains the fresh-load source of truth.

Phase 5 specifically eliminated cases likely to produce `after save ≠ after reload` confusion:

- F1 no longer calls an already-committed Booking a failure because a second read failed;
- F2 no longer calls a committed direct CRUD action failed merely because auxiliary activity append failed;
- F4 explicitly re-reads after ambiguous Inventory movement attempts;
- F5 writes only final threshold intent and rejects a stale threshold base;
- F6 blocks a stale full-form replay after provider has already moved to B.

Hosted fresh-session mutation UAT with representative operational records remains unavailable because the hosted project lacks those rows. Automated provider/database evidence is not relabeled as live hosted UAT.

Evidence: architecture **VERIFIED BY CODE INSPECTION** and **VERIFIED BY COMPONENT/UNIT TEST**; populated hosted fresh-load UAT **ENVIRONMENT-BLOCKED**.

## 17. Date / time mutation findings

No new Phase 5 date/time mutation defect was confirmed.

Existing Phase 2 conversion remains authoritative for Booking/Task datetime-local input: Location IANA timezone is used to convert civil input to canonical ISO instant and to render canonical values back to operational presentation. Existing regression still validates the `Asia/Ho_Chi_Minh` round-trip without browser-UTC double shift.

Server-owned timestamps remain server-owned in trusted lifecycle/Inventory operations. Stock Movement timestamps, Booking lifecycle effects, Task completion and Maintenance resolution are not invented by UI state.

F6 version guards use canonical mapped `updatedAt` from the provider only to detect that the already-open snapshot has changed; they do not reinterpret business dates or generate lifecycle timestamps.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST**, **VERIFIED BY CODE INSPECTION**, and hosted `updated_at` field availability **VERIFIED BY HOSTED DATA**.

## 18. Relationship mutation findings

Mutation relationships continue to use canonical IDs rather than display names/emails where canonical IDs exist.

Hosted trusted function inspection confirms relationship validation for important mutations, including:

- Booking Space IDs belong to the Booking Location;
- Task optional Space/Booking/Asset/Maintenance relationships must belong to the Task Location/organization;
- Maintenance Space/Asset/assignee relationships are scope-validated;
- staff provisioning binds exact Person/Auth membership and assigned Location IDs;
- Stock Movement validates Inventory Item and source/destination Stock Locations against the requested Location;
- Location Inventory Setting validates Location/Item organization consistency through existing protections.

Hosted read-only integrity queries returned zero for missing Location relationships, cross-organization Inventory-setting mismatch and negative Stock Balances in current hosted data.

No Phase 5 relationship-target-by-label defect was reproduced.

Evidence: **VERIFIED BY HOSTED DATA** and **VERIFIED BY DATABASE/INTEGRATION TEST**.

## 19. Hosted Supabase evidence

The connected hosted Supabase project was inspected non-destructively. No fixture was created merely to manufacture stronger evidence.

Hosted row availability during Phase 5 closeout:

| Canonical table | Rows |
|---|---:|
| `locations` | 1 |
| `people` | 2 |
| `spaces` | 0 |
| `bookings` | 0 |
| `space_reservations` | 0 |
| `tasks` | 0 |
| `maintenance_issues` | 0 |
| `assets` | 0 |
| `inventory_categories` | 0 |
| `inventory_items` | 0 |
| `stock_locations` | 0 |
| `stock_movements` | 0 |
| `stock_balances` | 0 |
| `location_inventory_settings` | 0 |

Hosted catalog inspection confirmed `updated_at` on the versioned operational entities used by the edit-flow analysis, including Locations, Spaces, Bookings, Tasks, Maintenance Issues, People, Assets, Inventory Items, Stock Locations and Location Inventory Settings.

RLS remains enabled/scoped under the established Phase 1 boundary. Examples inspected include Location/Space/Asset write roles, People admin updates, Inventory Item management roles, Stock Location and threshold Location-role policies, and read policies based on organization membership / `can_access_location` as appropriate.

Trusted function definitions inspected non-destructively included Booking create/update/status, Task create/update/checklist/complete, Maintenance create/status, Person/profile/access/staff helpers and transactional Stock Movement. Existing authorization, row locking, lifecycle checks, relationship checks and Inventory balance transaction boundaries remain intact.

Hosted current-data integrity checks returned zero for:

- Space missing Location;
- Asset missing Location;
- Task missing Location;
- Maintenance Issue missing Location;
- Stock Location missing Location;
- Location Inventory Setting organization mismatch;
- negative Stock Balance.

Evidence classification:

- schema/RLS/function definitions and hosted row counts: **VERIFIED BY HOSTED DATA**;
- native PostgreSQL integrity/concurrency and repository database suite: **VERIFIED BY DATABASE/INTEGRATION TEST**;
- Phase 5 UI/provider mutation regressions: **VERIFIED BY COMPONENT/UNIT TEST**;
- populated live hosted mutation → Realtime → navigation/reload UAT: **ENVIRONMENT-BLOCKED**.

## 20. Complete P0 / P1 / P2 findings table

| ID | Severity | Confirmed defect | Status | Primary evidence |
|---|---|---|---|---|
| F1 | P1 | Trusted Booking create could commit successfully but be reported failed when the immediate enrichment read failed/null, encouraging duplicate retry. | Fixed | **VERIFIED BY COMPONENT/UNIT TEST** + trusted transaction **VERIFIED BY DATABASE/INTEGRATION TEST** |
| F2 | P1 | Auxiliary Activity append failure after direct CRUD could turn an already-committed canonical entity mutation into a false UI failure. | Fixed | **VERIFIED BY COMPONENT/UNIT TEST** |
| F3 | P1 | Space status mutation silently resolved when its target was no longer in current provider state. | Fixed | **VERIFIED BY COMPONENT/UNIT TEST** |
| F4 | P2 | Failed/transport-ambiguous Stock Movement attempt did not force immediate canonical re-read, permitting transient stale Inventory presentation. | Fixed | **VERIFIED BY COMPONENT/UNIT TEST** + transaction **VERIFIED BY DATABASE/INTEGRATION TEST** |
| F5 | P1 | Inventory threshold persisted on every keystroke; in-flight suppression could drop final user intent, and a stale draft could overwrite a newer canonical threshold. | Fixed | **VERIFIED BY COMPONENT/UNIT TEST** |
| F6 | P1 | Supported full edit forms could replay stale snapshot A after provider had refreshed the entity to B, silently overwriting unrelated newer canonical fields. Affected Location, Space full/status, Asset and Person/profile-access edit flows. | Fixed | **VERIFIED BY COMPONENT/UNIT TEST** + `updated_at` availability **VERIFIED BY HOSTED DATA** |

Final severity totals: **P0 = 0 / P1 = 5 / P2 = 1**.

No speculative observations were promoted into findings. F6 is one systemic lost-update finding rather than one inflated finding per affected entity.

## 21. Root causes

### F1 — commit/read coupling

The repository treated an optional post-commit Booking read as part of the create commit decision instead of treating the trusted RPC UUID as acknowledgement that the transaction completed.

### F2 — secondary side effect on the primary success path

Direct canonical CRUD and auxiliary Activity append were separate commits, but provider control flow allowed the second operation to redefine the user-visible result of the first.

### F3 — silent missing-target branch

The provider returned from a stale Space target lookup rather than rejecting a mutation whose canonical target was no longer current.

### F4 — refresh conditioned on client success certainty

Inventory provider refresh was gated by `result.success`, although transport errors can leave the client uncertain about server commit outcome. The server transaction itself was not defective.

### F5 — persistence attached to input mechanics

Threshold persistence was bound to every `onChange`, while the generic mutation wrapper deliberately serializes/suppresses concurrent submits. A per-keystroke write therefore conflicted with the interaction semantics of that wrapper.

### F6 — full snapshot replay without current-version check

Confirmed multi-field edit forms copied entity A into local form state and correctly did not overwrite unsaved typing when provider state changed. Their Save paths, however, replayed the full local snapshot without checking that the provider still exposed the same canonical `updatedAt` version. A provider-received B could therefore be overwritten by unrelated stale A fields.

Evidence: **VERIFIED BY CODE INSPECTION** and each changed behavior **VERIFIED BY COMPONENT/UNIT TEST**.

## 22. Exact fixes

### F1 fix

`SupabaseBookingRepository.createWithConcurrencyCheck` treats successful `create_booking_with_spaces` UUID return as commit acknowledgement. `getById` is best-effort enrichment; its failure no longer changes committed create success to failure.

### F2 fix

The auxiliary `logActivity` wrapper catches post-commit append failure, emits a warning and returns without failing the already-committed core CRUD path. This does not alter trusted server-transaction logging or claim activity append atomicity.

### F3 fix

`updateSpaceStatuses` throws when the current provider cannot resolve the requested Space target.

### F4 fix

`recordStockMovement` always awaits shared provider refresh after the RPC attempt, then returns the original RPC result unchanged. Failure remains failure; refresh only reconciles canonical state.

### F5 fix

Inventory minimum-stock input uses local drafts. `onChange` no longer writes. Blur/Enter commits one final finite non-negative value. Draft base is compared with current canonical minimum; an advanced canonical value rejects the stale draft.

### F6 fix

A narrow shared `assertEditSnapshotCurrent` helper compares `id + updatedAt` from the opened snapshot to the current provider entity. It is applied only to confirmed actual edit entry points: Location full edit, Space full/status, Asset full edit and existing-Person profile/access Save. Missing/currently inaccessible entity or advanced version rejects Save while keeping unsaved form input intact.

No production fix changed schema, migrations, RLS, grants, trusted RPC boundaries, Booking concurrency, Inventory transactions, staff provisioning architecture, provider architecture, responsive behavior or canonical persistence ownership.

Evidence: **VERIFIED BY CODE INSPECTION** and **VERIFIED BY COMPONENT/UNIT TEST**.

## 23. Regression coverage

Phase 5 adds focused regressions in:

- `src/__tests__/dataPresentationPhase5.test.ts`
- `src/__tests__/dataPresentationPhase5Provider.test.tsx`
- `src/__tests__/dataPresentationPhase5Ui.test.tsx`
- `src/__tests__/staleEditPhase5.test.tsx`
- `src/__tests__/editSnapshotGuardPhase5.test.ts`

New contracts proven include:

1. committed Booking create remains success when immediate post-commit read is unavailable;
2. auxiliary Activity append failure does not falsely fail committed direct CRUD;
3. failed/ambiguous Stock Movement retains `success:false` but causes canonical provider re-read;
4. missing Space status target rejects instead of silently resolving;
5. threshold typing `2` → `25` does not persist intermediate keystrokes and commits `25` exactly once;
6. stale threshold draft does not overwrite a newer canonical threshold;
7. same edit snapshot version is allowed;
8. newer edit snapshot version is rejected;
9. target absent from current authorized provider snapshot is rejected;
10. Location A→B stale modal save is rejected;
11. Space full A→B stale modal save is rejected;
12. Space status A→B stale modal save is rejected;
13. Asset A→B stale modal save is rejected;
14. Person/profile-access A→B stale modal save is rejected.

Existing regressions retained and green include:

- authorization/session generation invalidation and account switching;
- membership/Location revocation;
- Realtime burst/channel lifecycle;
- failed refresh clearing stale snapshot;
- Booking half-open reservation semantics and overlap protection;
- Task/Maintenance lifecycle restrictions;
- staff provisioning identity/authorization/ambiguous-commit behavior;
- Inventory transport `40P01`, `40001` and disconnect never inventing success;
- database NaN/scope/relationship protections;
- Booking and Inventory native concurrency.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST** and **VERIFIED BY DATABASE/INTEGRATION TEST**.

## 24. Remaining evidence gaps

The principal gap is live hosted mutation convergence with representative operational data. Hosted canonical data currently contains one Location and two People but zero Spaces, Bookings, Tasks, Maintenance Issues, Assets and Inventory/Stock operational rows.

Therefore Phase 5 cannot honestly label the following as populated hosted UAT:

- Booking create/status → Realtime → Calendar/Today/Location Overview → fresh session;
- Task/Maintenance mutation → all populated cross-surfaces → fresh session;
- live Stock Movement → balance + ledger + warning/aggregate reconciliation;
- Location A→Location B race with two populated operational scopes;
- live A→B stale-edit conflict across multiple browser sessions;
- live permission revocation in the middle of a populated operational edit;
- populated non-zero→non-zero aggregate convergence after mutations.

These remain **ENVIRONMENT-BLOCKED**.

The Phase 5 F6 guard specifically proves and fixes the reproduced client case where B has already been received by the provider before Save. It is not evidence of a database compare-and-swap/version predicate for a write that races after the last provider refresh; no such broad infrastructure was introduced without a reproduced requirement.

No unsafe fixture, authorization bypass or destructive hosted mutation was used to remove an evidence gap. Automated DB/component evidence is not mislabeled as hosted live verification.

## 25. Validation results

Final implementation SHA:

`7147787e64b409a4e482757c8ceabca6eccd28e5`

Implementation CI:

- workflow: `CI`
- run number: `#178`
- workflow run id: `34442577473`
- head branch: `codex/data-presentation-integrity-phase5`
- exact head SHA: `7147787e64b409a4e482757c8ceabca6eccd28e5`
- result: **SUCCESS**

Full implementation validation on that run:

- Bun runtime: `1.4.2`;
- Node: `24.21.0`;
- native PostgreSQL: `17.10`;
- native migrations applied: `27`;
- native Booking concurrency: one winner; loser blocked; loser did not commit; SQLSTATE `23P01`; canonical result `1` Booking / `1` reservation / `2` generated Tasks;
- native Inventory concurrency: one transaction committed and one lost with SQLSTATE `40P01`; canonical balances `[105, 94]`, total `199`; committed movements `2`; loser partial rows `0`;
- `NATIVE_AUDIT_PASS`;
- `NATIVE_AUDIT_STOPPED`;
- `NATIVE_AUDIT_CLEANUP_VERIFIED`;
- dependency install: success;
- TypeScript lint (`tsc --noEmit`): success;
- Bun tests: **198 pass / 0 fail**, **530 expect() calls**, **26 files**;
- Vitest: **26 files passed / 198 tests passed**;
- Inventory transport tests explicitly preserve `40P01`, `40001` and connection-disconnect as non-success;
- dependency/security audit: **No vulnerabilities found**, `336` packages checked;
- production build: Vite `6.4.3`, **1,760 modules transformed**, success.

Documentation report CI checkpoint:

- report commit: `6b03d7c463258611538f1e8438a8905cc4d9a053`;
- CI `#179`, workflow run `34442952261`;
- result: **SUCCESS**;
- all native PostgreSQL, install, lint, Bun, Vitest, dependency audit and production build steps completed successfully.

Non-failing warnings remain informational: `react-test-renderer` deprecation/testing-environment warnings, future Vite config/esbuild/oxc warnings, chunk-size warning, and Actions Node 20 deprecation messaging while the workflow runs Node 24. No Phase 5 integrity gate failed on the locked implementation head or report checkpoint.

Evidence: native database gates **VERIFIED BY DATABASE/INTEGRATION TEST**; application tests **VERIFIED BY COMPONENT/UNIT TEST**; workflow identity/result **VERIFIED BY CI**.

## 26. SHA checkpoints

- Starting `main`: `0b9778c91e0e17b517c71940e42c7943d6e3218e`
- Initial Phase 5 continuation checkpoint: `cd6261448e4d98feb49536234245608e1259ea87`
- Stale-edit reproduction test checkpoint: `4bd2aa03e662d902b62b150545f969bc26937b5f`
- Final implementation SHA: `7147787e64b409a4e482757c8ceabca6eccd28e5`
- Exact implementation CI: `#178`, workflow run `34442577473`, **SUCCESS**
- Completed 26-section report commit: `6b03d7c463258611538f1e8438a8905cc4d9a053`
- Exact report-commit CI: `#179`, workflow run `34442952261`, **SUCCESS**
- Final documentation/head SHA and its exact CI: recorded in Draft PR #15 and final handoff because the current Git object cannot self-reference its own SHA.

Final diff hygiene was reviewed from `0b9778c91e0e17b517c71940e42c7943d6e3218e`. Production changes map only to F1–F6. An unrelated Space copy drift identified during review was removed before implementation lock. No migrations, schema, RLS, authorization, grants, trusted RPCs, Booking concurrency, Inventory transaction rules, broad state architecture, responsive redesign or Phase 6 work were introduced.

Final Phase 5 classification: **PASS WITH FIXES — P0 = 0 / P1 = 5 / P2 = 1**.
