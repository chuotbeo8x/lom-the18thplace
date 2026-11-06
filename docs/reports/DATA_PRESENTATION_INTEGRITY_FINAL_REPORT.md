# LOM — Data Presentation Integrity Audit — Final Report

## 1. Executive result

**DATA PRESENTATION INTEGRITY AUDIT COMPLETE — PASS WITH FIXES**, subject only to the explicitly classified evidence gaps in Sections 22, 23 and 29.

Phase 6 final cross-domain acceptance found **P0 = 0 / P1 = 1 / P2 = 1**. Both newly reproduced defects are fixed and regression-covered. There are **no unresolved P0 or P1 findings** and no unresolved Phase 6 finding.

The accepted product truth remains:

`Supabase canonical data → Auth/RLS/trusted RPC/query → bootstrap/service → SupabaseAppProvider → authenticated user → Organization → authorized Location → exact domain relationships → derived presentation → trusted/direct canonical mutation → canonical refresh → Realtime invalidation → UI`

The final implementation checkpoint is `37981bd1b587527de35788d5e6a1cf05a726c4f8`; CI **#184** / workflow run `34444902453` succeeded on that exact implementation SHA. Production code was locked after that checkpoint. This report is committed separately as the documentation checkpoint.

## 2. Audit history — Phases 1–6

| Phase | Result at close | P0 | P1 | P2 | Principal guarantee closed |
| --- | --- | ---: | ---: | ---: | --- |
| 1 | PASS WITH FIXES | 0 | 0 | 1 | Auth/member/Person/Organization/Location scope, generation invalidation, revocation and no stale account fallback |
| 2 | PASS WITH FIXES | 0 | 6 | 2 | Booking/Task/Maintenance canonical presentation, Today/Calendar lifecycle and Location-local dates |
| 3 | PASS WITH FIXES | 0 | 6 | 3 | Inventory/Asset/Space Location integrity, exact Person relationships and movement timezone presentation |
| 4 | PASS WITH FIXES | 0 | 4 | 0 | Counts/aggregates, inactive Inventory exclusion, mixed-unit safety and operational-day/calendar boundaries |
| 5 | PASS WITH FIXES | 0 | 5 | 1 | Mutation acknowledgement/convergence, ambiguous failures, final-intent threshold writes and stale edit guards |
| 6 | PASS WITH FIXES | 0 | 1 | 1 | Final cross-domain acceptance; global Inventory movement Location resolution and live Calendar selected-record convergence |
| **Cumulative confirmed findings** | **all closed** | **0** | **22** | **8** | No unresolved P0/P1 at audit closure |

Phase 6 treated the five prior reports as evidence and did not repeat their complete audits. Closed findings were reopened only where current code supplied reproducible Phase 6 evidence.

## 3. Starting main SHA

Verified before any Phase 6 change:

`a9c3908f21037f3a37953bc77c7b962453a11d6e`

The branch was created directly from this exact commit.

## 4. Phase 6 branch

`codex/data-presentation-integrity-phase6-final`

Draft PR: **#16**, base `main`. No deploy and no merge were performed during Phase 6.

## 5. Final canonical presentation map

