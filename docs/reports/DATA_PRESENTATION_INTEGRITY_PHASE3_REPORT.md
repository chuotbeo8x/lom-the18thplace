# LOM — Data Presentation Integrity Audit — Phase 3

## 1. Starting SHA

- Repository: `chuotbeo8x/lom-the18thplace`
- Exact starting `main`: `83291c7c6db50b6543cb65501fea6d00d1b54613`
- Phase 1 and Phase 2 were reviewed and treated as closed unless a Phase 3 relationship required their endpoint behavior to be verified.
- No deploy and no merge were performed.

## 2. Branch

- Branch: `codex/data-presentation-integrity-phase3`
- Draft PR: #13
- Continuation authoritative head before final closeout work: `c603a8b3b747580a8877a70fa5206e8d5b69af6e`.
- Final implementation SHA: `8a764c4f37b111743c659dfff1592dca51d1f2f8`.

## 3. Canonical/domain data paths traced

Phase 3 traced the actual presentation paths rather than treating provider presence as correctness:

- Inventory: `inventory_categories`, `inventory_items`, `stock_locations`, `location_inventory_settings`, `stock_balances`, `stock_movements` → Location/Organization RLS and trusted `record_stock_movement` RPC → `SupabaseOperationalReader`/mappers → `loadSupabaseBootstrap` → `SupabaseAppProvider`/`useApp` Location projection → `InventoryView`.
- Assets: `assets` → Location/Space FKs and Location RLS → `SupabaseOperationalReader.assets` → mapper/provider → `AssetsView`, plus exact `asset_id` relationships in Maintenance/Task surfaces.
- People domain presentation: `people` plus existing membership/location-access projection → `loadPeopleWithAccess` → `Person.id`, roles and assigned Location IDs → `PeopleView` and exact-ID Task/Maintenance/Location relationship presentation. Person and Auth User remain distinct.
- Spaces: `spaces` → canonical `location_id` → `SupabaseSpaceReader`/provider → `SpacesView`, Booking/Asset/Maintenance/Task relationship resolution by Space ID.
- Location managers: active/current People access projection → `location_manager` role plus assigned Location IDs → derived `Location.managerIds` presentation projection → Location cards and Location Overview.
- Mutations use the existing provider actions and canonical Supabase writes/RPCs, followed by `refresh()`; no second persistence store or client-authoritative canonical state was introduced.

Evidence: **VERIFIED BY CODE INSPECTION**, **VERIFIED BY DATABASE/INTEGRATION TEST**, and for targeted projections **VERIFIED BY COMPONENT/UNIT TEST**.

## 4. Inventory findings

Canonical displayed balances continue to come from `stock_balances`; the UI summary only aggregates those canonical balances across active stock locations and applies the canonical item/default or Location threshold. Stock movement mutations remain transactional and server-authoritative through `record_stock_movement`; Phase 3 did not change balance writes or movement invariants.

Confirmed defects:

- F1: selected-Location Inventory showed organization-wide stock movement history because `useApp()` returned the full provider `stockMovements` array. Fixed by projecting movement rows by exact `movement.locationId` when `currentLocationId` is selected.
- F2: selected-Location Inventory settings and new stock-location creation still exposed other Locations. Fixed by using the already-defined selected-Location list and locking the Location selector inside a Location workspace.
- F6: movement performer presentation exposed a Person UUID instead of the related Person name. The reader now joins the exact `performed_by_person_id` FK and the mapper prefers the joined Person name, preserving the historical label fallback.
- F7: movement timestamps used browser-local time. They now resolve the movement's canonical Location and format `createdAt` in that Location's IANA timezone.

Zero balances remain distinct from query failure: the bootstrap query set fails as a whole on reader failure and Phase 1 provider lifecycle protections clear stale snapshots rather than manufacturing a canonical zero result.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST**, **VERIFIED BY DATABASE/INTEGRATION TEST**, **VERIFIED BY CODE INSPECTION**. Hosted live Inventory rows are absent, so live hosted Inventory UAT is **ENVIRONMENT-BLOCKED**.

