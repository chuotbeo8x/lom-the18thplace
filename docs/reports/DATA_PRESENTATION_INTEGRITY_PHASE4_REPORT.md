# LOM — Data Presentation Integrity Audit — Phase 4

Phase 4 audits existing aggregate, summary, count, badge and derived operational presentation against the canonical Supabase-backed application state. It does not add reports, analytics, dashboard features, schema changes or new canonical business rules.

Final Phase 4 result: **PASS WITH FIXES**.

Final severity totals: **P0 = 0 / P1 = 4 / P2 = 0**.

## 1. Starting SHA

- Repository: `chuotbeo8x/lom-the18thplace`
- Exact starting `main`: `bb465637c6baecb629975f8ad9169b56e4341737`
- Phase 1, Phase 2 and Phase 3 were already complete and merged at the starting point.
- Previous-phase work was not reopened unless a Phase 4 aggregate/derived surface itself demonstrated a concrete inconsistency.

Evidence: **VERIFIED BY CODE INSPECTION**.

## 2. Branch

- Branch: `codex/data-presentation-integrity-phase4`
- Draft PR: `#14`
- Final implementation SHA: `8eae1ab1311a1cf181a5d0f0fca611d35b70c655`
- No deploy was performed.
- No merge was performed.
- Phase 5 was not started.

The report closeout is documentation-only. The exact documentation/head SHA is established by the commit containing this final report and is recorded in Draft PR #14 and the final handoff after that commit exists. A Git commit cannot truthfully embed its own final SHA without creating a different commit, so this report does not use a recursive/self-referential placeholder as canonical evidence.

Evidence: **VERIFIED BY CODE INSPECTION**.

## 3. Aggregate/data paths traced

The Phase 4 audit traced actual application paths of the form:

`Supabase canonical rows → RLS / trusted RPC / repository query → mapper/service → SupabaseAppProvider shared state → authenticated Organization/authorized Location scope → aggregate/derived projection → UI`

Existing aggregate/derived surfaces reviewed included:

- `TodayView`: overdue Task attention, critical/open Maintenance attention, dirty Space attention, arrivals/departures and other daily operational projections;
- `LocationOverview`: Location-scoped Space, Booking, Task and Maintenance summary cards/lists;
- `CalendarView`: Location/Space/date projection of Booking occupancy plus Maintenance blocking indication;
- `InventoryView`: active operational catalog totals, low/out-of-stock metrics, stock-location summaries and movement/settings projections;
- list/header counts in Bookings, Tasks, Maintenance, People, Spaces, Assets and Locations;
- Location chooser counts/labels in the application shell where present.

The shared provider remains the source of presented canonical collections. Phase 4 did not introduce a second aggregate store, materialized frontend truth, parallel cache or report database.

Evidence: **VERIFIED BY CODE INSPECTION** and, for covered paths, **VERIFIED BY COMPONENT/UNIT TEST**.

## 4. Dashboard/home findings

The product's primary dashboard/home-style derived surfaces are Today and Location Overview.

Today consumes the current provider snapshot and applies the previously established operational projection helpers for date/lifecycle semantics. Location Overview derives its cards and lists from the same canonical provider collections narrowed to the active Location. Existing Phase 2 rules for Booking arrivals/departures, Task due/overdue projection and open Maintenance lifecycle remain intact.

No new Today or Location Overview aggregate defect was confirmed in Phase 4. Their important counts were reconciled against the actual filtered arrays rendered by those surfaces. The audit did not find a separate stale dashboard cache or a second source of truth.

The only newly confirmed date-derived defect affecting overview-style navigation was in Calendar rather than Today/Location Overview: Calendar initialized and reset its visible day using browser-local date semantics instead of the selected Location's canonical operational day. That is recorded as F3.

Evidence: **VERIFIED BY CODE INSPECTION**, **VERIFIED BY COMPONENT/UNIT TEST**, and existing provider lifecycle coverage **VERIFIED BY COMPONENT/UNIT TEST**.

## 5. Badge/count findings

