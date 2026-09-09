# LOM — Data Presentation Integrity Audit — Phase 1

## 1. Starting point

- Repository: `chuotbeo8x/lom-the18thplace`
- Exact starting `main`: `cfe378949cbc0b0e325801531f89eed0b24c103c`
- Branch: `codex/data-presentation-integrity-phase1`
- Draft PR: #11
- Scope: authentication/session, Organization membership, Person ↔ membership identity, roles, Location access/current Location, hydration/session restore, account switching, revocation, Realtime lifecycle, loading/error/no-access presentation and stale-state prevention.
- Explicitly excluded: Booking/Calendar/Task/Maintenance/Inventory domain-data correctness, responsive redesign, deploy and merge.

## 2. Session / hydration architecture traced

Canonical startup path:

`Supabase Auth session user.id` → pending invitation claim if applicable → active `organization_memberships.user_id = Auth user.id` → exact `membership.person_id` → exact Organization → membership Location assignments → RLS-scoped Location/data readers → `SupabaseAppProvider` → AppContext → displayed workspace.

Verified behavior:

- `src/services/supabaseAuthService.ts` gets the Supabase session and exposes the Auth user; transitions are driven by `onAuthStateChange`.
- `src/services/supabaseBootstrapService.ts` resolves membership with exact `user_id = user.id` plus `status='active'`. UI identity is not selected by matching an email.
- Person resolution is exact `people.id = membership.person_id`.
- Pending invitation claiming compares email only inside trusted database logic for the already-authenticated `auth.uid()`, then links that Auth identity to the invitation's canonical Person. It is not a browser-side email identity inference.
- `createBootstrapRefresh` uses generation invalidation, so older pending results/errors cannot publish after a newer auth/scope transition.
- On Auth-user change or sign-out, provider state and `currentLocationId` are cleared before the next bootstrap can publish.
- A failed bootstrap clears the prior successful snapshot and enters an explicit error gate; failure is not presented as empty canonical data.

## 3. Organization scoping traced

- Active Organization comes from the resolved active membership's `organization_id`.
- Canonical readers additionally receive that Organization ID explicitly.
- Hosted `organizations` and `organization_memberships` have RLS enabled.
- Hosted `organizations_select` requires `private.is_org_member(organizations.id)`.
- Hosted `memberships_select` requires `private.is_org_member(organization_memberships.organization_id)`.
- `private.is_org_member` requires `auth.uid()` to match an active membership in the target Organization.
- The current product has no Organization-switching UI. If multiple active memberships existed, bootstrap currently selects the earliest active membership rather than mixing datasets. Hosted data currently has zero users with multiple active Organization memberships.
- Realtime refreshes remain keyed to the bootstrap Organization and every refresh re-runs canonical scoped queries.

Assessment: no reproduced cross-Organization presentation or authorization defect in Phase 1.

## 4. Location scoping traced

Canonical Location path:

`membership roles + membership_locations` → `private.can_access_location(location_id)` → `locations_select` RLS → `SupabaseLocationReader.getAll(organizationId)` → provider `data.locations` → Location selector/workspace.

Hosted authorization behavior:

- Owner/Admin receive Organization-wide Location access through `private.is_org_admin`.
- Non-admin access requires an active membership plus an exact `membership_locations(membership_id, location_id)` assignment.
- `membership_locations_select` only exposes assignment rows whose Location passes `private.can_access_location`.
- `membership_locations.location_id` references `locations(id) ON DELETE CASCADE`; a deleted Location cannot leave a dangling assignment.
- `membership_locations` primary key is `(membership_id, location_id)`.

Repository database regression coverage independently verifies that staff cannot read unassigned Locations and that Organizations/assigned Locations remain isolated.

The frontend permission helper remains presentation/advisory only. RLS/trusted database functions are still authoritative.

## 5. Person ↔ membership identity assessment

VERIFIED by code path, repository integration tests, and hosted schema/function inspection:

- Auth identity: Supabase `user.id`.
- Membership: exact `organization_memberships.user_id = user.id`, active only.
- Person: exact `people.id = membership.person_id`.
- Hosted aggregate integrity at audit time:
  - 2 active memberships;
  - 2 People;
  - 0 active memberships without Person;
  - 0 dangling Person links;
  - 0 cross-Organization Person links;
  - 0 cross-Organization Location assignments;
  - 0 users with multiple active Organization memberships.
- Hosted membership constraints include `UNIQUE (organization_id, user_id)`, Auth-user FK, Person FK, role/status checks, and the direct-provisioning active-Person uniqueness protection.

Direct staff-account provisioning was specifically checked:

- Hosted Edge Function `staff-accounts` is ACTIVE.
- Although gateway JWT verification is disabled for this function, the handler itself requires a bearer token and verifies it with Supabase Auth `getUser(token)` before processing the operation.
- The verified actor is passed into the trusted database authorization boundary; browser-provided actor identity is not authoritative.
- Hosted `prepare_staff_account` / `finish_staff_account`, active-Person uniqueness, and `memberships_preserve_person` identity-preservation trigger are installed.
- Repository database tests verify exact Person/Auth membership linkage, exact roles/Location assignment, scoped staff RLS, reactivation without identity change, and prevention of later invitation rebinding.

