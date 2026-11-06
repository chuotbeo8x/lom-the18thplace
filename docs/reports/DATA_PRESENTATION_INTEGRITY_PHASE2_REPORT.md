# LOM — Data Presentation Integrity Audit — Phase 2

## 1. Exact starting main SHA

- Repository: `chuotbeo8x/lom-the18thplace`
- Exact starting `main`: `f209c639bc32a26bd7e81005ad0453f1b263f0ce`
- Audit branch: `codex/data-presentation-integrity-phase2`
- Draft PR: `#12 — Data Presentation Integrity Audit — Phase 2`
- Final implementation SHA before documentation closeout: `94fe0f8c0b8dc43cc21d9e2948be636470caa224`
- Scope was limited to Booking, Calendar, Tasks, Maintenance and their Today/Location operational projections. Phase 3 standalone People/Locations/Spaces/Assets/Inventory/Activity audit was not started.
- No deploy and no merge were performed.

This report closes the Phase 2 evidence/documentation requirement. The SHA of the documentation-only closeout commit is necessarily created after this file content is committed and is therefore recorded in PR metadata/CI and in the final closeout handoff rather than self-referenced here.

## 2. Booking canonical path

Canonical Booking truth remains in Supabase. The application path audited was:

`bookings + space_reservations canonical rows → RLS / trusted booking RPCs → SupabaseBookingRepository → SupabaseAppProvider shared snapshot → Booking/Calendar/Today projections → UI`

Key canonical fields and relationships audited:

- `bookings.id` is the Booking identity used across list, Calendar and Today.
- Booking belongs to one Organization/Location through its canonical Location relationship.
- Booking ↔ Space occupancy is represented by canonical reservation/space linkage rather than by an independent Calendar store.
- guest/customer data, guest count, start/end timestamps, booking status, payment status, pricing and timestamps are hydrated into the shared application Booking model.
- Booking list, Calendar and Today all consume the same provider snapshot; none of those screens became a second Booking persistence authority during Phase 2.
- successful create/update/status mutation paths continue through repository/trusted database operations and then `await refresh()` the shared provider snapshot.

The database concurrency invariant was not changed. Native PostgreSQL validation still verifies overlap protection, including the expected loser SQLSTATE `23P01` under concurrent overlap attempts. Existing database tests also continue to verify that adjacent reservations are allowed while overlapping reservations on the same Space are blocked.

Evidence: **VERIFIED BY TEST**, **VERIFIED BY HOSTED DATABASE/RLS INSPECTION**, and **CODE-REVIEW ONLY** for UI mapping details that could not be exercised against hosted operational rows.

## 3. Calendar projection path

Calendar is a derived projection of canonical Bookings and currently reachable Maintenance data:

`Supabase canonical Booking/reservation rows → SupabaseBookingRepository → SupabaseAppProvider.bookings → current Location scope → Calendar day/Space projection → CalendarView`

For each Calendar Space row, the Space and Location labels are resolved from the current canonical provider `spaces` and `locations` collections. Booking identity, guest/title, status and timestamps come from the same Booking object used by the Booking module.

Two material Calendar inconsistencies were confirmed and fixed:

1. the old date-range predicate treated checkout/end as inclusive even though canonical reservations use half-open `[start,end)` semantics;
2. the old cell projection used `.find()`, so one Space/date could show at most one Booking even when two adjacent canonical reservations legitimately occupied different portions of the same local calendar day.

The corrected projection uses Location-timezone calendar dates, preserves canonical `[start,end)` checkout semantics, and returns all matching Bookings for a Space/date in deterministic start-time order. This preserves same-day checkout/check-in turnover rather than silently omitting one canonical record.

Cancelled Bookings remain excluded according to current Calendar product behavior. No Booking concurrency or lifecycle rule was changed.

Evidence: **VERIFIED BY TEST** plus **VERIFIED BY HOSTED DATABASE/RLS INSPECTION** for the canonical reservation interval semantics. Live hosted Calendar UAT is **ENVIRONMENT-BLOCKED** because the hosted project currently has no operational Booking rows.

## 4. Today Booking projection

Today Booking data is a projection of canonical Booking timestamps/status in the Booking's canonical Location timezone:

`provider Bookings → Location timezone lookup → isBookingArrivalForOperationalDay / isBookingDepartureForOperationalDay → TodayView + LocationOverview`