| Domain / presentation | Canonical source | Effective scope | Provider / service path | Main UI surfaces | Final evidence |
| --- | --- | --- | --- | --- | --- |
| Session/Auth | Supabase Auth session/user | authenticated user | Auth state → bootstrap generation | sign-in gate, authenticated shell | VERIFIED BY COMPONENT/UNIT TEST + CODE INSPECTION |
| Organization | `organizations` | exact active membership Organization | bootstrap query → provider | shell, organization-level views | VERIFIED BY DATABASE/INTEGRATION TEST + CODE INSPECTION |
| Membership | `organization_memberships` | exact `user_id`, active membership | bootstrap/revalidation | authorization gate, current user projection | VERIFIED BY DATABASE/INTEGRATION TEST + COMPONENT/UNIT TEST |
| Person identity | `people` linked by membership `person_id` | exact Organization Person | bootstrap mapping | account identity, People, actor/assignee labels | VERIFIED BY HOSTED DATA + DATABASE/INTEGRATION TEST |
| Roles / Location assignments | membership roles + `membership_locations` | membership + authorized Location IDs | bootstrap/revalidation → permission service | navigation/actions/Location scope | VERIFIED BY DATABASE/INTEGRATION TEST + COMPONENT/UNIT TEST |
| Locations | `locations` under RLS | Organization + authorized Location set | bootstrap → provider | Locations, selector, Location workspace | VERIFIED BY HOSTED DATA + COMPONENT/UNIT TEST |
| Spaces | `spaces` | exact `location_id` | bootstrap/provider; canonical writes | Spaces, Booking/Calendar/Maintenance relations, overview | VERIFIED BY DATABASE/INTEGRATION TEST + CODE INSPECTION |
| Bookings | canonical Booking/reservation rows and trusted lifecycle RPCs | Organization + exact Location/Space | bootstrap/provider → trusted Booking mutation path → refresh | Bookings, Today, Calendar, overview | VERIFIED BY DATABASE/INTEGRATION TEST + COMPONENT/UNIT TEST |
| Tasks | `tasks` + checklist rows; trusted lifecycle RPCs | Organization + exact Location and relationship IDs | bootstrap/provider → trusted Task mutation path → refresh | Tasks, Today, overview | VERIFIED BY DATABASE/INTEGRATION TEST + COMPONENT/UNIT TEST |
| Maintenance | maintenance issue rows + trusted lifecycle RPCs | Organization + exact Location/Space/Asset/Person | bootstrap/provider → trusted Maintenance path → refresh | Maintenance, Today, Calendar, overview | VERIFIED BY DATABASE/INTEGRATION TEST + COMPONENT/UNIT TEST |
| Assets | `assets` | exact Location; optional exact Space ID | bootstrap/provider; canonical CRUD | Assets, Maintenance relations | VERIFIED BY DATABASE/INTEGRATION TEST + COMPONENT/UNIT TEST |
| People / staff profile/access | `people`, membership, membership locations; trusted provisioning boundary | Organization; exact Person/member/access assignment | bootstrap/provider + staff-account server/trusted DB boundary | People, profile/access/provisioning | VERIFIED BY DATABASE/INTEGRATION TEST + COMPONENT/UNIT TEST |
| Inventory Categories | `inventory_categories` | Organization | bootstrap/provider CRUD | Inventory catalog/aggregates | VERIFIED BY DATABASE/INTEGRATION TEST + COMPONENT/UNIT TEST |
| Inventory Items | `inventory_items` | Organization; active operational projection where required | bootstrap/provider CRUD | Inventory item list, balances, warnings | VERIFIED BY DATABASE/INTEGRATION TEST + COMPONENT/UNIT TEST |
| Stock Locations | `stock_locations` | Organization + exact Location | bootstrap/provider CRUD | Inventory storage locations, movement form | VERIFIED BY DATABASE/INTEGRATION TEST + COMPONENT/UNIT TEST |
| Stock Balances | `stock_balances` maintained transactionally | exact Item + Stock Location + Location | bootstrap/provider; server-authoritative movement transaction | item quantities, Location totals/warnings | VERIFIED BY DATABASE/INTEGRATION TEST |
| Stock Movements | `stock_movements` created by trusted RPC | exact Item + Location + source/destination Stock Location + performer | `SupabaseInventoryService` → trusted RPC → canonical refresh | movement ledger, balance-dependent surfaces | VERIFIED BY DATABASE/INTEGRATION TEST + COMPONENT/UNIT TEST |
| Inventory thresholds | Location inventory settings + item defaults | exact Location + Item | provider CRUD → canonical refresh | low/out-of-stock warning state | VERIFIED BY COMPONENT/UNIT TEST + DATABASE/INTEGRATION TEST |
| Today | derived only from canonical Booking/Task/Maintenance rows | selected Location or each record's canonical Location/timezone in Organization view | provider arrays → operational presentation helpers | Today | VERIFIED BY COMPONENT/UNIT TEST |
| Calendar | derived Booking/Maintenance projection | selected Location; exact Space/date relations | provider arrays → operational presentation helpers | Calendar matrix + Booking detail | VERIFIED BY COMPONENT/UNIT TEST |
| Location overview/dashboard | derived canonical rows | exact selected Location | provider arrays filtered by canonical `locationId` | Location Overview | VERIFIED BY COMPONENT/UNIT TEST + CODE INSPECTION |
| Counts/badges/warnings | derived canonical operational sets | same scope as parent surface | view/helper derivation; no second canonical store | Today, overview, Inventory, lists | VERIFIED BY COMPONENT/UNIT TEST |
| Activity | `activity_logs` auxiliary history | Organization / optional Location | provider/bootstrap; auxiliary writes never redefine canonical mutation outcome | Activity surfaces | VERIFIED BY COMPONENT/UNIT TEST + CODE INSPECTION |