Existing count-bearing surfaces were reviewed for source set, scope and reconciliation with their destination/list content.

- Bookings header count is the length of the Booking set after the view's current Location/search/status filters.
- Tasks header count is the length of the Task set after its current Location/search/status filters.
- Maintenance header count is the length of the Maintenance set after its current Location/filter rules.
- People header count is derived from the filtered People set rendered by PeopleView.
- Spaces header count is derived from the filtered Space set rendered by SpacesView.
- Assets header count is derived from the filtered Asset set rendered by AssetsView.
- Location/app-shell counts use the provider-visible Location set rather than an independent cached total.

No mismatch was confirmed between these displayed counts and their corresponding rendered filtered sets.

Inventory contained one material count defect: inactive Inventory Items/Categories were still allowed into operational catalog metrics and warning counts even though `active` is canonical lifecycle state and inactive Stock Locations were already excluded from operational stock aggregation. This is F1.

No notification/unread aggregate requiring a separate Phase 4 fix was found in the current product surface set.

Evidence: **VERIFIED BY CODE INSPECTION** and F1 **VERIFIED BY COMPONENT/UNIT TEST**.

## 6. Reports/summary findings

There is currently **no dedicated Reports or Analytics screen** in the product at this revision. Phase 4 therefore did not invent a reporting feature, report schema, new analytics query or synthetic test target.

Existing summary/overview presentations were audited where they already exist: Today, Location Overview, Calendar-derived occupancy/maintenance presentation, Inventory metric cards/stock-location cards, and list/header totals.

One summary-specific defect was confirmed in Inventory stock-location cards: quantities using different canonical units were summed into one scalar “total units” number. This is F2.

Evidence: **VERIFIED BY CODE INSPECTION** and F2 **VERIFIED BY COMPONENT/UNIT TEST**.

## 7. Date/timezone findings

Location-local operational time remains the required interpretation for Location-sensitive daily presentation. Phase 2 already established shared helpers for canonical operational date keys and Booking/Task datetime presentation.

Phase 4 confirmed F3 in Calendar:

- Calendar's initial visible day and “Hôm nay” reset used `new Date()` plus browser-local `setHours(0,0,0,0)` semantics;
- its “today” highlight compared browser-local date parts;
- therefore a user operating from a browser timezone different from the selected Location could see the wrong operational day/date window around UTC/local midnight boundaries.

The fix materializes the selected Location's local civil Y/M/D through the existing operational timezone machinery, uses that date for Calendar initialization/reset, and compares the Calendar date key against the selected Location's current operational date key.

Regression coverage explicitly validates `2026-09-09T18:30:00Z` as `2026-09-10` in `Asia/Ho_Chi_Minh`, proving the previous/next-UTC-day boundary case.

Phase 4 also confirmed F4: an open Maintenance issue associated with a Space could previously appear as a Calendar maintenance block on any displayed date because the Calendar checked only Space identity plus open/terminal status. The corrected projection additionally requires the displayed calendar date to be on or after the issue's canonical `reportedAt` day interpreted in the issue Location timezone.

No new month-boundary or DST-specific product defect was confirmed. The current hosted Location uses `Asia/Ho_Chi_Minh`, which has no daylight-saving transition in the tested operating model; generic IANA-timezone helpers remain in use rather than hard-coding a UTC offset.

Evidence: F3 and F4 **VERIFIED BY COMPONENT/UNIT TEST**; timezone field/model usage **VERIFIED BY CODE INSPECTION**; live hosted Calendar aggregate UAT is **ENVIRONMENT-BLOCKED**.

## 8. Lifecycle/status-derived findings

Canonical lifecycle/status rules inspected included:

- Inventory Item `active`;
- Inventory Category `active`;
- Stock Location `active`;
- Booking lifecycle/status-derived Calendar/Today projection;
- Task terminal/completion and due/overdue presentation;
- Maintenance open versus `resolved`/`closed` terminal presentation;
- Space operational/occupancy/housekeeping status presentation.