Corrected semantics:

- arrival: Booking starts on the Location's current operational day and is in an arrival-eligible non-terminal state (`pending` or `confirmed`);
- departure: Booking ends on the Location's current operational day and is currently `checked_in`;
- cancelled, no-show, checked-out and other non-arrival states do not become arrivals merely because of status shortcuts;
- a future `confirmed` Booking is not an arrival today;
- a `checked_in` Booking whose checkout date is tomorrow is not a departure today;
- organization-wide Today evaluates each Booking using its own Location timezone rather than forcing one browser/UTC day across all Locations.

The same helper rules are used by the Location Overview arrival/departure counts so the two operational surfaces no longer maintain conflicting daily Booking logic.

Evidence: **REPRODUCED** from the previous deterministic projection conditions and **VERIFIED BY TEST** in `src/__tests__/operationalPresentation.test.ts`. Hosted live Booking comparison is **ENVIRONMENT-BLOCKED**.

## 5. Task canonical/projection path

Task data path audited:

`tasks + task_checklist_items canonical rows → Location RLS / trusted task mutation RPCs → operational mapper/service → SupabaseAppProvider.tasks → TasksView / TodayView / LocationOverview`

Canonical relationships audited include Location, optional Space, Booking, Asset, Maintenance issue and Person assignee. UI labels are resolved from current related provider entities where currently implemented; Phase 2 did not introduce historical copied labels.

TasksView remains the broad operational Task module. Today is intentionally a derived attention projection, not a second Task store. The corrected Today rule includes non-terminal Tasks that are due today or overdue and excludes future Tasks. A nullable `due_at` is handled fail-safe: an unscheduled/null-due Task is not converted into an epoch/1970 overdue item.

Canonical checklist ordering is preserved by sorting hydrated checklist relationship rows by database `sort_order` before presenting them. Checklist completion and Task completion continue through trusted mutation paths followed by a provider refresh.

Location Overview continues to present open Tasks for the active Location according to its existing broader “open tasks” purpose; it is not intentionally forced to use the narrower Today due/overdue projection.

Evidence: **VERIFIED BY TEST**, **VERIFIED BY HOSTED DATABASE/RLS INSPECTION** for relationship integrity/authorization, and **CODE-REVIEW ONLY** for specific UI label resolution where hosted rows were unavailable.

## 6. Maintenance canonical/projection path

Maintenance data path audited:

`maintenance_issues canonical rows → Location RLS / trusted maintenance mutation paths → operational mapper/service → SupabaseAppProvider.maintenanceIssues → MaintenanceView / TodayView / LocationOverview / Calendar maintenance indication`

Canonical relationships audited include Location, optional Space, optional Asset and optional Person assignee. MaintenanceView resolves Location, Space, Asset and assignee display labels from the current provider entities rather than a separate presentation copy.

The active operational definition used by Today/Location Overview is now consistent: `resolved` and `closed` are terminal for open-issue projection and are not included in active/open operational counts. High/critical issues remain a subset used for the urgent-attention indicator; they no longer replace the total open-issue count.

Resolving an issue continues through the existing trusted maintenance lifecycle and then refreshes the provider snapshot. Phase 2 did not change Maintenance status semantics, critical-block lifecycle or trusted boundaries.

Evidence: **VERIFIED BY TEST**, **VERIFIED BY HOSTED DATABASE/RLS INSPECTION**, and **CODE-REVIEW ONLY** for UI composition not exercisable against hosted operational rows.

## 7. Relationship integrity assessment

Presentation relationships audited:

- Booking → Space → Location;
- reservation → Booking / Space / Location;
- Task → Location;
- Task → Person/assignee;
- Task → optional Space / Booking / Asset / Maintenance issue;
- Maintenance → Location;
- Maintenance → Space;
- Maintenance → Asset;
- Maintenance → Person/assignee.

Hosted read-only integrity checks returned zero mismatches for the relevant relationship invariants inspected during Phase 2, including:

- Booking missing/cross-Location relationship: `0`;
- reservation Space mismatch: `0`;
- reservation Location mismatch: `0`;
- Task Space mismatch: `0`;
- Task Booking mismatch: `0`;
- Task Asset mismatch: `0`;
- Task Maintenance-issue mismatch: `0`;
- Task assignee cross-Organization mismatch: `0`;
- Maintenance Space mismatch: `0`;
- Maintenance Asset mismatch: `0`;
- Maintenance assignee cross-Organization mismatch: `0`.

