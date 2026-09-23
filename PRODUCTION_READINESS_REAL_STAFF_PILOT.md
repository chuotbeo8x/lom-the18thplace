# LOM — Production Readiness & Real-Staff Pilot

Date: 2026-09-24

Repository: `chuotbeo8x/lom-the18thplace`

Starting main SHA: `e11835f38d580282ddf0d3165747772ee3fe9d3c`

Branch: `codex/production-readiness-real-staff-pilot`

## Context

PR #33 Full Product Functional Acceptance was merged into `main` after:

- Hosted UAT: 21/21 PASS
- Browser UAT: 11/11 PASS
- Role matrix: 10 roles × 6 viewports PASS
- Location switching/reload: PASS
- Zero-location revocation gate: PASS
- Responsive/off-canvas: PASS
- Logout: PASS
- CI on final acceptance HEAD: SUCCESS

No product behavior was changed to make the acceptance pass.

## Goal

Move LOM from “functionally verified” to “ready for controlled real-staff use” without reopening completed authorization/data/workflow audits or adding speculative product features.

This is a production-readiness and pilot gate, not a new functional implementation phase.

## Current readiness evidence

### Product behavior

Status: **PASS**

The merged full-product acceptance verifies current role-aware functional behavior across Owner/Admin/Location Manager/Reception/Housekeeping/Maintenance/Security/Accountant/Collaborator/Multi-role scenarios, including real browser login and hosted Supabase behavior.

### Supabase project health

Project: `nuqvsubteppsopuubgza` — The 18th Place Project

Observed status: **ACTIVE_HEALTHY**

Region: `ap-southeast-1`

PostgreSQL: 17.6

### Acceptance residue cleanup

Status: **COMPLETE**

The full-product acceptance left synthetic data in organization:

`uat-full-35725639992`

Before cleanup:

- 152 synthetic People
- 45 synthetic Locations
- 54 synthetic Spaces
- 24 synthetic Tasks
- 152 synthetic Bookings
- 151 `uat-full-*` Auth users

Safety checks before cleanup:

- 0 Storage objects owned by `uat-full-*` users
- 0 cross-organization memberships for `uat-full-*` users
- test sessions revoked before Auth-user deletion
- cleanup respected the real FK dependency graph; no forced schema changes

Post-cleanup verification:

- synthetic organization: 0
- synthetic Auth users: 0
- synthetic People: 0
- synthetic Locations: 0
- synthetic Spaces: 0
- synthetic Tasks: 0
- synthetic Bookings: 0

The existing bootstrap identity used by acceptance regression was intentionally not removed.

## Security readiness

### Supabase Security Advisor

Two warnings remain.

#### 1. `update_location_operational` SECURITY DEFINER

Status: **KNOWN / INTENTIONAL**

The function is callable by authenticated users and runs as SECURITY DEFINER. This warning predates the readiness gate and the authorization program already verified that the trusted boundary performs its own role/Location checks.

Do not “fix” this warning by weakening or bypassing the established trusted mutation boundary.

Reference:
https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable

#### 2. Leaked password protection disabled

Status: **ACTION BEFORE REAL-STAFF ROLLOUT**

Supabase Auth leaked-password protection is currently disabled.

Enable it before distributing long-lived real staff credentials.

Reference:
https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection

This is an Auth project setting, not an application code defect.

### Staff provisioning Edge Function

`staff-accounts` is ACTIVE.

Gateway `verify_jwt` is disabled intentionally because the function performs its own mandatory authentication:

- verifies the bearer JWT;
- extracts `sub` and `session_id`;
- validates UUID shape;
- confirms the exact session still exists in `auth.sessions`;
- executes privileged Auth Admin operations only after database-side authorization;
- never exposes the service-role secret to the Vite/browser graph.

Status: **ACCEPTABLE CUSTOM-AUTH BOUNDARY**

Do not enable/disable gateway verification mechanically without re-validating compatibility with the current asymmetric JWT flow.

### Acceptance bootstrap Edge Function

`auth-phase1-fixture-bootstrap` remains deployed and ACTIVE at the platform level, but its current body only returns HTTP 410 with `{"error":"disabled"}`.

No repository references to this function were found.

Status: **CLEANUP HYGIENE**

It is not currently an active provisioning path. Delete the deployment when a supported deletion path is available and the acceptance bootstrap strategy no longer depends on it.

## Secret exposure check

Status: **PASS**