No display-name inference is used where canonical relationship IDs exist. Realtime remains a refresh/invalidation trigger and not an alternate canonical datastore.

## 6. Cross-domain acceptance matrix

| Journey | Cross-surface acceptance result | Evidence classification |
| --- | --- | --- |
| Booking create/lifecycle → Space → Calendar/Today/overview → refresh | Accepted. Trusted lifecycle, overlap rules, half-open Calendar dates, Today arrival/departure and dependent refresh remain consistent. | VERIFIED BY DATABASE/INTEGRATION TEST + COMPONENT/UNIT TEST |
| Task create/completion → Person/Space → Today/counts → refresh | Accepted. Task atomicity, generated linkage, checklist/terminal guards and Today filtering remain consistent. | VERIFIED BY DATABASE/INTEGRATION TEST + COMPONENT/UNIT TEST |
| Maintenance create/lifecycle → Asset/Space/Person → Today/Calendar/overview | Accepted. Critical maintenance effects, exact relationships, resolved/closed exclusion and reported-date Calendar boundary remain consistent. | VERIFIED BY DATABASE/INTEGRATION TEST + COMPONENT/UNIT TEST |
| Stock Movement → movement ledger → transactional balance → Item/Stock Location → warning/aggregate | **Accepted after Phase 6 P1 fix.** Movement Location now derives from the selected canonical RLS-visible endpoint before the trusted RPC; server transaction remains authoritative. | VERIFIED BY DATABASE/INTEGRATION TEST + COMPONENT/UNIT TEST |
| Person/profile/access → membership/location-role projection → People/authorization → refresh/session | Accepted. Exact Person/member identity, role/location assignment, revocation and provider remount/revalidation remain intact. | VERIFIED BY HOSTED DATA + DATABASE/INTEGRATION TEST + COMPONENT/UNIT TEST |
| Realtime Booking update while Calendar detail is open | **Accepted after Phase 6 P2 fix.** Selected detail resolves the current provider Booking by ID and disappears if the canonical row becomes unavailable. | VERIFIED BY COMPONENT/UNIT TEST |

Hosted end-to-end operational journeys could not be executed because the hosted project currently has no Booking/Task/Maintenance/Asset/Inventory operational rows; this is recorded as an evidence gap rather than manufactured into a pass.

## 7. Phase 1 regression reconciliation

Preserved and green:

- Auth user maps to the exact active membership and that membership maps to the exact Person.
- Organization scope remains membership-derived.
- restricted staff require explicit authorized Locations; owner/admin retain Organization-level access.
- account changes clear the prior Organization snapshot before loading the next account.
- membership and final Location-access revocation clear inaccessible data and selected Location state.
- generation invalidation discards out-of-order/old-account refresh results.
- there is no unauthorized first-Location fallback for restricted users.
- query failure does not retain a previously successful snapshot as legitimate data.

Evidence: **VERIFIED BY DATABASE/INTEGRATION TEST**, **VERIFIED BY COMPONENT/UNIT TEST**, plus current hosted membership/Person relationship checks.

## 8. Phase 2 regression reconciliation