Trusted mutation functions/services were inspected and existing database tests verify rejection of invalid cross-scope references in the relevant operational boundaries. No schema change was required.

Rename/update semantics in the audited screens are live-reference semantics where currently implemented: Location/Space/Person/Asset names are looked up from the current canonical related collections during presentation. Phase 2 found no separate duplicated label store that needed migration.

Evidence: **VERIFIED BY HOSTED DATABASE/RLS INSPECTION**, **VERIFIED BY TEST**, and **CODE-REVIEW ONLY** for rename propagation in the absence of hosted operational fixtures.

## 8. Date/timezone assessment

The audit identified a real risk from mixing UTC serialization, browser-local parsing and Location-local operational dates.

Canonical operational timestamps remain absolute Supabase timestamps. Location carries the IANA timezone used to interpret operational day/time presentation. The hosted Location inspected during Phase 2 uses `Asia/Ho_Chi_Minh`.

Corrections made:

- Today Booking day selection uses the Booking Location's IANA timezone.
- Location Overview uses the same Booking operational-day helpers.
- Booking list and Calendar detail format Booking timestamps using the canonical Location timezone.
- Today displays Booking arrival/departure times and Maintenance reported dates using the related Location timezone.
- Location Overview Task dates and MaintenanceView reported dates use Location-timezone formatting where relevant.
- Booking and Task `datetime-local` input round-trips no longer use `toISOString().slice(0, 16)` followed by browser-local reparsing; conversion now explicitly maps between the Location's IANA local date/time and canonical ISO instant.
- Calendar preserves database half-open Booking interval semantics at local checkout-midnight boundaries.

Focused tests cover UTC-to-`Asia/Ho_Chi_Minh` midnight boundaries and the datetime-local round-trip.

Evidence: **REPRODUCED** for deterministic old serialization/parsing behavior, **VERIFIED BY TEST**, and **VERIFIED BY HOSTED DATABASE/RLS INSPECTION** for the hosted Location timezone and reservation semantics. Cross-timezone live browser UAT remains **ENVIRONMENT-BLOCKED**.

## 9. Location/RLS scope assessment

No P0 Location/authorization exposure was reproduced.

Hosted RLS and database authorization for Bookings, Tasks and Maintenance are Location-aware. The audited application readers receive the RLS-authorized dataset first. `currentLocationId` filtering in views only narrows that already-authorized provider snapshot for the selected workspace; client filtering is not treated as the security boundary.

Relevant existing database regression coverage remains green for:

- staff cannot read unassigned Locations;
- organization and assigned-Location isolation;
- permission/capability Location boundaries;
- revocation removes RLS-visible data and client capability overrides cannot restore it;
- cross-Organization/cross-Location references are rejected by trusted database paths.

The shared provider's authorization/session lifecycle from Phase 1 remains intact. No Phase 2 fix weakened RLS, grants, trusted RPCs or provider scoping.

Evidence: **VERIFIED BY HOSTED DATABASE/RLS INSPECTION** and **VERIFIED BY TEST**. A fresh hosted restricted-staff operational-row UAT was not performed and must not be inferred from this evidence.

## 10. Findings — P0 / P1 / P2

Totals after audit and fixes:

- **P0: 0**
- **P1: 6**
- **P2: 2**

### F1 — P1 — Today Booking used the wrong daily dataset/status semantics

- **Expected canonical truth:** arrivals/departures must be selected from canonical Booking start/end timestamps for the Booking's Location-local operational day and compatible lifecycle status.
- **Previous behavior:** Today could include every `confirmed` Booking as an arrival and every `checked_in` Booking as a departure regardless of the actual day; date handling also depended on browser/UTC behavior.
- **Root cause:** status shortcuts were OR'ed into daily projection logic and operational day was not consistently calculated in the canonical Location timezone.
- **Fix:** added shared operational-day helpers and applied them to Today and Location Overview. Arrival is `pending|confirmed` on the Location-local start day; departure is `checked_in` on the Location-local end day.
- **Regression evidence:** `src/__tests__/operationalPresentation.test.ts` — `projects arrivals and departures by canonical operational day and active status`; `uses the Location timezone at UTC day boundaries`.
- **Evidence category:** **REPRODUCED**, **VERIFIED BY TEST**; hosted live row UAT **ENVIRONMENT-BLOCKED**.