## 5. Asset findings

Assets are keyed by exact `Asset.id`, scoped by exact `locationId`, and resolve Location/Space labels using canonical IDs. Maintenance/Task references also use `assetId`; no name/code guessing was found.

Confirmed defects:

- F3: Asset edit advertised Location reassignment although canonical Asset Location is immutable. The edit Location control is now disabled.
- F4: an Asset UPDATE matching zero rows could return no PostgREST error and be interpreted as success. `updateAsset` now requires `.select('id').single()`, so zero-row scope mismatch or disappearance fails instead of allowing the modal/refresh lifecycle to imply a successful canonical change.
- F9 (shared with Space): inside a selected Location workspace, Asset creation still exposed other Locations. Creation is now constrained to the selected Location; organization-wide Asset creation still retains organization-wide Location choice.

Space reassignment within the same Asset Location remains supported; the options are filtered by the exact form Location ID. Old Space labels disappear after canonical refresh because display resolves from current provider `spaces` by ID.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST**, **VERIFIED BY DATABASE/INTEGRATION TEST**, **VERIFIED BY CODE INSPECTION**. Hosted live Asset UAT is **ENVIRONMENT-BLOCKED**.

## 6. People domain-presentation findings

Phase 3 did not alter Auth or staff provisioning architecture. People remain operational profiles loaded by canonical Person ID. People cards, assigned Location labels, Task assignees, Maintenance assignees and related operational references resolve by IDs, not by display name or email. Code search found no Person relationship join by name/email for the in-scope surfaces.

Similar-name People therefore remain distinguishable by ID; optional email/phone fields are mapped safely to empty presentation values where absent.

Confirmed defect F8: Location cards and Location Overview relied on `Location.managerIds`, while the Supabase Location mapper produced an empty array and canonical manager assignment actually comes from the People access projection (`location_manager` role plus Location membership assignment). Bootstrap now derives `managerIds` from exact Person/Location IDs. Regression coverage includes two People with the same display name and proves only the exact role/Location-assigned Person is selected.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST**, **VERIFIED BY CODE INSPECTION**. Hosted People rows exist, but the hosted project currently has no active `location_manager` membership, so live hosted manager presentation is **ENVIRONMENT-BLOCKED** rather than inferred.

## 7. Space relationship findings

Spaces resolve canonical Location by `space.locationId`; Booking, Asset, Maintenance and Task relations resolve exact Space IDs. The DB already prevents invalid cross-Location Asset/Space relationships and preserves canonical Space scope.

Confirmed defects:

- F5: Space edit advertised Location reassignment even though canonical Space Location cannot be reassigned. The edit Location control is now disabled.
- F9: Space creation from a selected Location workspace exposed other Locations. Creation is now constrained to the current workspace Location while the organization-wide Space surface retains organization-wide choice.

No Space-name-based joins were found; similar Space names cannot select a relationship without the canonical ID.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST**, **VERIFIED BY DATABASE/INTEGRATION TEST**, **VERIFIED BY CODE INSPECTION**. Hosted live Space UAT is **ENVIRONMENT-BLOCKED**.

## 8. Cross-domain relationship findings

Reviewed in-scope relationships and canonical keys:

- Asset ↔ Space: `assets.space_id`; exact ID lookup; DB rejects cross-Location references.
- Asset ↔ Maintenance: `maintenance_issues.asset_id`; exact ID lookup; trusted creation validates same Location.
- Person ↔ Task: `tasks.assigned_to_person_id`; exact Person ID lookup.
- Person ↔ Maintenance: `maintenance_issues.assigned_to_person_id` and reporter Person ID; exact Person ID relationships with existing historical/fallback semantics.
- Person ↔ Location manager: membership role plus membership Location assignment projected to exact Person IDs; F8 fixed.
- Inventory ↔ Location: `stock_locations.location_id`, `stock_movements.location_id`, settings `location_id`, balances through `stock_location_id`; trusted movement RPC verifies endpoints and references in the same Location.
- Space ↔ Location: `spaces.location_id`; exact ID.