Booking, Task, Maintenance, Today and Calendar regression suites remain green. Accepted invariants include Booking lifecycle/date projection, Location-local operational day, half-open Calendar intervals, same-day turnover, Task due/overdue filtering, canonical checklist ordering and resolved/closed Maintenance exclusion.

Evidence: **VERIFIED BY DATABASE/INTEGRATION TEST + COMPONENT/UNIT TEST**.

## 9. Phase 3 regression reconciliation

Preserved:

- Inventory movement ledger Location projection;
- Location-scoped Inventory settings and stock-location creation;
- Asset/Space Location integrity;
- exact Person relationship resolution for movement performer/manager presentation;
- movement timestamps formatted in the canonical Location timezone;
- list/detail relationship integrity and canonical ID use.

Phase 6 P1 did not weaken these guarantees; it removed an Organization-wide UI fallback that could disagree with the selected canonical Stock Location.

Evidence: **VERIFIED BY DATABASE/INTEGRATION TEST + COMPONENT/UNIT TEST**.

## 10. Phase 4 regression reconciliation

Preserved:

- inactive Inventory catalog rows stay out of active operational aggregates where required;
- quantities of incompatible units are not collapsed into a fake total;
- Location-local operational day drives Calendar/Today logic;
- Maintenance Calendar projection does not begin before the Location-local reported day;
- overview/count/warning derivations continue to use the same canonical provider snapshot as their parent views.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST** with supporting database constraints for canonical inventory state.

## 11. Phase 5 regression reconciliation

All Phase 5 guarantees remain green on the Phase 6 implementation head:

- committed Booking create is not converted into false failure by immediate enrichment/reload failure;
- auxiliary Activity failure does not mask canonical mutation success;
- stale Space status target rejects;
- ambiguous Inventory movement still triggers canonical reread without invented success;
- Inventory threshold commits final intent and rejects stale base overwrite;
- Location, Space full/status, Asset and Person profile/access multi-field edits retain `id + updatedAt` stale-edit protection.

The existing Inventory transport-failure tests continue to assert `40P01`, `40001` and disconnect as failure. Their test fixture was updated only to model the newly required canonical Stock Location read; assertions were not weakened.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST**.

## 12. Account-transition results

Accepted behaviors:

- sign-in/session bootstrap is membership-derived rather than browser-state-derived;
- sign-out/account switch invalidates prior generation and clears old Organization data immediately;
- old async results cannot publish after user generation changes;
- revoked membership removes operational subscription/state;
- revoked final Location assignment clears selected Location and produces the explicit no-Location-access state;
- Person/access changes participate in provider refresh; the provider identity key includes user, membership, roles and assigned Location IDs so access changes remount descendant local state.

No evidence of user A data persisting into user B presentation was found. The account-switch and revocation guarantees are regression-test-backed.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST + DATABASE/INTEGRATION TEST**. Live hosted multi-account browser acceptance is **ENVIRONMENT-BLOCKED**.

## 13. Location-transition results

The supported UI transition A → B → A is accepted by code/test evidence:

- representative domain lists filter by canonical `locationId`;
- permissions use exact Location assignment IDs;
- `App.tsx` keys the Location workspace subtree by `currentLocationId`, remounting view-local selected records/modals on Location change;
- Calendar/Today/overview/Inventory/Assets/Spaces/Bookings/Tasks/Maintenance use the new selected Location scope after remount;
- a revoked/no-longer-authorized Location is not retained as fallback state.

No stale Location A selected entity can remain mounted as a B entity through the supported Location workspace transition.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST + CODE INSPECTION**. A live hosted A/B transition is **ENVIRONMENT-BLOCKED** because the hosted project has only one Location.

## 14. Navigation/deep-link/refresh results

The application supports authenticated shell load and browser refresh/session restoration through Supabase Auth bootstrap; those paths preserve the same canonical scope rules. Navigation away/back inside the application re-renders from provider canonical arrays rather than a separate persisted domain cache.

Domain tabs are currently in-memory application navigation, not URL-addressable routes. Therefore arbitrary direct domain deep links and browser Back/Forward history between domain tabs are **not supported product workflows** and were not invented as Phase 6 acceptance scenarios.