F1 was the only newly confirmed lifecycle-derived aggregate defect. Inventory operational metrics used all `inventoryItems` and all categories even though inactive catalog rows are no longer current operational catalog entries.

The fix filters active Inventory Items/Categories only for operational catalog metrics, active item controls and current operational lists. The full provider catalog remains available for historical relationship resolution such as existing movement history; no canonical rows are deleted or hidden from the underlying state architecture.

Existing Phase 2 open Maintenance semantics remain unchanged: `resolved` and `closed` are terminal for open operational projection.

Evidence: F1 **VERIFIED BY COMPONENT/UNIT TEST**; remaining lifecycle consistency **VERIFIED BY CODE INSPECTION** and existing regression coverage **VERIFIED BY COMPONENT/UNIT TEST**.

## 9. Cross-module aggregate findings

Cross-module projections reviewed include:

- Today: Tasks + Maintenance + Spaces + Bookings;
- Location Overview: Spaces + Bookings + Tasks + Maintenance scoped to one Location;
- Calendar: Spaces + Bookings + Maintenance + Location timezone;
- Inventory: Items + Categories + Stock Locations + Stock Balances + Location settings/movements.

Relationship matching continues to use canonical IDs (`locationId`, `spaceId`, item/category IDs, stock-location IDs) rather than display labels, names or email.

No duplicate-join multiplication was confirmed in Today or Location Overview because these surfaces derive counts from normalized provider arrays rather than aggregating SQL join rows in the UI.

F2 exposed a different cross-record aggregation error: Stock Balances for different Inventory Items were numerically additive even when their related `InventoryItem.baseUnit` values differed. The fix resolves each balance through canonical item ID, groups quantities by `baseUnit`, and presents separate per-unit totals.

F4 involved the Calendar cross-module Maintenance→Space relationship: the relationship itself was correct, but the date inclusion predicate was incomplete. The fix keeps canonical Space ID matching and adds the reported-day condition.

Evidence: **VERIFIED BY CODE INSPECTION** and F2/F4 **VERIFIED BY COMPONENT/UNIT TEST**.

## 10. List ↔ aggregate reconciliation

Important Phase 4 reconciliations were performed as:

`aggregate/card/count → exact filtered/rendered list set → provider canonical rows visible under the same scope`

Results:

- Booking header total reconciles with `filteredBookings`.
- Task header total reconciles with `filteredTasks`.
- Maintenance header total reconciles with its scoped/filtered Maintenance list.
- People count reconciles with `filteredPeople`.
- Space count reconciles with `filteredSpaces`.
- Asset count reconciles with the scoped/filtered Asset set.
- Today attention counts are the lengths of the same derived arrays used for the underlying attention presentation.
- Location Overview counts are computed from the same Location-scoped arrays used by its detail/list presentation.
- Inventory metrics now reconcile to the active operational Inventory Item set rather than inactive historical catalog rows.
- Stock-location quantity summaries now reconcile balances by canonical unit instead of claiming one invalid mixed-unit scalar total.

No other major list↔aggregate mismatch was confirmed.

Evidence: **VERIFIED BY CODE INSPECTION** and the changed Inventory reconciliation **VERIFIED BY COMPONENT/UNIT TEST**.

## 11. Mutation refresh findings

Supported mutations continue to converge through the existing provider refresh path rather than mutating a separate aggregate truth:

`trusted/repository mutation → canonical backend result → await provider refresh → shared provider collections → list + aggregate/dashboard`

The provider's Realtime operational channel also schedules debounced refreshes for canonical source tables, including Bookings, reservations, Tasks/checklists, Maintenance, Inventory catalog/locations/settings/balances/movements, Spaces, People, Assets and Locations.

Existing provider lifecycle tests verify that ordinary refresh does not create duplicate channels, stale/out-of-order results are discarded, and prior successful state is not retained as current truth after a failed refresh.

No Phase 4 mutation defect was confirmed where one aggregate required a hard reload while its underlying list had already converged. The four Phase 4 fixes are pure presentation/derivation corrections and did not change mutation semantics.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST** and **VERIFIED BY CODE INSPECTION**.