### F2 — P1 — Calendar treated checkout/end as inclusive

- **Expected canonical truth:** the Booking reservation interval is half-open `[start,end)`, so an end exactly at local midnight does not occupy the checkout date.
- **Previous behavior:** Calendar used an inclusive overlap condition and could render a Booking on the checkout date after its canonical reservation had ended.
- **Root cause:** Calendar implemented an independent inclusive day-overlap predicate rather than preserving the database reservation interval semantics.
- **Fix:** Calendar uses `bookingCoversCalendarDate`, which evaluates the Booking in its Location timezone and preserves `[start,end)` at the checkout boundary.
- **Regression evidence:** `src/__tests__/operationalPresentation.test.ts` — `matches the database half-open booking interval on Calendar checkout boundaries`; native/database Booking integrity tests remain green.
- **Evidence category:** **VERIFIED BY TEST**, **VERIFIED BY HOSTED DATABASE/RLS INSPECTION**.

### F3 — P1 — Calendar lost same-day turnover records

- **Expected canonical truth:** if two adjacent canonical Bookings use the same Space during different portions of one calendar day, both identities must remain visible in that day's projection.
- **Previous behavior:** Calendar used `.find()` and could render only one Booking per Space/date cell.
- **Root cause:** the projection assumed at most one canonical Booking per Space/calendar day even though database concurrency correctly allows adjacent reservations.
- **Fix:** Calendar now obtains all Bookings covering the Space/date and renders them in deterministic start-time order.
- **Regression evidence:** `src/__tests__/operationalPresentation.test.ts` — `keeps both canonical bookings visible for same-day checkout/check-in turnover`; existing database integrity test `allows adjacent reservations and overlapping different spaces` remains green.
- **Evidence category:** **VERIFIED BY TEST**, **CODE-REVIEW ONLY** for rendered hosted UI because hosted Booking rows are absent.

### F4 — P1 — Today Task included future non-terminal Tasks

- **Expected canonical truth:** the Today attention projection should contain non-terminal Tasks due today plus overdue Tasks, not all future open work.
- **Previous behavior:** the projection was effectively based on non-terminal status, so future Tasks could appear in Today.
- **Root cause:** Task lifecycle state was used as a substitute for the Today due-date projection.
- **Fix:** Today uses `isTaskDueByOperationalDay`; future Tasks are excluded, overdue/due-today Tasks remain, completed/cancelled Tasks are excluded, and null `due_at` fails safe as unscheduled rather than epoch overdue.
- **Regression evidence:** `src/__tests__/operationalPresentation.test.ts` — `keeps future open tasks out of Today while retaining due-today and overdue work`, including null due-date assertions.
- **Evidence category:** **REPRODUCED**, **VERIFIED BY TEST**.

### F5 — P1 — Today Maintenance mixed terminal issues and inconsistent active counts

- **Expected canonical truth:** active/open operational Maintenance excludes `resolved` and `closed`; high/critical is an urgent subset, not the total open-issue dataset.
- **Previous behavior:** Today paths could mix terminal issues into active presentation/counts while another count used only high/critical issues, causing disagreement with canonical Maintenance state.
- **Root cause:** multiple ad-hoc filters represented “active Maintenance” differently.
- **Fix:** shared `isOpenMaintenanceIssue` drives open projections; `criticalIssues` is derived from that open set only. Today and Location Overview use the same open definition.
- **Regression evidence:** `src/__tests__/operationalPresentation.test.ts` — `excludes resolved and closed maintenance from open operational projections`; existing trusted Maintenance lifecycle/integrity tests remain green.
- **Evidence category:** **REPRODUCED**, **VERIFIED BY TEST**.

### F6 — P1 — datetime-local Booking/Task round-trip could shift canonical timestamps

- **Expected canonical truth:** a user-entered Location-local date/time must map to the corresponding canonical instant exactly once, independent of the browser's timezone.
- **Previous behavior:** UTC ISO values were truncated for `datetime-local` inputs and later reparsed as browser-local time, allowing a timezone-dependent shift of the persisted instant.
- **Root cause:** implicit JavaScript Date/browser timezone conversion was used at both serialization and parsing boundaries.
- **Fix:** added explicit IANA Location-timezone conversion helpers for display/input and canonical ISO conversion; Booking and Task forms use those helpers.
- **Regression evidence:** `src/__tests__/operationalPresentation.test.ts` — `round-trips datetime-local values in the Location timezone without a browser-UTC double shift`; Location timezone boundary test also passes.
- **Evidence category:** **REPRODUCED**, **VERIFIED BY TEST**; multi-timezone hosted browser UAT **ENVIRONMENT-BLOCKED**.