Stale selected-record handling is accepted for Location/account transitions through keyed remounting and, after P2, for the Calendar Booking detail during same-Location provider refresh.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST + CODE INSPECTION**. Live browser refresh/history UAT is **ENVIRONMENT-BLOCKED**.

## 15. Mutation convergence results

The provider continues to canonical-refresh after supported mutations. Representative convergence guarantees are accepted:

- trusted Booking lifecycle mutations feed provider refresh and therefore Bookings/Today/Calendar/overview from the same canonical result;
- Task/Maintenance mutations refresh their dependent provider collections and derived operational surfaces;
- direct canonical CRUD is not redefined by auxiliary Activity success/failure;
- Inventory movement always rereads canonical state, including ambiguous transport failure;
- Phase 6 P1 ensures the movement RPC receives the selected Stock Location's canonical Location rather than an unrelated UI fallback;
- Phase 6 P2 ensures a Calendar detail already open converges with the refreshed Booking row instead of remaining a stale snapshot.

One canonical mutation therefore converges toward one provider-backed product truth; optimistic/local component state is not accepted as canonical evidence.

Evidence: **VERIFIED BY DATABASE/INTEGRATION TEST + COMPONENT/UNIT TEST + CODE INSPECTION**.

## 16. Realtime results

Final Realtime lifecycle is accepted:

- one Organization-scoped operational channel covers the canonical domain tables;
- ordinary refreshes retain the channel and Realtime bursts are debounced;
- account/membership transitions remove old subscription state;
- Location authorization revalidation clears inaccessible state rather than allowing refresh to resurrect it;
- bootstrap generation invalidation blocks older async results from overwriting newer scope;
- mutation + Realtime converge by canonical refresh and do not create a browser-authoritative duplicate store;
- Calendar selected Booking detail now resolves from the latest scoped provider snapshot.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST + CODE INSPECTION**. Live two-browser hosted Realtime UAT is **ENVIRONMENT-BLOCKED**.

## 17. Derived-state reconciliation

Accepted derived relationships:

- Booking status/date → Today arrivals/departures and Calendar occupancy;
- Task status/due date → Today and operational counts;
- Maintenance lifecycle/reported date → Today/open issue counts and Calendar blocking projection;
- Stock balances/settings/active catalog rows → Inventory warnings and summaries;
- inactive Inventory rows are excluded where the operational aggregate requires active rows;
- Location timezone controls operational date grouping and movement display.

No surviving contradiction such as list/badge mismatch, completed-vs-open duplicate truth, stale Inventory warning truth, or pre-reported Maintenance Calendar occurrence was reproduced after the Phase 6 fixes.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST + DATABASE/INTEGRATION TEST**.

## 18. Empty/loading/error/no-access results

The provider distinguishes bootstrap/loading from ready data and explicit error/no-access states. A failed bootstrap query does not preserve the prior successful snapshot and is rendered as a data-load error rather than legitimate empty data. Restricted active membership with zero authorized Locations is represented as no Location access, not as ordinary empty operational data.

Mutation failures stay failures; stale-edit conflicts reject rather than silently overwriting. After Phase 6 P2, a Calendar selected Booking removed from the current authorized snapshot is no longer presented as if still accessible.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST + CODE INSPECTION**.

## 19. Timezone/date results

Cross-domain operational date consistency remains accepted. Location IANA timezone drives operational day/date interpretation for Today and Calendar, Booking start/end display/projection, Maintenance reported-date projection and Inventory movement display. Existing UTC-boundary and datetime-local round-trip tests remain green.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST**.

## 20. Relationship reconciliation

Representative exact-ID relationships remain accepted:

- Booking → Space;
- Task → Person/Space where supported;
- Maintenance → Asset/Space/Person;
- Asset → Space/Location;
- Space → Location;
- Inventory Item/Stock Location/Balance → Organization/Location;
- Stock Movement → Item/Location/source-or-destination Stock Location/performer;
- Person → membership/access assignments.