No staff-account provisioning behavior was changed.

## 6. Current Location lifecycle

- `currentLocationId` is in-memory provider state. No LocalStorage/sessionStorage persistence of the selected Location was found.
- Login/account change/sign-out clears it.
- Successful refresh keeps the selected Location only if the refreshed RLS-visible `data.locations` still contains that ID; otherwise it resets to `null`.
- Operational content is keyed by `currentLocationId`, preventing the previous Location subtree from surviving a switch.
- AppContext remount scope includes user, membership, roles and assigned Location IDs, so an authorization-scope change cannot continue using the prior child tree.
- Location lifecycle status (`active` / `maintenance` / `inactive`) is currently operational state rather than the authorization boundary. No speculative status-based RLS change was introduced.

## 7. Realtime lifecycle assessment

VERIFIED by code review and component regression tests:

- One Organization-scoped operational channel is mounted while provider data is ready.
- Event bursts are debounced into one bootstrap refresh.
- Ordinary refreshes retain one channel rather than accumulating subscriptions.
- Account/Organization teardown and unmount call `removeChannel` and cancel scheduled refresh work.
- Generation invalidation prevents stale async callbacks from writing an old user/scope snapshot into a new state.
- Authorization is separately revalidated on focus and periodically while the tab is visible because RLS can suppress the event that removes access.
- Hidden tabs skip periodic membership reads and revalidate on visibility return.

No duplicate subscription leak or stale-scope Realtime write was reproduced.

## 8. Loading, error and no-access transitions

The application distinguishes:

- auth/loading;
- signed out;
- authenticated bootstrap pending;
- authenticated but requiring first Organization bootstrap;
- no active membership/access;
- query/bootstrap error;
- ready.

One presentation ambiguity existed inside `ready`: active restricted staff with zero backend-authorized Locations was shown as an ordinary empty operational workspace. F1 fixes that distinction without changing backend authorization.

## 9. Findings classified P0/P1/P2

| ID | Severity | Classification | Evidence | Finding |
| --- | --- | --- | --- | --- |
| F1 | P2 | Presentation defect | VERIFIED BY INTEGRATION TEST; backend restriction VERIFIED BY DATABASE/RLS INSPECTION | After the last Location assignment is removed from an otherwise active restricted staff membership, canonical/RLS-scoped refresh correctly yields `locations=[]`, but the UI previously rendered that as normal empty operational data rather than “authenticated but no authorized Location”. No unauthorized row was exposed. |

Totals: **P0 = 0 / P1 = 0 / P2 = 1 confirmed and fixed**.

## 10. Root cause and fixes made

### F1 root cause

Provider authorization refresh already detected changed assignments and already cleared an invalid `currentLocationId`. The missing piece was a presentation state distinguishing a restricted active membership with an empty RLS-visible Location set from a legitimate Organization-wide empty workspace.

### F1 narrow fix

- Added `getLocationPresentationScope()` using the already RLS-scoped Location snapshot.
- Owner/Admin remain Organization-scoped even when the Organization has zero Locations, preserving first-Location creation behavior.
- Restricted users with backend-visible Locations render the normal workspace.
- Restricted users with zero backend-visible Locations render a dedicated no-Location-access state instead of operational empty data.
- The Supabase provider remains mounted in that state so existing Realtime/focus/periodic authorization revalidation can recover when a Location assignment is later added.
- No RLS, grant, trusted RPC, canonical schema, provisioning architecture, or domain lifecycle was changed.

## 11. Regression coverage

Added/expanded:

- `src/__tests__/locationPresentationScope.test.ts`
  - Owner/Admin with zero Locations remains Organization scope;
  - restricted staff with backend-visible Location(s) is assigned scope;
  - restricted staff with zero backend-visible Locations is explicit no-Location scope.
- `src/__tests__/providerLifecycle.test.tsx`
  - User A → User B old Organization clears immediately;
  - Realtime bursts use one channel and one debounced refresh;
  - membership revocation clears data and removes channel;
  - last-Location-assignment removal clears the selected Location and derives no-Location scope;
  - refresh failure after prior success removes the stale snapshot and presents an error;
  - hidden-tab revalidation and unmount cleanup remain covered.
- Existing `authorizationRefresh.test.ts` continues covering non-admin explicit Locations, Owner/Admin cross-Location access, and stale/out-of-order bootstrap suppression.
- Existing `databaseIntegrity.test.ts` continues covering Organization/Location RLS isolation, access revocation, exact staff provisioning relationships and scoped staff RLS.

Final CI evidence at validated implementation/test head: **160/160 Bun tests PASS and 160/160 Vitest tests PASS across 16 files**.