### F7 — P2 — Booking pricing currency presentation differed across surfaces

- **Expected canonical truth:** every display of a Booking price must use `booking.pricing.totalAmount` together with the same canonical `booking.pricing.currency`.
- **Previous behavior:** Booking list and Calendar detail used inconsistent formatting/default-currency paths.
- **Root cause:** display components independently formatted price and one path omitted the canonical currency argument.
- **Fix:** both Booking list and Calendar detail now format the Booking total with `booking.pricing.currency`.
- **Regression evidence:** implementation diff confirms both affected display paths consume the canonical currency; full TypeScript/Bun/Vitest/build gates pass. No separate hosted/rendered currency UAT was possible with zero hosted Booking rows.
- **Evidence category:** **CODE-REVIEW ONLY** for the exact rendered currency consistency; normal validation PASS. This is intentionally not upgraded to hosted UAT evidence.

### F8 — P2 — Task checklist hydration did not guarantee canonical sort_order

- **Expected canonical truth:** checklist presentation follows canonical `task_checklist_items.sort_order` rather than incidental relationship row order.
- **Previous behavior:** mapper consumed relationship rows in returned order without enforcing `sort_order`.
- **Root cause:** hydration assumed Supabase nested relation ordering was already canonical.
- **Fix:** Task mapper sorts checklist relationship rows by `sort_order` before mapping to the application model.
- **Regression evidence:** `src/__tests__/operationalPresentation.test.ts` — `preserves canonical checklist sort_order even if relationship rows arrive out of order`.
- **Evidence category:** **VERIFIED BY TEST**, **CODE-REVIEW ONLY** for hosted UI because hosted Tasks are absent.

## 11. Evidence and root-cause summary

The eight confirmed defects were presentation/projection defects rather than canonical data corruption or authorization failures.

Evidence chain used for each class of finding:

`canonical schema/invariant → backend authorization/query path → provider mapper/snapshot → derived projection → affected UI`

The principal root-cause patterns were:

- duplicated/ad-hoc “Today” status/date predicates instead of one Location-timezone operational projection;
- Calendar day projection not preserving canonical half-open reservation semantics;
- a one-result UI assumption (`.find()`) that was narrower than the database's valid adjacent-reservation model;
- implicit browser timezone conversion at `datetime-local` boundaries;
- relationship-array ordering treated as canonical despite explicit `sort_order`;
- independent display formatting omitting canonical currency.

No evidence supported a schema rewrite, RLS weakening, second operational store or lifecycle change. Those were therefore not performed.

## 12. Fixes made

Phase 2 fixes were deliberately narrow:

- added `src/services/operationalPresentation.ts` as pure presentation/date projection helpers;
- updated Today Booking, Task and Maintenance projections to consume shared canonical rules;
- aligned Location Overview Booking counts/open Maintenance projection with those rules;
- corrected Calendar half-open date semantics and same-day multi-Booking rendering;
- formatted Booking operational dates/times using Location timezone;
- converted Booking/Task `datetime-local` values explicitly through Location IANA timezone semantics;
- made Booking currency presentation use the canonical Booking currency across audited surfaces;
- made Task checklist mapper enforce canonical `sort_order`;
- added focused Phase 2 regression tests.

No migration, schema, RLS, Auth, trusted RPC, Booking concurrency, Task lifecycle, Maintenance lifecycle or Inventory change was made. No responsive redesign/refactor was performed as part of Phase 2.

## 13. Regression coverage

Focused Phase 2 regression file:

`src/__tests__/operationalPresentation.test.ts`

Coverage includes:

- `projects arrivals and departures by canonical operational day and active status`;
- `uses the Location timezone at UTC day boundaries`;
- `keeps future open tasks out of Today while retaining due-today and overdue work`;
- null Task due-date behavior in the same Task projection test;
- `preserves canonical checklist sort_order even if relationship rows arrive out of order`;
- `excludes resolved and closed maintenance from open operational projections`;
- `matches the database half-open booking interval on Calendar checkout boundaries`;
- `keeps both canonical bookings visible for same-day checkout/check-in turnover`;
- `round-trips datetime-local values in the Location timezone without a browser-UTC double shift`.

