# LOM — Data Presentation Integrity Audit — Phase 1

## 1. Starting point

- Repository: `chuotbeo8x/lom-the18thplace`
- Exact starting `main`: `cfe378949cbc0b0e325801531f89eed0b24c103c`
- Branch: `codex/data-presentation-integrity-phase1`
- Phase scope: session, Organization, Person/membership identity, roles, Location access/current Location, hydration, account switching, revocation, Realtime lifecycle, loading/error/no-access presentation.
- Explicitly not audited in this phase: Booking/Calendar/Task/Maintenance/Inventory domain correctness.
- No deploy and no merge were performed.

## 2. Session / hydration architecture traced

Canonical startup path:

`Supabase Auth session user.id` → `claim_membership_invitation()` (if a pending server-side invitation exists) → active `organization_memberships.user_id = Auth user.id` → exact `membership.person_id` → exact Organization → membership Location assignments → RLS-scoped Location/data readers → `SupabaseAppProvider` → AppContext → displayed workspace.

Important observations:

- `src/services/supabaseAuthService.ts` obtains the current Supabase session and exposes `session.user`; auth transitions come from `onAuthStateChange`.
- `src/services/supabaseBootstrapService.ts` resolves the active membership with `.eq('user_id', user.id).eq('status', 'active')`. UI identity is not selected by matching an email.
- Pending invitation claiming intentionally compares the authenticated Auth account email inside trusted database logic, then writes the membership for `auth.uid()` and the invitation's canonical `person_id`. The later staff-provisioning identity-preservation trigger prevents an established non-null Person link from being rebound to a different Person.
- `createBootstrapRefresh` uses a generation token. A newer refresh/auth transition invalidates older pending results and errors, so an old user/scope snapshot cannot commit after a newer one.
- On Auth user change or sign-out the provider immediately clears `data` and `currentLocationId` before scheduling the next bootstrap.
- A bootstrap/query failure clears the previous successful data and enters the explicit error gate; it does not convert failure into an empty operational dataset.

## 3. Organization scoping traced

- Active Organization is sourced from the resolved active membership's `organization_id`.
- Canonical readers pass that Organization ID explicitly (`locations.eq('organization_id', organizationId)` and equivalent repository/service scoping).
- Hosted `organizations` and `organization_memberships` have RLS enabled.
- Hosted `organizations_select` requires `private.is_org_member(organizations.id)`.
- Hosted `memberships_select` requires `private.is_org_member(organization_memberships.organization_id)`.
- `private.is_org_member` requires `auth.uid()` to match an active membership in the target Organization.
- The current application has no Organization-switching UI. If a user has multiple active Organization memberships, bootstrap deterministically uses the earliest active membership; no mixed-Organization query path was identified. Current hosted data has zero users with multiple active Organization memberships.
- Realtime refresh is keyed to the selected bootstrap Organization and every refresh re-queries that Organization. RLS remains the event authorization boundary.

Assessment: no reproduced cross-Organization presentation or authorization defect in Phase 1.

## 4. Location scoping traced

Canonical Location path:

`membership roles + membership_locations` → `private.can_access_location(location_id)` → `locations_select` RLS → `SupabaseLocationReader.getAll(organizationId)` → provider `data.locations` → Location selector/workspace.

Hosted authorization predicates:

- Owner/Admin: `private.is_org_admin(organization_id)` / organization-wide Location access.
- Non-admin: active membership plus an exact `membership_locations(membership_id, location_id)` assignment.
- `membership_locations_select` itself only exposes assignment rows whose Location passes `private.can_access_location`.
- `membership_locations.location_id` has an FK to `locations(id) ON DELETE CASCADE`; a deleted Location therefore cannot leave a dangling selected assignment row.
- `membership_locations` has primary key `(membership_id, location_id)`.

The frontend permission helper is advisory/presentation-only; database RLS/trusted functions remain authoritative.

## 5. Person ↔ membership identity assessment

VERIFIED by code path + hosted schema/function inspection:

- Auth identity is `user.id`.
- Membership resolution is exact `organization_memberships.user_id = user.id` and `status='active'`.
- Current Person resolution is exact `people.id = membership.person_id`.
- Hosted data currently contains:
  - 2 active memberships;
  - 2 People;
  - 0 active memberships without Person;
  - 0 dangling Person links;
  - 0 cross-Organization Person links;
  - 0 cross-Organization Location assignments.
- Hosted `organization_memberships` has `UNIQUE (organization_id, user_id)`, Auth-user FK, Person FK, role/status checks, plus the direct-provisioning partial unique Person index.

Direct staff-account provisioning was inspected on the hosted project:

- Edge Function `staff-accounts` is ACTIVE.
- Its gateway JWT verifier is intentionally disabled, but the handler requires a bearer token and validates it with Supabase Auth `getUser(token)` before parsing/executing the operation.
- The server sets the verified actor as transaction-local `auth.uid()` and calls private authorization helpers.
- `prepare_staff_account`/`finish_staff_account`, the active-Person unique index, and `memberships_preserve_person` trigger are installed hosted.
- Provisioning writes the exact Person, exact Auth user, membership roles, and membership Location assignments atomically on the database side before unbanning a newly created Auth account.

No provisioning change was made.

## 6. Current Location lifecycle

- `currentLocationId` is in-memory provider state; no LocalStorage/sessionStorage persistence was found.
- Login/account change/sign-out clears it immediately.
- Every successful refresh keeps the current Location only when the refreshed RLS-scoped `data.locations` still contains that ID; otherwise it resets to `null`.
- App content is keyed by `currentLocationId`, preventing a previous Location workspace subtree from remaining mounted after Location change.
- Account/scope changes also remount the AppContext subtree via a key containing user ID, membership ID, roles and assigned Location IDs.
- Location status (`active` / `maintenance` / `inactive`) is an operational lifecycle status in the current product, not an authorization boundary; inactive Locations remain intentionally visible to authorized users. No speculative access rule was added for Location status.

## 7. Realtime lifecycle assessment

VERIFIED by code review + existing/new component regression coverage:

- One Organization-scoped operational channel is created while provider state is ready.
- A burst of Realtime events is debounced into one bootstrap refresh.
- Channel cleanup calls `removeChannel` on account/Organization teardown and unmount.
- Ordinary data refreshes retain one channel instead of accumulating listeners.
- Scheduled refresh work is cancelled on cleanup.
- Stale async bootstrap callbacks cannot commit after auth change/unmount because `createBootstrapRefresh` invalidates generations.
- Membership authorization is separately revalidated on focus and every 30 seconds while the tab is visible because RLS may suppress the event that revoked access.
- Hidden tabs skip periodic membership reads and revalidate on visibility return.

No Realtime subscription leak or stale-scope write was reproduced.

## 8. Loading / error / no-access transitions

Existing application states are correctly separated for:

- loading;
- signed out;
- authenticated bootstrap pending;
- needs first Organization;
- no active membership/access;
- query/bootstrap error;
- ready.

One Phase 1 presentation gap was confirmed for an active non-admin membership after its last Location assignment is removed. See F1.

## 9. Findings

| ID | Severity | Classification | Evidence | Finding |
| --- | --- | --- | --- | --- |
| F1 | P2 | Presentation defect | REPRODUCED by provider-state regression; backend authorization VERIFIED BY DATABASE/RLS INSPECTION | An active restricted staff membership whose last authorized Location assignment is removed refreshes to a valid RLS-scoped snapshot with `locations=[]`. Before this phase the normal AppShell/domain UI interpreted that as legitimate empty operational data (`0 locations`) instead of distinguishing “authenticated but no authorized Location”. No unauthorized row was exposed. |

Totals: **P0 = 0, P1 = 0, P2 = 1 confirmed/fixed**.

### F1 root cause

The provider correctly revalidated membership assignment changes and correctly cleared an invalid `currentLocationId`, but the application had no derived presentation state between `ready` and operational UI for a restricted user whose canonical RLS-visible Location set became empty.

### F1 fix

- Added `getLocationPresentationScope()` based on the already RLS-scoped Location snapshot.
- Owner/Admin remain Organization-wide even when the Organization has not created its first Location.
- Non-admin users with at least one backend-visible Location render the normal workspace.
- Non-admin users with zero backend-visible Locations render a dedicated “not assigned to a Location” access state instead of operational empty data.
- The Supabase provider remains mounted in this state, deliberately preserving the existing Realtime/focus/periodic membership revalidation so a subsequently added assignment can recover without inventing background infrastructure.
- No RLS, grant, trusted RPC, canonical schema, staff provisioning, or domain lifecycle was weakened/changed.

## 10. Regression coverage

Added/expanded:

- `src/__tests__/locationPresentationScope.test.ts`
  - Owner/Admin with zero Locations remains Organization scope;
  - restricted staff with authorized Location(s) is assigned scope;
  - restricted staff with zero backend-visible Locations is explicit no-Location scope.
- `src/__tests__/providerLifecycle.test.tsx`
  - existing User A → User B stale-data clearing retained;
  - existing Realtime burst/one-channel behavior retained;
  - existing membership revocation clearing retained;
  - new last-Location-assignment revocation case verifies selected Location clears and derived scope becomes `none`;
  - new failed refresh after a previously successful snapshot verifies old data is removed and an error state is shown;
  - existing hidden-tab revalidation and unmount teardown retained.