## 12. Hosted Supabase verification performed

Project: `nuqvsubteppsopuubgza` (`ACTIVE_HEALTHY`, Singapore).

Non-destructive/read-only inspection performed:

- RLS enabled on all Phase 1 core tables: `organizations`, `organization_memberships`, `membership_locations`, `people`, `locations`;
- inspected policies and private predicates `is_org_member`, `is_org_admin`, `can_access_location`, `has_location_role`;
- inspected membership/Location FK and uniqueness constraints;
- checked hosted aggregate Person/membership/Location link integrity without exposing identifying values;
- inspected remote migration history through staff-account provisioning;
- inspected hosted invitation claim, Person access/profile functions and staff provisioning private helpers;
- inspected deployed `staff-accounts` Edge Function authentication/execution boundary;
- Supabase Security Advisor: no Phase 1 RLS/policy finding; one unrelated project warning that leaked-password protection is disabled;
- Supabase Performance Advisor: three unrelated unused-index INFO findings in Booking/Maintenance/Task scope; intentionally not changed here.

A rollback-only live simulation of a newly restricted hosted identity was attempted but could not be completed: one attempt hit temporary-table privilege restrictions and the mutation-shaped follow-up was blocked by the SQL safety layer. No persistent fixture/change was left. Dynamic hosted restricted-staff simulation remains an evidence gap rather than being inferred as completed.

## 13. Security-boundary assessment

- No P0 authorization defect reproduced.
- Location RLS requires active membership plus exact assignment for non-admin users.
- Organization queries are explicitly Organization-scoped and additionally protected by RLS.
- F1 does not substitute client filtering for backend authorization: `data.locations` remains the canonical RLS-authorized snapshot; the helper only determines how that authorized result is presented.
- Query failure does not retain old data as current.
- Person profile lifecycle and authenticated membership access remain intentionally distinct according to the current data-integrity contract; this phase did not invent an automatic `Person.status='inactive'` → membership revocation rule.

## 14. Remaining evidence gaps

- No disposable hosted staff identity was created, so live restricted-staff RLS mutation/revocation behavior is supported by hosted policy/function inspection plus repository PostgreSQL integration tests rather than a new hosted fixture.
- Two-real-account browser UAT was not re-run in this pass; provider/component regression tests cover account-switch stale-state behavior. No browser-only defect was reproduced from code/integration evidence requiring a new fixture.
- Organization switching is not a current product UI capability; no Organization-switch UI case applies. Current hosted data has no user with multiple active Organization memberships.
- Selected Location is not persisted, so an “invalid persisted Location ID” scenario does not exist in the present implementation; a refresh safely derives selection from the current authorized set.

## 15. Validation results and SHA checkpoints

Validated implementation/test head: `615e4f31e19a932c38e8848767882fae6866ec00`.

GitHub Actions CI run #115 (`34413903380`) on the PR merge candidate for that head:

- Native PostgreSQL 17.10 / 27 migrations / concurrency audit: **PASS** (`NATIVE_AUDIT_PASS`, cleanup verified);
- `bun install`: **PASS**;
- TypeScript lint (`tsc --noEmit`): **PASS**;
- `bun test`: **160 passed / 0 failed / 416 assertions / 16 files**;
- Vitest (`vitest run`): **16 files passed / 160 tests passed**;
- `bun audit`: **PASS — no vulnerabilities found across 336 packages**;
- production build: **PASS — 1,757 modules transformed**.

Non-blocking existing warnings observed: React test renderer deprecation, Vite native-config compatibility/deprecation warnings, and a build chunk-size warning. None was introduced as a Phase 1 correctness defect and no unrelated refactor was performed.

SHA checkpoints:

- starting main: `cfe378949cbc0b0e325801531f89eed0b24c103c`;
- implementation/test checkpoint: `2fd1d914e70bb994d8e322e9818e4fafbd71b2a5`;
- assertion-only test correction + final validated implementation/test SHA: `615e4f31e19a932c38e8848767882fae6866ec00`.

This report update is documentation-only and therefore necessarily creates a later branch SHA than the validated implementation SHA above. The exact terminal Draft PR head and its terminal CI status are recorded in PR #11 after this documentation commit is validated.

## 16. CI status

- CI run #115 on `615e4f31e19a932c38e8848767882fae6866ec00`: **SUCCESS**.
- A final CI run is required on this documentation-only report update before the Phase 1 handoff is considered terminal.
- Draft PR remains Draft; no merge/deploy performed.

## Final assessment

**PASS WITH ONE P2 FIX; NO P0/P1; ONE HOSTED DYNAMIC RESTRICTED-STAFF EVIDENCE GAP.**

The Phase 1 canonical path is consistent: Auth user → active membership → exact Person/Organization → RLS-authorized Locations → provider state → displayed scope. The confirmed no-Location empty-state ambiguity was fixed without changing authorization or domain architecture. Phase 2 was not started.