Existing suites retained relevant broader coverage for:

- Booking overlap/adjacent reservation database invariants;
- Location-scoped authorization and organization isolation;
- trusted Booking/Task/Maintenance mutation boundaries;
- Task completion prerequisites and terminal mutation protections;
- Maintenance critical block/release behavior;
- provider refresh, stale-generation protection, account/scope changes and Realtime channel lifecycle;
- query-refresh failure not retaining a prior successful snapshot as current data.

No tests were weakened or removed to obtain green CI.

## 14. Hosted Supabase verification

Connected hosted project inspection was read-only/non-destructive for this Phase 2 evidence pass.

Verified where safe/useful:

- relevant Booking/reservation/Task/Maintenance schema and relationship shape;
- Location-aware RLS/authorization path;
- canonical Booking reservation half-open interval behavior/invariant;
- trusted relationship validation paths;
- hosted Location timezone (`Asia/Ho_Chi_Minh` for the inspected Location);
- relationship-integrity query returning zero relevant mismatches across Booking/reservation/Task/Maintenance links.

No bootstrap/real data was reset or deleted. No unsafe authorization bypass was used.

Evidence category for these points: **VERIFIED BY HOSTED DATABASE/RLS INSPECTION**.

## 15. Remaining evidence gaps

The hosted project currently contains:

- `0` Booking operational rows;
- `0` Task operational rows;
- `0` Maintenance operational rows.

Therefore live hosted UAT comparing an existing canonical operational record across Booking list/detail, Calendar, Today, Tasks and Maintenance could not be performed against pre-existing hosted data.

No disposable fixture set was created merely to manufacture stronger evidence, and no authorization/RLS boundary was bypassed to close the gap.

Accordingly, claims that depend on live hosted operational-row rendering remain **ENVIRONMENT-BLOCKED** or **CODE-REVIEW ONLY** as stated above. Test/code-review evidence has not been upgraded to hosted live UAT evidence.

## 16. Validation results

Known successful exact implementation-head validation:

- SHA: `94fe0f8c0b8dc43cc21d9e2948be636470caa224`
- CI run: `#129`
- native PostgreSQL concurrency/integrity: **PASS**
- dependency install: **PASS**
- TypeScript lint (`tsc --noEmit`): **PASS**
- Bun: **168/168 PASS** across **17 files**, `0 fail`, `445 expect()` calls
- Vitest: **168/168 PASS** across **17 files**
- dependency/security audit: **PASS — 0 vulnerabilities** (`336` packages checked)
- production build: **PASS** (`1758` modules transformed)

Native PostgreSQL run also reconfirmed Booking overlap concurrency protection and inventory integrity gates without any Phase 2 Inventory changes.

Because this closeout changes documentation only, the normal PR CI run on the documentation commit is the final exact-head validation required before declaring Phase 2 closed.

## 17. Final SHA

- **Final Phase 2 implementation SHA:** `94fe0f8c0b8dc43cc21d9e2948be636470caa224`.
- The subsequent closeout commit changes only this report. Its commit SHA is recorded by Draft PR #12 and its exact-head CI run after GitHub creates that commit; the closeout handoff reports that SHA explicitly.

This distinction is intentional: a Git-tracked file cannot truthfully contain the SHA of the commit that contains itself without creating another commit and changing the SHA again.

## 18. CI status

Implementation-head CI `#129` completed successfully on `94fe0f8c0b8dc43cc21d9e2948be636470caa224` with every required gate green.

Final Phase 2 status is considered complete only after the documentation-only closeout head also receives green normal PR CI. Draft PR #12 must remain open and Draft; no merge/deploy is part of this closeout.

### Final assessment

Phase 2 found **P0 = 0, P1 = 6, P2 = 2**. All eight confirmed findings have narrow corrections in the current implementation, focused regression evidence or an explicitly limited evidence classification, and the implementation head is fully green. No authorization exposure, canonical relationship corruption or need for schema/RLS/lifecycle changes was reproduced.

Remaining live hosted operational-record UAT is explicitly **ENVIRONMENT-BLOCKED** because the hosted project has no Booking/Task/Maintenance operational rows. The audit did not fabricate stronger evidence by bypassing safety boundaries.