Repository search found no browser/Vite service-role variable such as `VITE_SUPABASE_SERVICE_ROLE*`.

`SUPABASE_SERVICE_ROLE_KEY` appears only in the server-side `staff-accounts` Edge Function and documentation describing that server-only boundary.

## Performance Advisor

Three indexes are currently reported as unused:

- `bookings_location_start_idx`
- `maintenance_asset_idx`
- `tasks_asset_idx`

Status: **OBSERVE — DO NOT DROP YET**

The system is new and real production workload is not yet representative. Do not remove indexes solely because advisor statistics show zero use during synthetic acceptance traffic.

Re-evaluate after the real-staff pilot generates representative queries.

Reference:
https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index

## Logs / observability

Supabase unified logs query for event messages containing `error` in the current 24-hour window returned no matching events.

Status: **NO ERROR EVENTS OBSERVED IN QUERY WINDOW**

This is not a guarantee that no operational errors exist.

Vercel runtime-error access through the connected tool returned HTTP 403, so Vercel production runtime-error clusters are:

Status: **NOT PROVEN**

Do not convert this access limitation into a product PASS.

## Backup / restore

Current project backup/PITR configuration could not be authoritatively read through the connected project interface used in this gate.

Status: **NOT PROVEN**

Before broad real-staff rollout, verify in Supabase project settings:

- automated database backups are active;
- retention matches the operational requirement;
- PITR is enabled if the current plan supports/requires it;
- a restore procedure is documented;
- at least one restore exercise is performed against a safe non-production target before declaring disaster recovery ready.

## Real-staff pilot

Do not start by adding new modules.

Use a small real operational cohort first, preferably:

- 1 Location Manager
- 1 Reception user
- 1 Housekeeping user
- 1 Maintenance user
- optionally Security / Accountant when their real workflow is available

### Pilot rule

Staff should perform normal work. Do not coach them through each screen as a test script.

Capture friction such as:

- “I do not know where to tap.”
- “I cannot tell what needs attention now.”
- “This needs too many steps.”
- “I need information that is on another screen.”
- “I expected this status to update automatically.”
- “I cannot tell whether my action saved.”
- “This label does not match the words staff actually use.”

### Pilot observation areas

#### Reception

Observe:

- booking lookup;
- arrival readiness;
- check-in;
- guest changes;
- checkout;
- conflict/error handling.

#### Housekeeping

Observe:

- what work is visible at shift start;
- assignment clarity;
- checklist completion;
- room turnover;
- whether clean/dirty state is obvious.

#### Maintenance

Observe:

- incident reporting;
- severity recognition;
- assignment;
- start/resolve;
- critical-space impact;
- handoff/closure.

#### Location Manager

Observe:

- morning situational awareness;
- assignment/reassignment;
- exception handling;
- space/maintenance status;
- staff/location scope management.

### Pilot issue classification

For every real-staff finding classify it as exactly one of:

- Product defect — behavior contradicts canonical workflow/authorization/data.
- UX friction — correct behavior but unnecessarily difficult/confusing.
- Training/wording — system is correct but terminology or onboarding is unclear.
- Missing capability — real workflow requires something not currently supported.
- Operational policy gap — organization process is unclear; software should not guess it.

Only Product defect should automatically trigger immediate code remediation.

UX friction and missing capability should be prioritized by observed frequency and operational impact, not by hypothetical usefulness.

## Exit criteria

Production Readiness can be declared PASS when:

- leaked-password protection is enabled;
- backup/restore posture is verified and documented;
- no acceptance synthetic residue remains;
- no unresolved P0/P1 readiness defect exists;
- required staff identities can be provisioned/revoked safely;
- real-staff pilot completes without a blocking workflow defect;
- any pilot P1 defect is fixed and regression-tested;
- remaining UX/P2 items have explicit disposition.

## Current verdict

**FUNCTIONAL ACCEPTANCE: PASS**

**PRODUCTION READINESS: PASS WITH OPEN ITEMS**

Open items:

1. Enable Supabase leaked-password protection.
2. Verify backup/PITR/restore posture.
3. Obtain/enable sufficient Vercel runtime observability access, or document the chosen alternative.
4. Remove the disabled acceptance bootstrap Edge Function when a supported deletion path is available and it is no longer needed.
5. Run a controlled real-staff pilot before broad rollout.

No product-code change is justified by the evidence collected in this readiness gate so far.