## 12. Location/account transition findings

Location transitions operate on one provider snapshot plus `currentLocationId`; Location-scoped views derive from the selected ID instead of copying data into a second Location-specific store.

Account and authorization transitions are protected by the existing provider lifecycle:

- auth identity changes invalidate the previous generation;
- previous data and selected Location are cleared before publishing the new account state;
- a selected Location is retained only if it remains in the newly visible Location set;
- membership revalidation handles revocation scenarios where RLS may suppress the revocation event itself;
- access changes trigger invalidation/refresh;
- stale/out-of-order bootstrap results cannot overwrite the current generation.

Existing regression coverage verifies account change clearing, access revocation, selected-Location removal after last assignment revocation, failure-state clearing and Realtime channel lifecycle.

No new cross-Location or cross-account aggregate leakage was reproduced in Phase 4. Therefore P0 remains zero.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST**, **VERIFIED BY DATABASE/INTEGRATION TEST** for authorization/isolation invariants, and **VERIFIED BY CODE INSPECTION**.

## 13. Loading/error/zero-state findings

The provider distinguishes loading, signed-out, no-access, ready and error states. When bootstrap/refresh fails at the provider boundary, prior canonical data is cleared and the application renders the error gate rather than publishing a normal ready snapshot containing fabricated zeroes.

On account/scope invalidation, old provider state and selected Location are cleared before the next canonical snapshot becomes available. This prevents a previous account/Location aggregate from being treated as the new scope's zero/non-zero truth.

No Phase 4 defect was confirmed where a failed canonical query was presented as a legitimate aggregate `0` on a ready aggregate surface.

True zero behavior for the hosted operational data cannot be upgraded into full live aggregate UAT evidence because there are no representative operational rows to transition between non-zero/zero states.

Evidence: provider behavior **VERIFIED BY COMPONENT/UNIT TEST** and **VERIFIED BY CODE INSPECTION**; hosted live non-zero→zero aggregate scenarios are **ENVIRONMENT-BLOCKED**.

## 14. Hosted Supabase evidence

The connected hosted Supabase project was inspected non-destructively/read-only during Phase 4.

RLS remains enabled on the aggregate source tables inspected, including canonical operational domains such as Locations, Spaces, People, Bookings, Tasks, Assets, Maintenance, Inventory catalog, Stock Locations, Stock Balances, Stock Movements and Activity Logs.

Hosted data availability at closeout remains effectively empty for operational aggregate UAT:

- Bookings: `0`
- Tasks: `0`
- Maintenance issues: `0`
- Assets: `0`
- Spaces: `0`
- Inventory/Stock operational rows: `0`
- Locations: `1`
- People: `2`

No unsafe fixtures, authorization bypass or artificial hosted evidence were created merely to obtain stronger evidence labels.

Therefore:

- RLS/schema/data-availability statements above: **VERIFIED BY HOSTED DATA**.
- Existing isolation/concurrency invariants exercised by automated database tests: **VERIFIED BY DATABASE/INTEGRATION TEST**.
- Live hosted dashboard/list/count reconciliation with representative operational rows: **ENVIRONMENT-BLOCKED**.

## 15. Complete P0/P1/P2 findings table

| ID | Severity | Confirmed defect | Status | Primary evidence |
|---|---|---|---|---|
| F1 | P1 | Inactive Inventory Item/Category could contribute to current operational totals/warning counts and current operational controls. | Fixed | **VERIFIED BY COMPONENT/UNIT TEST** |
| F2 | P1 | Stock-location card summed quantities with incompatible canonical units into one misleading scalar “total units” value. | Fixed | **VERIFIED BY COMPONENT/UNIT TEST** |
| F3 | P1 | Calendar selected-Location “Today”/visible date window used browser-local day rather than selected Location operational day. | Fixed | **VERIFIED BY COMPONENT/UNIT TEST** |
| F4 | P1 | Calendar could project an open Maintenance issue onto dates before its canonical Location-local `reportedAt` day. | Fixed | **VERIFIED BY COMPONENT/UNIT TEST** |

