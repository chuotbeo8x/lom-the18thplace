# Codex Audit Playbook — Post-Supabase Migration

## 1. Mission

Use this playbook for the first full audit after the Supabase-only architecture is on `main`.

The goal is to identify and fix **real regressions or integrity/security defects introduced or exposed by the migration**.

This is not a redesign pass and not a generic refactor.

## 2. Preconditions

Before audit work begins:

- work from current `main`;
- read `docs/CODEX_START_HERE.md` and all linked architecture docs;
- inspect the current migration chain;
- regenerate/install dependencies with real Bun if needed;
- establish exact starting SHA;
- create a dedicated audit branch;
- do not deploy;
- do not merge unless explicitly instructed later.

## 3. Forbidden changes

Do not:

- reintroduce Firebase or a second backend;
- add a backend selector/fallback;
- redesign the UI;
- migrate React/Vite to another framework;
- weaken RLS, grants, FK/check/exclusion constraints;
- bypass trusted RPCs with direct browser writes;
- move canonical integrity into client state;
- add service-role credentials to frontend;
- restore demo persona switching/reset data;
- resurrect the historical 17-step UAT modal;
- perform broad naming/formatting cleanup unrelated to a defect;
- change canonical schema merely because an alternative looks cleaner.

## 4. Audit priority order

### P0 — Security / authorization / data isolation

Verify:

- signed-out users cannot read application data;
- authenticated users cannot access another Organization;
- Location-scoped users cannot read/write unassigned Locations;
- membership revocation removes access without stale UI data;
- auth account switching cannot leak previous account state;
- invitation claim is correctly scoped;
- bootstrap-first-Organization cannot be abused after an Organization exists;
- RLS remains enabled on exposed tables;
- public/anon grants are not broadened;
- no service-role/secret key appears in browser code/env examples.

Any reproduced cross-tenant or unauthorized write/read issue is highest priority.

### P0 — Canonical integrity

Verify:

- Booking overlap cannot be created through race/bypass paths;
- Booking status machine cannot be bypassed;
- checkout/check-in effects are consistent;
- critical Maintenance blocks Space correctly;
- Maintenance resolution correctly releases block;
- Task completion only follows trusted lifecycle;
- stock movements remain atomic and non-negative;
- cross-Location references are rejected;
- trusted lifecycle activity is not duplicated.

### P1 — Auth/bootstrap/runtime hydration

Verify:

- initial loading never flashes demo/stale business data;
- signed-out -> signed-in reaches correct data;
- signed-in user with no membership reaches `no_access` or valid bootstrap state;
- current Person/membership is coherent;
- changing auth session clears old Organization snapshot;
- realtime refresh after membership revocation does not preserve stale data.

### P1 — Realtime/subscription behavior

Verify:

- only intended channels are created;
- channels are removed on cleanup;
- auth/org changes do not leave old channels alive;
- one database event does not trigger unbounded refresh loops;
- refresh debounce works as intended;
- duplicate subscriptions are not created by render/effect churn.

### P1 — UI regression caused by backend migration

Exercise existing product UI for:

- Locations;
- Spaces;
- Bookings;
- Calendar;
- Tasks;
- Maintenance;
- Assets;
- Inventory;
- People;
- Activity;
- Location workspace navigation.

Only fix concrete broken behavior. Preserve existing design language.

### P1 — Booking lifecycle

Exercise at least:

- create Booking;
- edit Booking details;
- overlap rejection;
- pending -> confirmed;
- confirmed -> checked_in;
- checked_in -> checked_out;
- cancellation/no-show paths where valid;
- Space reservation/occupancy/housekeeping effects;
- generated operational Tasks;
- refresh/reload after mutations.

Check that frontend advisory conflict validation and database exclusion behavior are consistent without treating browser validation as canonical.

### P1 — Task lifecycle

Exercise:

- create Task with checklist;
- edit Task core fields;
- toggle checklist;
- complete Task through trusted completion path;
- associated Booking/Space/Asset/Maintenance references;
- activity rows for duplicates.