Hosted relationship checks found `0` membership→Person mismatch, `0` membership→Location Organization mismatch, `0` Asset→Space Location mismatch, `0` Stock Location→Space Location mismatch and `0` movement-endpoint→Location mismatch. Operational-table zero counts limit how much of this is non-vacuous hosted evidence, so database/integration tests remain the primary evidence for those operational relationships.

Evidence: **VERIFIED BY HOSTED DATA + DATABASE/INTEGRATION TEST + CODE INSPECTION**.

## 21. Concurrency/integrity results

Native PostgreSQL 17.10 verification on implementation CI #184 applied all **27 migrations** and preserved both established concurrency boundaries.

### Booking

Concurrent conflicting Booking behavior remained canonical-database authoritative. One actor committed; the conflicting loser was rejected with SQLSTATE **`23P01`**. Final native evidence reported one Booking, one reservation and the expected generated tasks, with the loser uncommitted.

### Inventory

Concurrent movement evidence preserved transactional balances and loser rollback. One actor committed and the other lost with retryable SQLSTATE **`40P01`**; resulting balances were `[105, 94]`, total quantity `199`, committed movement count `2`, and `loserPartialRows = 0`.

The browser/service never becomes authoritative for balances.

Evidence: **VERIFIED BY DATABASE/INTEGRATION TEST**.

## 22. Hosted Supabase evidence

Project `nuqvsubteppsopuubgza` was `ACTIVE_HEALTHY` during Phase 6 read-only verification. Hosted migration history contained **27 migrations**, from `20260907075012` through `20260909144313`.

Current hosted canonical row counts were:

| Domain | Count |
| --- | ---: |
| Organizations | 1 |
| Active memberships | 2 |
| People | 2 |
| Locations | 1 |
| Spaces | 0 |
| Bookings | 0 |
| Tasks | 0 |
| Maintenance issues | 0 |
| Assets | 0 |
| Inventory Categories | 0 |
| Inventory Items | 0 |
| Stock Locations | 0 |
| Stock Balances | 0 |
| Stock Movements | 0 |
| Location Inventory Settings | 0 |

The current membership/Person and membership/Location consistency checks returned zero mismatches. The operational tables do not contain enough hosted data to prove end-to-end Booking/Task/Maintenance/Inventory UI journeys without manufacturing fixtures, which the audit explicitly avoids.

Classification: membership/schema/migration facts are **VERIFIED BY HOSTED DATA**; operational hosted acceptance is **ENVIRONMENT-BLOCKED**.

## 23. Browser/product UAT evidence

A current LOM browser deployment was not available through the connected hosting environment. The connected Vercel account exposed the FundHub project but no LOM deployment. Deploying LOM solely for this audit was prohibited by scope.

Therefore final live browser/product UAT is **ENVIRONMENT-BLOCKED**. No simulated browser evidence is substituted for a hosted PASS. Data correctness acceptance instead relies on current database/integration tests, component/unit tests and direct code-path inspection, each labeled separately in this report.

## 24. Phase 6 findings table

| ID | Severity | Reproduced defect | Product impact | Fix | Regression evidence | Status |
| --- | --- | --- | --- | --- | --- | --- |
| F6-1 | P1 | Organization-wide Inventory movement form could supply `locations[0]` as movement Location while the selected source/destination Stock Location belonged to another Location. | A legitimate movement for Location B could be rejected by the trusted RPC because the UI/service sent Location A; canonical DB remained safe but the supported workflow produced a material false failure. | `SupabaseInventoryService` now derives `p_location_id` from the selected RLS-visible canonical Stock Location endpoint before calling the trusted RPC. Missing/inaccessible endpoint fails closed. | `dataPresentationPhase6.test.ts` plus existing DB cross-Location/transaction tests | FIXED |
| F6-2 | P2 | Calendar Booking detail stored the entire Booking object at click time. Same-Location canonical refresh/Realtime could update/remove the Booking while the open modal kept the stale snapshot. | Read-only secondary detail could temporarily disagree with the Calendar/provider until close/reopen; no canonical mutation corruption. | Calendar stores selected Booking ID and resolves it from the current scoped provider snapshot every render; removed/inaccessible record is no longer displayed. | `dataPresentationPhase6Ui.test.tsx` | FIXED |

