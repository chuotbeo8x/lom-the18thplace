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

### Supabase plan

Organization: `The 18th Place`

Observed plan: **Free / tier_free**

This changes the production-readiness interpretation:

- Supabase leaked-password protection is available only on Pro and above.
- Automatic daily database backups are provided on Pro, Team and Enterprise projects; Free projects should maintain their own off-site database exports.
- PITR is an add-on for Pro, Team and Enterprise and is not available on the current Free tier.

Therefore the two security/DR open items below cannot be closed merely by an application-code change on the current plan.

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

Status: **BLOCKED BY CURRENT FREE PLAN**

Supabase Auth leaked-password protection is currently disabled.

Supabase documents leaked-password protection as a Pro Plan and above feature. The current organization is Free, so this cannot be enabled on the present tier.

Before distributing long-lived real staff credentials, choose one of these explicit dispositions:

- upgrade the Supabase organization/project to a tier that supports leaked-password protection and enable it in Auth settings; or
- document acceptance of this limitation for a constrained pilot and compensate with generated strong temporary passwords, mandatory password-handling guidance, and tightly scoped accounts.

Do not mark this item PASS while the advisor still reports it disabled.

Reference:
https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection

This is an Auth/project-tier limitation, not an application code defect.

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

Both Vercel grouped runtime errors and raw runtime-log access through the connected tool returned HTTP 403 for the LOM project.

Further scope verification showed the connected Vercel account can currently list team `budgo` but only exposes the `fundhub` project; `lom-the18thplace` is not visible through this OAuth scope.

Status: **NOT PROVEN — CONNECTOR SCOPE BLOCKER**

This is a connector/project-access limitation, not evidence of a LOM runtime failure.

Before broad rollout either restore sufficient Vercel project/observability access for LOM or formally use another production error-monitoring path.

## Frontend deployment readiness

GitHub's Vercel integration for PR #33 reported the LOM deployment as **Ignored / Skipped Deployment** rather than producing a new frontend deployment for the acceptance branch.

The connected Vercel OAuth scope cannot currently inspect the LOM project directly.

Status: **NOT PROVEN FOR MERGED MAIN**

Before beginning the real-staff pilot:

- identify the exact deployed LOM URL;
- verify that the deployment is built from the intended merged `main` SHA;
- verify it points to the intended Supabase project;
- perform one owner login smoke check and one restricted-role smoke check on that deployed frontend;
- do not run the pilot against an older frontend merely because hosted backend acceptance passed.

No deployment was forced during this readiness gate.

## Backup / restore

Status: **BLOCKED BY CURRENT FREE PLAN FOR MANAGED BACKUPS**

The organization is currently on Supabase Free.

Supabase documents:

- automatic daily backups for Pro, Team and Enterprise projects;
- 7 days of daily backup retention on Pro, 14 on Team, up to 30 on Enterprise;
- PITR as a paid add-on for Pro/Team/Enterprise;
- Free projects should regularly export the database using `supabase db dump` / `pg_dump` and maintain off-site backups.

Accordingly, broad real-staff rollout must not assume that the current project has managed recoverable daily backups.

Before broad rollout, satisfy one of these paths:

**Preferred managed path**
- move to an appropriate paid tier;
- verify automatic backup retention in Database → Backups;
- enable PITR only if the operational RPO justifies its additional cost;
- perform at least one restore exercise against a safe non-production target.

**Free-tier compensating path**
- establish a documented recurring database export;
- store copies off-site, encrypted and access-controlled;
- define retention;
- test restoration into a separate safe database/project;
- remember that database backups do not restore deleted Storage objects themselves.

Do not run a destructive restore against the production project as a readiness test.

Reference:
https://supabase.com/docs/guides/platform/backups

## Pilot safety boundary while Free

A controlled pilot may proceed only if its operational risk is explicitly bounded.

For a pilot on the current Free tier:

- keep the cohort small;
- avoid making LOM the only copy of business-critical information until backup is solved;
- use generated strong temporary passwords and distribute them privately;
- revoke access immediately for staff leaving the pilot;
- keep a fallback operational record/process for critical bookings and incidents;
- do not call the system fully production-ready.

Broad rollout remains blocked until backup posture is solved and the password-protection limitation has an explicit accepted disposition.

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

- leaked-password protection is enabled **or the tier limitation is explicitly accepted with documented compensating controls**;
- backup/restore posture is implemented, verified and documented;
- no acceptance synthetic residue remains;
- no unresolved P0/P1 readiness defect exists;
- required staff identities can be provisioned/revoked safely;
- real-staff pilot completes without a blocking workflow defect;
- any pilot P1 defect is fixed and regression-tested;
- remaining UX/P2 items have explicit disposition.

## Current verdict

**FUNCTIONAL ACCEPTANCE: PASS**

**CONTROLLED PILOT READINESS: PASS WITH GUARDRAILS**

**BROAD PRODUCTION READINESS: NOT YET PASS**

Blocking/open items:

1. Current Supabase tier is Free; leaked-password protection cannot be enabled on this tier.
2. Current Supabase tier does not provide managed automatic daily backups/PITR; implement off-site backup or upgrade tier before broad rollout.
3. The exact LOM frontend deployment for merged main is not yet proven; GitHub/Vercel reports skipped deployment and the connected Vercel scope cannot inspect the project.
4. Vercel production runtime observability is inaccessible through the connected scope; establish an observable path.
5. Remove the disabled acceptance bootstrap Edge Function when a supported deletion path is available and it is no longer needed.
6. Complete controlled real-staff pilot and remediate only reproduced operational defects.

No product-code change is justified by the evidence collected in this readiness gate so far.

## Post-gate hardening updates (Vercel & Accounting)

- Added `vercel.json` enforcing SPA rewrites alongside `Content-Security-Policy: frame-ancestors 'none'`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`.
- Pinned production build CSP `connect-src` in `vite.config.ts` to the configured `VITE_SUPABASE_URL` origin (omitting `*.supabase.co` wildcards whenever `VITE_SUPABASE_URL` is provided at build time) and `VITE_SENTRY_DSN` origin when configured.
- Hardened `booking_payments` ledger, `staff-accounts` Auth session ban/password controls, operational state guards, and error scrubbing (`errorReporting.ts` redacts JWTs/Bearer tokens/tags/transactions).