Final severity totals: **P0 = 0 / P1 = 4 / P2 = 0**.

No additional speculative or unconfirmed observations were promoted into findings.

## 16. Root cause of every confirmed defect

### F1 — inactive Inventory catalog rows in operational aggregates

Root cause: `InventoryView` derived `itemSummaries` from the complete hydrated `inventoryItems` collection and displayed category count from the complete `inventoryCategories` collection. The provider correctly preserved canonical inactive rows, but the operational presentation layer did not apply the canonical `active` lifecycle predicate before deriving current catalog metrics/warnings.

Evidence: **VERIFIED BY CODE INSPECTION** and **VERIFIED BY COMPONENT/UNIT TEST**.

### F2 — incompatible stock units numerically combined

Root cause: each stock-location card used `balances.reduce(...)` to add every numeric quantity into one scalar without resolving the related Inventory Item's canonical `baseUnit`. Quantity is only additive within compatible units.

Evidence: **VERIFIED BY CODE INSPECTION** and **VERIFIED BY COMPONENT/UNIT TEST**.

### F3 — Calendar day anchored to browser timezone

Root cause: Calendar initialized/reset its date using browser-local `Date` methods and compared “today” through browser-local Y/M/D fields. The selected Location timezone was available but not applied to the Calendar's current-day anchor.

Evidence: **VERIFIED BY CODE INSPECTION** and **VERIFIED BY COMPONENT/UNIT TEST**.

### F4 — Maintenance overlay lacked reported-day lower bound

Root cause: Calendar treated any open Maintenance issue for the Space as covering every displayed Calendar day. The predicate checked Space and terminal/open lifecycle but did not require `calendarDate >= Location-local reportedAt day`.

Evidence: **VERIFIED BY CODE INSPECTION** and **VERIFIED BY COMPONENT/UNIT TEST**.

## 17. Exact fixes

### F1 fix

A focused `inventoryAggregatePresentation` helper now exposes active Inventory Items/Categories for current operational presentation. `InventoryView` uses these active sets for:

- item summary metrics and warning counts;
- displayed category count/filter options;
- current movement item selection;
- current item settings/list presentation;
- new-item category selection.

The complete provider catalog is still retained and used where historical relationship resolution is required. No canonical deletion or persistence rule changed.

### F2 fix

Stock-location summary now resolves balances to canonical Inventory Items by ID, groups positive finite quantities by `baseUnit`, and renders per-unit totals such as `12 chai • 3 cuộn`. It no longer claims that unlike units form one additive scalar.

### F3 fix

Calendar now obtains the selected Location timezone, materializes the Location-local operational civil date for initial/reset state, and compares date keys against the selected Location's current operational date.

### F4 fix

Calendar Maintenance overlay now uses a shared predicate that requires:

1. the issue to remain open under existing lifecycle semantics; and
2. the displayed date to be on/after the issue's canonical `reportedAt` operational day in the Location timezone.

No fix changed schema, migrations, RLS, grants, trusted RPCs, Booking concurrency, Inventory transaction semantics, responsive behavior or application state architecture.

Evidence: **VERIFIED BY CODE INSPECTION** and **VERIFIED BY COMPONENT/UNIT TEST**.

## 18. Regression coverage

Phase 4 adds focused regression coverage in:

- `src/__tests__/dataPresentationPhase4.test.ts`
- `src/__tests__/dataPresentationPhase4Ui.test.tsx`

Covered contracts include:

1. inactive Inventory Item/Category rows are excluded from active operational aggregate inputs while original collections remain intact;
2. stock-location quantities are grouped by canonical item unit and incompatible units are not added together;
3. selected Location operational day is materialized correctly across a UTC/local date boundary (`Asia/Ho_Chi_Minh`);
4. an open Maintenance issue does not cover Calendar dates before its Location-local reported day and terminal issues do not cover later days;
5. Inventory UI cards reconcile active item/category totals and do not render inactive operational catalog rows;
6. Inventory stock-location UI renders separate per-unit totals rather than the prior mixed scalar;
7. Calendar UI anchors its first visible day to the selected Location operational day;
8. Calendar Maintenance rendering starts at the canonical reported operational day.