Existing `authorizationRefresh.test.ts` continues to cover non-admin explicit Location permission, Owner/Admin cross-Location behavior, and stale/out-of-order bootstrap suppression.

Existing database/staff-account regression suites remain the canonical Postgres/Auth boundary coverage and were not weakened.

## 11. Hosted Supabase verification

Project: `nuqvsubteppsopuubgza` (`ACTIVE_HEALTHY`, Singapore).

Read-only/non-destructive verification performed:

- core Phase 1 tables all have RLS enabled: `organizations`, `organization_memberships`, `membership_locations`, `people`, `locations`;
- inspected current policies and private predicates `is_org_member`, `is_org_admin`, `can_access_location`, `has_location_role`;
- inspected membership/Location FKs and uniqueness constraints;
- inspected hosted aggregate identity/link integrity without exposing user-identifying values;
- inspected remote migration history through the staff-account provisioning migration;
- inspected hosted `claim_membership_invitation`, `save_person_profile`, `set_person_access`, and direct-provisioning helper functions;
- inspected the deployed `staff-accounts` Edge Function authentication/execution boundary;
- Supabase Security Advisor: no Phase 1 RLS/policy finding; one unrelated project-level warning that leaked-password protection is disabled;
- Supabase Performance Advisor: three unrelated unused-index informational findings on Booking/Maintenance/Task indexes; no Phase 1 remediation performed.

A transaction-scoped attempt to simulate a restricted hosted identity and rollback all changes was not completed: the first attempt was rejected on temporary-table privileges, and the follow-up mutation-shaped SQL was blocked by the tool safety layer. No persistent fixture/change was left by that attempt. Dynamic hosted restricted-staff evidence is therefore recorded as an evidence gap rather than inferred.

## 12. Security-boundary assessment

- No P0 authorization defect reproduced.
- Location RLS uses active membership plus exact assignment for non-admin users.
- Organization queries are explicitly scoped and additionally RLS restricted.
- UI/client filtering is not being substituted for backend authorization by the F1 fix: `data.locations` remains the RLS-authorized canonical snapshot and the new helper only classifies how that already-authorized result should be presented.
- Query failure does not preserve prior data as current.
- Person profile status and authenticated membership access remain intentionally distinct per `SUPABASE_DATA_INTEGRITY.md`; this phase did not invent a rule that `Person.status='inactive'` automatically revokes an Auth membership.

## 13. Remaining evidence gaps

- No destructive/disposable hosted staff fixture was created in this pass; live restricted-staff RLS behavior relies on inspected policies/functions plus repository Postgres regression coverage.
- Browser UAT with two simultaneously logged-in real accounts was not run in this pass. Provider/component regressions cover the state transitions; prior hosted account/provisioning evidence remains available in repository audit artifacts.
- Organization switching is not currently a product UI capability, so no Organization-switch UI test applies. Multi-membership mixing was code-reviewed and current hosted data has no multi-active-Organization user.
- Location selection is intentionally not persisted, so “invalid persisted Location ID” does not apply to the current implementation; refresh safely returns to all authorized Locations.

## 14. Validation results

Pre-PR evidence:

- Hosted project status: PASS / ACTIVE_HEALTHY.
- Core RLS/policy inspection: PASS.
- Hosted identity/link consistency read-only checks: PASS.
- Direct staff provisioning deployment/boundary inspection: PASS.
- Security Advisor: PASS for Phase 1 scope; unrelated leaked-password-protection warning noted, not changed in this audit.
- Performance Advisor: no Phase 1 issue; unrelated unused-index INFO findings noted.

Repository normal gates (`bun install`, lint, Bun tests, Vitest, native PostgreSQL/concurrency, dependency audit, build) are executed by the repository CI on the Draft PR. Final CI status is recorded in the PR/final audit handoff after the exact PR head completes.

## 15. SHA checkpoints

- Starting main: `cfe378949cbc0b0e325801531f89eed0b24c103c`
- Phase 1 implementation/test SHA: `2fd1d914e70bb994d8e322e9818e4fafbd71b2a5`
- Report commit/head: see Draft PR head (report is intentionally a separate documentation commit after the implementation checkpoint).

## 16. CI status

Draft PR CI: **PENDING at initial report creation**. The branch must not be merged or deployed. Final handoff must use the exact Draft PR head CI result.

## Final assessment

**PASS WITH ONE P2 FIX, HOSTED DYNAMIC RESTRICTED-STAFF EVIDENCE GAP.**

The Phase 1 canonical path is internally consistent: Auth user → active membership → exact Person/Organization → RLS-authorized Locations → provider state → presentation. The confirmed no-Location empty-state ambiguity was fixed without changing authorization or domain architecture. Phase 2 was not started.
