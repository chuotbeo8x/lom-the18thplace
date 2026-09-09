# LOM — Responsive UI/UX Audit — Phase 2: Core Operations

Date: 2026-09-09
Repository: `chuotbeo8x/lom-the18thplace`
Starting main SHA: `2dfeeb2254fdd045de58e6c883ea88d04303d386`
Branch: `codex/responsive-ui-ux-phase2`
Draft PR: #8
Final implementation SHA: `35c027a091144a38163619b8904e1b6e10eecc4c`

## Outcome

Phase 2 source audit completed for Bookings, Calendar, Tasks and Maintenance. Confirmed responsive defects were corrected without changing business logic, lifecycle semantics, Supabase schema/RLS/security boundaries, booking concurrency or canonical persistence.

Findings: **0 P0, 3 P1, 1 P2**.

Browser/device rendering is **ENVIRONMENT-BLOCKED** in this execution environment. No browser or Android verification is claimed. The previously reported Android first-tap/two-tap issue was not reproduced and is not claimed fixed.

## Viewports / evidence

Target behavior was code-reviewed for the requested width bands around 320, 360, 390, 430, 768, 1024 and 1280+ px, including short-height modal behavior inherited from the Phase 1 shared `Modal` fix.

Actually rendered browser viewports in this phase: **none**.

Reason: the available execution container has no LOM checkout, Bun or `agent-browser`; outbound GitHub access from the container is unavailable, and no reachable LOM deployment is available through the connected Vercel surface. Therefore interaction/device evidence remains **ENVIRONMENT-BLOCKED** rather than PASS.

## Screens audited

- Bookings: list/table, search and status/payment filters, create flow, Space selection, datetime/customer/pricing inputs, status actions.
- Calendar: date navigation, 10-day matrix, sticky Space column, booking entries, maintenance entries, booking detail modal.
- Tasks: Kanban/list switch, filters, Kanban cards/checklists/completion, list table, completion modal, create Task form.
- Maintenance: filters, issue cards, long metadata/descriptions, resolve action/modal, report-issue form.

No Phase 3 modules were modified.

## Findings and fixes

### P1 — Bookings dense list/form becomes compressed on phones — CODE-REVIEW ONLY, FIXED + REGRESSION-TESTED

Root cause: seven-column table had no explicit minimum table width; filter selects stayed in one row; status actions and form controls used small targets; long create forms ended with non-sticky actions.

Fix:
- preserve the genuinely tabular relationship using an explicit `min-w-[980px]` horizontal scroll region;
- stack filters at narrow widths;
- add practical mobile touch heights to create/status/form actions;
- make Space choices semantic buttons instead of clickable `div`s;
- keep create Cancel/Confirm actions sticky within the Phase 1 modal scroll region;
- wrap long guest/Space/Location content without changing Booking behavior.

### P1 — Calendar mobile navigation/matrix interaction is too cramped — CODE-REVIEW ONLY, FIXED + REGRESSION-TESTED

Root cause: navigation targets were small; the 240px sticky Space column consumed most phone width; booking entries were clickable `div`s; detail status metadata did not wrap well.

Fix:
- 44px-class date navigation targets with a flexible Today action;
- retain the 10-day matrix and horizontal scrolling, but reduce the sticky Space column/day minimum footprint on narrow screens and restore wider values at `sm`;
- convert booking entries to semantic touch-sized buttons;
- allow long Space/Location/customer/status/detail content to wrap;
- stack detail datetime metadata at the narrowest widths.

No calendar/scheduling semantics changed.

### P1 — Tasks list/header/actions do not degrade cleanly to phone width — CODE-REVIEW ONLY, FIXED + REGRESSION-TESTED

Root cause: Kanban/list/create actions and filters formed dense horizontal clusters; list mode had no explicit scroll wrapper/minimum table width; checklist/completion controls were small; create form actions could fall below long modal content.

Fix:
- wrap/stack mode and create controls below desktop widths;
- stack filters at narrow widths;
- preserve list tabularity with `min-w-[900px]` + explicit horizontal scrolling;
- remove the unnecessary 500px minimum Kanban-column height on mobile while keeping it from `md` upward;
- wrap long task/assignee/Space content;
- increase checklist/completion touch areas;
- make completion/create actions mobile-sized, with create actions sticky in the modal scroll region.

No Task lifecycle/assignment/completion logic changed.

### P2 — Maintenance cards/forms crowd long operational metadata — CODE-REVIEW ONLY, FIXED + REGRESSION-TESTED

Root cause: status chips, Location/Space/Asset metadata and resolve action were laid out primarily for wider cards; filters/forms used small controls; long forms ended with non-sticky actions.

Fix:
- allow issue IDs/status chips/metadata/Asset information/descriptions to wrap safely;
- stack metadata and resolve action on narrow cards;
- stack filters on phones;
- use practical mobile touch heights for report/resolve controls;
- keep report-issue form actions sticky inside the modal scroll region.

No Maintenance lifecycle, resolution semantics or persistence changed.

## Files changed

- `src/components/views/BookingsView.tsx`
- `src/components/views/CalendarView.tsx`
- `src/components/views/TasksView.tsx`
- `src/components/views/MaintenanceView.tsx`
- `src/__tests__/responsiveUiPhase2.test.tsx`
- `RESPONSIVE_UI_UX_PHASE2_REPORT.md`

No migration, service, repository, permission, RLS, trusted RPC or domain-logic file changed.

## Regression coverage

Added `src/__tests__/responsiveUiPhase2.test.tsx` with four focused cases covering:

1. Booking table horizontal containment, mobile create control sizing, Space selector semantics and sticky form actions.
2. Calendar touch navigation, responsive matrix minimums/sticky column and semantic booking entry interaction.
3. Task filters, list horizontal containment, checklist targets and sticky create-form actions.
4. Maintenance card/action wrapping, touch-sized resolve controls and report-form actions.

Existing Phase 1 responsive regression tests remain unchanged.

## Validation

CI #106 on final implementation SHA `35c027a091144a38163619b8904e1b6e10eecc4c`: **PASS**.

- Native PostgreSQL concurrency: PASS.
- dependency install: PASS.
- lint / TypeScript: PASS.
- Bun test suite: PASS.
- Vitest suite: PASS, including the four Phase 2 responsive regression cases.
- dependency/security audit: PASS.
- production build: PASS.

The report commit is documentation-only and triggers the repository's normal PR CI again; the exact final branch/report SHA and final rerun conclusion are recorded in PR #8 / the completion message.

## Remaining evidence gaps

- 320/360/390/430/768/1024/1280+ real browser screenshots/interactions: **ENVIRONMENT-BLOCKED**.
- Android virtual keyboard/focus behavior: **ENVIRONMENT-BLOCKED**.
- previously reported first-tap/two-tap behavior: **NOT REPRODUCED; no fix claimed**.

These gaps do not convert code-review findings into browser PASSes.

## Constraints / stop condition

Phase 2 is limited to Bookings, Calendar, Tasks and Maintenance. Phase 1 shared responsive changes are preserved. No deployment or merge was performed. Phase 3 was not started.