Existing regression suites continue to cover:

- Booking half-open Calendar semantics and same-day turnover;
- Today Booking/Task/Maintenance operational projections;
- provider account/scope invalidation and stale-generation protection;
- authorization revocation and Location isolation;
- Booking and Inventory database concurrency/integrity.

Evidence: **VERIFIED BY COMPONENT/UNIT TEST** and **VERIFIED BY DATABASE/INTEGRATION TEST**.

## 19. Remaining evidence gaps

The principal remaining evidence gap is hosted live aggregate UAT with representative operational rows.

Because the hosted project has no Bookings, Tasks, Maintenance issues, Assets, Spaces or operational Inventory/Stock rows, Phase 4 cannot honestly demonstrate through hosted data:

- a non-zero dashboard/card count reconciling to its destination list;
- Location A→B transitions between two populated Location datasets;
- hosted mutation→aggregate changes from non-zero to another canonical value;
- hosted Calendar rendering of Booking/Maintenance operational rows;
- hosted Inventory warning/stock summaries with active and inactive catalog history.

These remain **ENVIRONMENT-BLOCKED**.

Repository/component evidence and database/integration evidence are not relabeled as hosted UAT. No fixtures were created merely to remove this gap.

## 20. Validation/CI results

Final implementation SHA:

`8eae1ab1311a1cf181a5d0f0fca611d35b70c655`

Implementation CI:

- CI `#160`
- workflow run `34434708444`
- result: `SUCCESS`

Validated on the implementation head:

- native PostgreSQL `17.10`;
- all `27` migrations applied in the native audit;
- Booking concurrency: one winner, conflicting loser blocked with SQLSTATE `23P01`;
- Inventory concurrency: final balance total `199`, losing transaction SQLSTATE `40P01`, loser partial rows `0`;
- dependency install: success;
- TypeScript lint (`tsc --noEmit`): success;
- Bun: `184 pass / 0 fail`, `498 expect()` calls, `21` files;
- Vitest: `21` files passed, `184` tests passed;
- dependency/security audit: `0` vulnerabilities across `336` packages;
- production build: success, `1,759` modules transformed;
- native audit/tool cleanup: verified.

Evidence: **VERIFIED BY DATABASE/INTEGRATION TEST** for native database/concurrency gates and **VERIFIED BY COMPONENT/UNIT TEST** for application/unit/component gates.

CI #160 belongs to the implementation SHA and is not used as the final documentation-closeout CI. The documentation commit containing this report must receive its own exact-head full CI before Phase 4 is declared complete; that exact run/result is recorded in Draft PR #14 and the final handoff once GitHub produces it.

## 21. Final SHA checkpoints

- Starting `main`: `bb465637c6baecb629975f8ad9169b56e4341737`
- Final implementation SHA: `8eae1ab1311a1cf181a5d0f0fca611d35b70c655`
- Implementation CI: `#160`, workflow run `34434708444`, `SUCCESS`
- Documentation closeout: this final report replaces the Phase 4 scaffold and is the only intended documentation change after the implementation head.
- Exact final documentation/head SHA: established by the commit containing this report and recorded in Draft PR #14/final handoff after commit creation; it is intentionally not self-referenced inside its own Git object.
- Exact final documentation-head CI: must be a separate successful full CI on that documentation SHA before `PHASE 4 COMPLETE` is claimed.

Scope hygiene from the starting SHA was checked before documentation closeout. Production changes are limited to the narrow F1–F4 fixes plus their presentation helpers/tests; there are no schema/migration/RLS/trusted-RPC/responsive/generic-architecture changes.

Final audit classification: **P0 = 0 / P1 = 4 / P2 = 0**.