### P1 — Maintenance lifecycle

Exercise:

- create normal issue;
- create critical Space issue;
- confirm maintenance reservation/state;
- progress status;
- resolve/close as supported;
- verify Space restoration and reservation release;
- verify activity behavior.

### P1 — Inventory lifecycle

Exercise:

- stock in;
- stock out / consumption;
- transfer;
- insufficient-stock rejection;
- low-stock summary calculation;
- stock history;
- refresh/reload consistency.

Canonical mutations must remain through `record_stock_movement`.

### P2 — Performance / efficiency

Inspect only after correctness:

- repeated full bootstrap reads;
- realtime-triggered duplicate reads;
- avoidable serial reads;
- render/update loops;
- unnecessarily recreated subscriptions;
- large-client snapshot bottlenecks.

Do not redesign caching architecture without a demonstrated problem and measured improvement.

### P2 — Dead migration assumptions

Search for stale assumptions such as:

- Firebase terminology;
- Firestore lock semantics;
- demo user/persona concepts;
- reset demo behavior;
- dual-backend comments/config;
- stale migration/cutover wording that incorrectly suggests Firebase fallback still exists.

Documentation history may mention Firebase removal as historical context; runtime architecture must not depend on it.

## 5. Static boundary checks

Confirm source still enforces these intentions:

- `App.tsx` mounts Supabase directly;
- package dependencies contain Supabase and no Firebase;
- no Firebase runtime files/imports;
- Booking writes use trusted RPCs;
- stock mutation uses `record_stock_movement`;
- Task lifecycle uses trusted Task RPCs;
- Maintenance lifecycle uses trusted Maintenance RPCs;
- no direct canonical Task/Maintenance/stock mutation appears in browser paths;
- no persona/reset runtime actions exist.

## 6. Required local validation

Run from exact audit head:

```bash
bun install
bun run lint
bun test
bun run build
```

If package installation changes `bun.lock`, commit the generated lockfile.

Never edit the lockfile manually.

## 7. Database verification

For any database change:

- add a migration;
- run targeted success and rejection cases;
- validate RLS under realistic authenticated identities;
- validate rollback/atomicity where relevant;
- run Supabase Security Advisor;
- inspect migration diff for accidental grants/policy broadening.

Do not test authorization only as a privileged admin/service role.

## 8. Regression test policy

For every real bug fixed:

1. reproduce it first;
2. add the narrowest useful regression test where practical;
3. confirm the test fails on the pre-fix state or otherwise clearly demonstrates the defect;
4. fix the defect without broadening scope;
5. run the relevant targeted tests;
6. run full lint/test/build before final report.

Do not weaken tests to match broken behavior.

## 9. Severity guidance

- **P0**: data exposure, unauthorized mutation, cross-tenant leak, canonical financial/booking/stock corruption, bypass of integrity constraint.
- **P1**: broken core workflow, stale authorization state, lost updates, lifecycle mismatch, subscription leak with user-visible/correctness impact.
- **P2**: measurable performance issue, non-critical stale UI, dead architecture residue causing maintenance risk.
- **P3**: cosmetic or cleanup-only findings; generally document rather than modify during hardening.

## 10. Expected final report

Final report should include:

- starting `main` SHA;
- audit branch;
- final SHA;
- findings grouped P0/P1/P2/P3;
- for each fixed finding: reproduction, root cause, narrow fix, regression coverage;
- exact commands run and results;
- Supabase advisor result;
- any validation that could not be executed;
- remaining known risks;
- explicit statement: **not merged / not deployed** unless separately authorized.

Avoid vague statements such as "looks good". Report what was actually executed and proven.

## 11. Stop conditions

Stop and report instead of improvising if a proposed fix would require:

- weakening an integrity/security boundary;
- changing the fundamental Organization/Location/Booking model;
- introducing a second backend;
- broad schema redesign;
- a product decision not inferable from current UI/domain behavior.

For normal implementation defects, do not stop for unnecessary clarification: make the narrowest safe fix and document it.