Read-only hosted integrity checks returned zero mismatches for the checked Asset↔Space, Inventory↔Location/Organization, Task↔Person and Maintenance↔Asset/Space/Person relationships. Because core hosted Asset/Inventory/Space rows are empty, these zero mismatch results are integrity/schema evidence, not live domain UAT.

Evidence: **VERIFIED BY HOSTED DATA** for zero-mismatch/count queries, **VERIFIED BY DATABASE/INTEGRATION TEST** for enforced constraints, and **VERIFIED BY CODE INSPECTION** for frontend relationship resolution.

## 9. List/detail consistency

Phase 3 compared list/card, create/edit modal and related aggregate surfaces for Inventory, Asset, People and Space facts. Identity/status/Location/Space/Person relationships all derive from the same provider snapshot and exact IDs. No separate Asset, Person or Space detail store was found.

The fixes remove previously contradictory controls: immutable Asset/Space Location is no longer editable; selected-Location creation/settings cannot point at another Location; movement ledger timestamps and performer labels now agree with canonical Location/Person relationships.

No additional list/detail contradiction was reproduced after the fixes.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST** and **VERIFIED BY CODE INSPECTION**.

## 10. Mutation/refresh findings

The supported Phase 3 provider mutations continue to await canonical Supabase persistence and then call `refresh()`. Stock balance changes remain server-transactional. No optimistic Phase 3 value becomes canonical on mutation failure.

F4 was the material exception: PostgREST zero-row Asset update was not required to return a row, so a non-mutation could be treated as successful. Requiring one returned Asset ID closes that ambiguity. Existing mutation UI tests continue to keep forms open on rejected persistence operations.

Inventory movement transport-failure tests also continue to prove deadlock/serialization/disconnect outcomes are never invented as committed success.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST**, **VERIFIED BY DATABASE/INTEGRATION TEST**, **VERIFIED BY CODE INSPECTION**.

## 11. Location/account transition findings

Selected-Location projections were audited for Inventory, Assets, Spaces and People-related labels. F1, F2 and F9 were the confirmed Location-scope presentation defects and are fixed.

Account switch, authorization revocation, selected Location removal, stale response invalidation and failed-refresh stale-state behavior remain covered by the Phase 1 provider lifecycle tests. Phase 3 reused those established provider guarantees rather than reopening session architecture. Final CI confirms those tests still pass.

No cross-account/cross-Organization Phase 3 presentation was reproduced.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST**, **VERIFIED BY DATABASE/INTEGRATION TEST**, **VERIFIED BY CODE INSPECTION**.

## 12. Loading/error/empty-state findings

The Supabase bootstrap loads the domain snapshot with `Promise.all`; a domain query error rejects the bootstrap/refresh instead of substituting an empty array as canonical success. Provider lifecycle handling does not retain an old successful snapshot as current after a failed refresh or account/access scope transition.

Canonical zero stock remains a real `stock_balances`/absence-of-balance presentation state and is not used as an error sentinel. Missing optional Asset Space, Person optional fields and historical movement performer labels have explicit fallbacks; no unrelated record fallback was found.

No new loading/error/empty-state P0/P1 was reproduced in Phase 3.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST** via existing provider lifecycle and transport-failure regressions, plus **VERIFIED BY CODE INSPECTION**.

## 13. Hosted Supabase verification

Connected project: `nuqvsubteppsopuubgza` (`The 18th Place`). Read-only inspection verified:

- RLS for Assets, Spaces, Stock Locations, Stock Balances, Stock Movements and Location Inventory Settings follows Location access; Inventory Items use Organization membership; People are Organization-readable with privileged mutation boundaries.
- trusted `record_stock_movement` validates Location authorization, movement direction, source/destination Location, Inventory Item Organization, relationship references, adjustment roles, locks balances and writes movement/audit atomically.
- canonical scope reassignment protections remain in force for Asset/Space and related scoped rows.
- hosted relationship mismatch checks performed for the checked Phase 3 relationships returned zero mismatches.
- current hosted counts at closeout: Inventory Items 0, Stock Locations 0, Stock Balances 0, Stock Movements 0, Assets 0, Spaces 0, People 2, Locations 1.
- the hosted Location is active and uses timezone `Asia/Ho_Chi_Minh`.
- active hosted `location_manager` memberships: 0.