No Phase 6 P0 was reproduced.

## 25. P0/P1/P2 totals

Phase 6 confirmed totals: **P0 = 0 / P1 = 1 / P2 = 1**.

Phase 6 unresolved totals at closeout: **P0 = 0 / P1 = 0 / P2 = 0**.

Cumulative confirmed findings across Phases 1–6: **P0 = 0 / P1 = 22 / P2 = 8**; all are closed in the accepted audit state.

## 26. Root causes

### F6-1

The global Inventory movement UI had no independent canonical Location field but still supplied an arbitrary first Location fallback. That fallback was disconnected from the user's selected canonical Stock Location endpoint. The database correctly rejected the mismatch, exposing the UI/service scoping contradiction as a false failure rather than corruption.

### F6-2

Calendar treated a clicked read-only Booking object as durable component state. Provider arrays were canonical-refreshable, but the selected object itself was not re-resolved after a same-scope update. Location/account remount guards already handled scope transitions; the remaining stale path was same-Location refresh.

## 27. Exact fixes

### F6-1

`src/services/supabaseInventoryService.ts` now:

1. selects the canonical endpoint (`fromStockLocationId` or `toStockLocationId`);
2. reads that Stock Location's `location_id` through the caller's existing Supabase/RLS session;
3. fails closed if the endpoint is missing/inaccessible;
4. supplies that canonical Location to `record_stock_movement`;
5. leaves the trusted RPC, RLS, database constraints, row locking and transactional balance authority unchanged.

### F6-2

`src/components/views/CalendarView.tsx` now stores `selectedBookingId` and derives `selectedBooking` from the current Location-scoped provider `bookings` collection. Canonical replacement updates the modal immediately on render; canonical removal/access loss removes the detail rather than preserving stale data.

No schema, migration, RLS, grant, provider architecture, Booking concurrency, Inventory transaction design, responsive behavior or feature scope was changed.

## 28. Regression coverage

New Phase 6 regression coverage:

- `src/__tests__/dataPresentationPhase6.test.ts`
  - proves a global UI fallback Location cannot override the selected canonical Stock Location's Location;
  - proves missing/inaccessible endpoint fails before the trusted movement RPC.
- `src/__tests__/dataPresentationPhase6Ui.test.tsx`
  - proves an open Calendar Booking detail follows a newer canonical provider version with the same ID;
  - proves removal/inaccessibility drops the modal.
- `src/__tests__/inventoryTransportFailures.test.ts`
  - existing `40P01`, `40001` and transport-disconnect failure guarantees remain unchanged; the fixture now supplies the canonical Stock Location read introduced by F6-1.

On final implementation CI, Bun and Vitest each reported **201/201 tests passing across 28 files**. Existing Phase 1–5 tests remained intact.

## 29. Remaining evidence gaps

The following are evidence gaps, not unresolved correctness findings:

- **ENVIRONMENT-BLOCKED:** live browser/product UAT because no accessible current LOM deployment exists and deploying is explicitly prohibited;
- **ENVIRONMENT-BLOCKED:** hosted multi-Location A→B→A UAT because current hosted data has one Location;
- **ENVIRONMENT-BLOCKED:** hosted operational Booking/Task/Maintenance/Asset/Inventory cross-surface journeys because those hosted tables currently contain no operational rows;
- **ENVIRONMENT-BLOCKED:** live two-client Realtime race/visibility demonstration for the same reason.

These gaps are not replaced with artificial operational fixtures. The corresponding product invariants are covered by database/integration tests, component/unit tests and code inspection as identified elsewhere.

## 30. Full validation results

Final implementation validation on CI **#184**, workflow run `34444902453`, exact implementation SHA `37981bd1b587527de35788d5e6a1cf05a726c4f8`:

| Validation | Exact result |
| --- | --- |
| Native PostgreSQL | PASS — PostgreSQL 17.10 |
| Migrations | PASS — 27 applied |
| Booking concurrency | PASS — conflicting loser `23P01`, uncommitted |
| Inventory concurrency | PASS — one retryable loser `40P01`, balances `[105,94]`, total `199`, `loserPartialRows=0` |
| Native audit cleanup | PASS — audit stopped and cleanup verified |
| Dependency install | PASS — 257 packages installed |
| TypeScript lint | PASS — `tsc --noEmit` |
| Bun tests | PASS — 201 pass, 0 fail, 542 assertions/expect calls, 28 files |
| Vitest | PASS — 28 files, 201 tests |
| Dependency/security audit | PASS — no vulnerabilities found across 336 packages |
| Production build | PASS — 1,760 modules transformed |

The build emitted a non-blocking pre-existing large-chunk performance warning; it is not a data-presentation integrity failure and no broad performance refactor was introduced.

An earlier intermediate CI #181 failed three existing Inventory transport tests because their mocked Supabase client did not yet model the new canonical Stock Location read. The tests' original failure assertions were preserved, the mock was corrected, and exact implementation CI #184 passed the full suite. This was test-fixture adaptation, not a weakened invariant or unresolved product defect.

## 31. Final implementation SHA

`37981bd1b587527de35788d5e6a1cf05a726c4f8`

Implementation CI: **#184**, workflow run `34444902453` — **SUCCESS** on the exact implementation SHA.

No production-code commit was made after this checkpoint.

## 32. Final documentation/head SHA

This report commit is the final documentation/head checkpoint. Its Git SHA necessarily becomes known only after this file is committed, so it is recorded in Draft PR #16 and the final completion handoff rather than creating a self-referential follow-up documentation commit.

This convention intentionally preserves the requested separate documentation checkpoint without entering a documentation → CI → documentation loop.

## 33. Final exact-head CI

The exact final-head CI run is recorded in Draft PR #16 and the final completion handoff after the report commit's CI completes. No subsequent commit is created solely to inject that run number into this report.

Acceptance requires that run to be **SUCCESS** before the audit is declared complete.

## 34. Scope-hygiene diff

Implementation diff against starting main `a9c3908f21037f3a37953bc77c7b962453a11d6e` contains only:

- production: `src/services/supabaseInventoryService.ts` — maps only to F6-1;
- production: `src/components/views/CalendarView.tsx` — maps only to F6-2;
- tests: `src/__tests__/dataPresentationPhase6.test.ts` — F6-1 regression coverage;
- tests: `src/__tests__/dataPresentationPhase6Ui.test.tsx` — F6-2 regression coverage;
- tests: `src/__tests__/inventoryTransportFailures.test.ts` — adapts existing transport-failure fixture to the F6-1 canonical read while retaining prior assertions.

The documentation checkpoint adds only `DATA_PRESENTATION_INTEGRITY_FINAL_REPORT.md`.

No responsive work, feature development, schema cleanup, provider replacement, cache layer, second canonical store, RLS weakening, authorization weakening, Booking concurrency weakening or Inventory transaction weakening was introduced.

## 35. Final product acceptance conclusion

**PASS WITH FIXES.** Across the complete supported application, the final test-backed/code-backed state consistently presents canonical Supabase data for the current authenticated user, Organization and authorized Location across initial bootstrap, provider refresh, supported navigation, mutations, derived operational surfaces, Realtime invalidation and account/Location scope transitions.

Phase 6 reproduced two presentation-integrity defects: one material Organization-wide Inventory Location mismatch (P1) and one lower-impact same-Location Calendar selected-detail stale snapshot (P2). Both are fixed narrowly, regression-covered and green under full implementation CI. No canonical data corruption, cross-user/cross-Organization leak, unauthorized mutation/presentation or concurrency regression was reproduced.

The remaining live hosted/browser gaps are explicitly **ENVIRONMENT-BLOCKED** rather than represented as successful evidence. Provided the documentation/head CI succeeds unchanged and Draft PR #16 remains open, draft, unmerged, on the correct base/head, the Data Presentation Integrity Audit is closed. No Phase 7 is required or started.