Therefore live hosted Inventory/Asset/Space workflows and live Location-manager presentation are **ENVIRONMENT-BLOCKED**. No fixture was invented, no authorization bypass was used, and repository test evidence is not presented as hosted UAT.

## 14. P0/P1/P2 findings table

| ID | Severity | Confirmed defect | Status |
| --- | --- | --- | --- |
| F1 | P1 | Selected-Location Inventory movement ledger showed organization-wide movement rows | Fixed + regression test |
| F2 | P1 | Selected-Location Inventory settings/new stock-location flow exposed other Locations | Fixed + regression test |
| F3 | P2 | Asset edit advertised canonical Location reassignment that the model forbids | Fixed + regression test |
| F4 | P1 | Zero-row Asset UPDATE could be interpreted as successful persistence | Fixed + regression test |
| F5 | P2 | Space edit advertised canonical Location reassignment that the model forbids | Fixed + regression test |
| F6 | P2 | Inventory movement performer displayed Person UUID instead of related Person name | Fixed + regression test |
| F7 | P1 | Inventory movement timestamp used browser timezone instead of movement Location timezone | Fixed + regression test |
| F8 | P1 | Location manager presentation always appeared empty because mapped `managerIds` was not hydrated from canonical access relationships | Fixed + regression test |
| F9 | P1 | Asset/Space creation inside a selected Location workspace could target another Location | Fixed + regression test |

Totals: **P0 = 0, P1 = 6, P2 = 3**. No confirmed P0/P1 remains unresolved.

## 15. Root cause of every confirmed defect

- F1: provider state was Organization-wide and `useApp` did not project stock movement rows for selected Location.
- F2: two Inventory UI surfaces iterated `locations` instead of the existing selected-Location projection.
- F3: Asset edit form exposed `locationId` even though DB canonical scope is immutable.
- F4: update code checked only `error`; PostgREST can return no error when an UPDATE affects zero rows unless the caller requires a returned row.
- F5: Space edit form exposed `locationId` despite the DB scope-reassignment guard.
- F6: stock movement reader did not join performer Person and mapper preferred `performed_by_person_id` as display text.
- F7: `Date.toLocaleString` implicitly used browser timezone rather than the record's Location timezone.
- F8: Supabase Location mapping initialized `managerIds` to `[]`; Location UI consumed that field even though manager assignment is represented by Person access role/location IDs.
- F9: Asset/Space lists were Location-scoped but create Location option lists remained Organization-wide.

## 16. Exact fixes made

- Added selected-Location stock movement projection in `useApp` without changing canonical provider data.
- Reused selected-Location options for Inventory thresholds and stock-location creation.
- Joined `stock_movements.performed_by_person_id` to `people` and mapped exact Person name with historical label/UUID fallback ordering.
- Formatted movement timestamps using the IANA timezone resolved from exact `movement.locationId`.
- Disabled Asset and Space Location selectors on edit.
- Required Asset UPDATE to return exactly one canonical row ID.
- Derived Location manager IDs from exact Person role + assigned Location IDs during bootstrap presentation hydration.
- Constrained Asset/Space create Location choices to the active Location when inside a Location workspace; organization-wide screens retain their existing multi-Location choice.

No migration, schema, RLS, grant, trusted RPC, Booking concurrency, Task/Maintenance lifecycle, Inventory transaction or staff-provisioning architecture change was made.

## 17. Regression coverage

New Phase 3 tests cover:

- Location A/B stock movement projection and preservation of Organization-wide canonical state;
- exact Person FK performer name and historical label fallback;
- zero-row Asset update failure contract;
- Location manager projection using exact role/Location IDs, including same-name People;
- immutable Asset Location edit control;
- immutable Space Location edit control;
- Asset/Space creation constrained to selected Location workspace;
- Inventory settings/new stock-location constrained to selected Location;
- Inventory movement time rendered in the movement Location IANA timezone.

Existing database/provider regressions also passed for RLS isolation, access revocation, failed-refresh stale-state clearing, Asset↔Space constraints, Inventory cross-Location endpoint rejection, transactional movement rollback, direct balance-write protection and staff-account boundaries.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST** and **VERIFIED BY DATABASE/INTEGRATION TEST**.

## 18. Remaining evidence gaps

- Hosted Inventory Items/Stock Locations/Balances/Movements = 0: live hosted Inventory UI/mutation UAT is **ENVIRONMENT-BLOCKED**.
- Hosted Assets = 0: live hosted Asset create/edit/reassignment presentation UAT is **ENVIRONMENT-BLOCKED**.
- Hosted Spaces = 0: live hosted Space create/edit relationship presentation UAT is **ENVIRONMENT-BLOCKED**.
- Hosted active `location_manager` memberships = 0: live hosted manager-label projection is **ENVIRONMENT-BLOCKED**.
- No unsafe disposable fixtures were created solely to manufacture evidence.
- Browser-level hosted UAT was not claimed; targeted component tests verify the presentation contracts in-repository.
- Organization-wide Inventory movement entry behavior was reviewed but no incorrect canonical result was reproduced; trusted RPC Location validation remains authoritative. No speculative feature or flow redesign was made.

## 19. Validation/CI evidence

Final implementation head `8a764c4f37b111743c659dfff1592dca51d1f2f8` passed CI **#149**, workflow run **34426952136**:

- Native PostgreSQL 17.10 integrity/concurrency: PASS, 27 migrations.
- Booking concurrency protection unchanged: loser SQLSTATE `23P01`, 1 Booking / 1 reservation / 2 generated Tasks.
- Inventory concurrency protection unchanged: one transaction committed, one loser SQLSTATE `40P01`; balances `105 + 94 = 199`; committed movements `2`; loser partial rows `0`; cleanup verified.
- Dependency install: PASS.
- TypeScript lint (`tsc --noEmit`): PASS.
- Bun: **178 pass / 0 fail**, 472 expectations across 19 files.
- Vitest: **19 files / 178 tests passed**.
- Dependency/security audit: **No vulnerabilities found**, 336 packages checked.
- Production build: PASS, Vite 6.4.3, 1,758 modules transformed.

Non-blocking warnings only: React test renderer deprecation, Vite future config/esbuild warnings, Actions Node 20 deprecation notices, and the existing >500 kB chunk warning.

CI #137 is explicitly intermediate evidence only; its new-test TypeScript mock typing failure was fixed and it is not used for closeout.

Completed-report content checkpoint `c7449aeabc9b083dc9d73a70049e32c7b0d40c32` records the reconciled 20-section report. The report-checkpoint commit that records that SHA is the final documentation/head candidate; Phase 3 is complete only if complete CI is green on that exact head. The authoritative final documentation/head SHA and exact final-head CI run are recorded in Draft PR #13 metadata because a Git commit cannot embed its own SHA in its own contents.

## 20. SHA checkpoints

- Starting main: `83291c7c6db50b6543cb65501fea6d00d1b54613`.
- Continuation audit checkpoint: `c603a8b3b747580a8877a70fa5206e8d5b69af6e`.
- Final implementation SHA: `8a764c4f37b111743c659dfff1592dca51d1f2f8`.
- Implementation validation: CI #149 / run `34426952136` — SUCCESS.
- Completed-report content checkpoint: `c7449aeabc9b083dc9d73a70049e32c7b0d40c32`.
- Exact final documentation/head SHA and exact final-head CI are authoritative in Draft PR #13 metadata after final CI; this avoids a false self-referential SHA claim inside the commit that defines that SHA.
