# Staff account provisioning

Starting commit: `8de92e11369a68d0e46189817abd8c3273e49571`
Branch: `codex/admin-provision-staff-accounts`

## Implementation

People retains its existing modal. New profiles are profile-only unless **Cho phép đăng nhập** is selected. Direct provisioning takes login email, a 12–128 character temporary password, roles and location assignments. Editing an existing profile also offers a separate password-reset action. Existing passwords are never read or displayed. Password state is cleared on completion/close. Existing invitation-based edit/access behavior is retained.

`staff-accounts` is a Supabase Edge Function. It verifies the bearer token with Auth `getUser`, sets the verified actor's transaction-local `auth.uid()` context, and calls private PostgreSQL helpers over the server-only `SUPABASE_DB_URL`. Those helpers use existing `is_org_admin` and `caller_is_owner` authorization. The function uses the server-only `SUPABASE_SERVICE_ROLE_KEY` solely for Auth Admin operations. Neither secret is part of the Vite dependency graph or browser bundle. `supabase/config.toml` disables only the legacy gateway JWT verifier for this function; mandatory Auth `getUser(token)` verification in the handler supports current asymmetric signing keys. Missing/invalid tokens are rejected before parsing or executing the operation.

`private.prepare_staff_account` and `private.finish_staff_account` are SECURITY INVOKER, non-public-schema helpers with EXECUTE revoked from PUBLIC/anon/authenticated. They are called by the privileged database connection; no browser-callable provisioning RPC is introduced. Normal application reads and mutations remain under existing RLS/RPC rules.

The transaction locks membership/invitation tables and their location-assignment tables in SHARE ROW EXCLUSIVE mode across the bounded Auth request. This serializes access changes/claim/revocation while allowing reads. This intentionally favors correctness for infrequent staff-administration operations; membership writes may wait up to the 5-second lock timeout. Auth HTTP requests time out at 10 seconds; SQL statements at 15 seconds and idle transactions at 30 seconds.

Auth creates the user email-confirmed and initially banned. Profile, exact membership, roles, locations and revocation of that Person's pending invitations commit together. Only then does the function remove the new account's ban. Staff need no invitation or activation email. No first-login password change is imposed.

## Conflicts and recovery

- An active membership rejects provisioning; use reset for its existing identity.
- Inactive memberships reactivate using the same Person, user and membership IDs, with a newly assigned password. A separate platform-level Auth ban is not silently removed from a pre-existing user.
- An existing Auth email without the exact inactive Person membership is rejected. No account is taken over or merged based only on email.
- A Person/email or pending invitation belonging to another Person is rejected.
- Owner/Admin target roles, including inactive memberships, remain Owner-only.
- Password reset refuses self-reset and identities with other memberships, including inactive memberships in other organizations, because Auth credentials are global.
- A unique index prevents two active memberships for a Person. A narrow trigger prevents legacy invitation claiming from changing a non-null membership Person to another Person; same-Person claims remain supported.
- Auth and application PostgreSQL are not one distributed transaction. On an ambiguous commit or failed final unban, a newly created identity is retained and an explicit incomplete-provision error is shown. It is not automatically deleted, because the commit may have succeeded. A platform administrator must inspect Auth and the exact Person/membership before unbanning or removing an orphan. Do not blindly retry using a different email.
- Existing-account password changes can succeed even if later audit/commit acknowledgement fails; the UI reports failure rather than claiming success. Retrying reset with the intended password is safe and does not rebind membership.

Passwords are passed only to Auth Admin. Explicit whitelisting prevents credentials/arbitrary profile fields from entering SQL. No request, SDK exception or SQL exception is logged or returned verbatim. Activity contains fixed descriptions only.

## Files

- `src/components/views/PeopleView.tsx`: compact direct-login/password reset controls.
- `src/context/AppContextRuntime.tsx`, `src/context/SupabaseAppProvider.tsx`: new actions and refresh.
- `src/services/staffAccountService.ts`: Edge invocation and safe Vietnamese errors.
- `supabase/config.toml`: per-function gateway configuration; handler enforces authentication.
- `supabase/functions/staff-accounts/{index,handler,execute}.ts`: runtime, authenticated boundary, orchestration.
- `supabase/migrations/20260909141924_admin_provision_staff_accounts.sql`: private helpers, active-Person uniqueness, identity preservation trigger.
- `src/__tests__/staffAccountBoundary.test.ts`, `src/__tests__/databaseIntegrity.test.ts`: Auth boundary mocks and real PostgreSQL regression coverage.
- `scripts/staff-account-hosted-test.mjs`: opt-in real Auth/login/reset and RLS acceptance test with disposable fixtures.

## Validation

- Node TypeScript `tsc --noEmit`: PASS.
- Node Vitest: **139 tests passed**, 11 files; 24 new tests, including 13 real PostgreSQL/PGlite cases. Auth calls in unit tests are mocks, not real logins.
- Node Vite build: PASS; existing >500 kB chunk warning.
- Browser bundle scan: no service-role variable, DB connection variable or privileged creation implementation.
- `bun install`, `bun run lint`, `bun test`, `bun run test`, `bun run build`: attempted locally; unavailable (`bun: command not found`). Fresh PR CI results are reported with the final SHA. Cached Node dependencies are supplementary evidence, not a fresh lockfile install.
- Hosted preflight (read-only): 26 existing migrations; zero duplicate active memberships per Person. New migration was not applied.
- Hosted Security Advisor (existing deployed schema only): one existing WARN, leaked-password protection disabled. No Auth configuration changed. See [Supabase remediation](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). This is not an advisor pass on the uninstalled migration.
- `node scripts/staff-account-hosted-test.mjs`: **BLOCKED**, missing opt-in integration credentials and installed endpoint/migration. No test users or data were created. Real staff password authentication, actual Edge/Postgres.js runtime and post-DDL hosted advisor remain acceptance gates. The script supplies regression coverage for these but no real-login PASS is claimed.
- No browser UI acceptance evidence is claimed.

The hosted test requires `LOM_STAFF_TEST_CONFIRM=disposable-fixtures`, `LOM_STAFF_TEST_URL`, `LOM_STAFF_TEST_PUBLISHABLE_KEY` and server-only `LOM_STAFF_TEST_SERVICE_ROLE_KEY`. It creates its own isolated organization/identities, verifies exact links, real password authentication, permitted-location RLS, staff denial and password reset, and cleans up known fixture IDs. It never applies migrations or deploys functions.

## Operational status

**Not deployed. Not merged.** Migration and Edge Function installation are a separate release action. This PR is a draft until the real Auth/Edge acceptance gate is run in an authorized integration environment. Do not describe unit mocks or the historical hosted audit as evidence that this new flow has passed hosted acceptance.

## Hardening update (2026-11)

Behaviour added after the original provisioning work:

- **Old sessions revoked on reset.** A reset deletes the identity's `auth.sessions` rows (refresh tokens cascade) inside the transaction, after writing `STAFF_PASSWORD_RESET` and before the Auth call. Already-issued access tokens remain valid until JWT expiry.
- **Temporary passwords must be replaced.** Provisioning and reset set `app_metadata.must_change_password = true`. `loadSupabaseBootstrap` returns `password_change_required` for such a session and the app shows only a change-password form (plus sign-out). The new `self_password` action changes the caller's own password and clears the flag with the service role; `app_metadata` is not user-writable, so the flag cannot be cleared without changing the password. The function first compares the new password with the stored bcrypt hash (read from `auth.users`; the password is never sent to SQL) and refuses the current temporary password with `staff_same_password`, because the admin update path does not check this. The admin update signs out every session, so the client signs in again with the new password. Weak passwords map to `staff_weak_password`. This is a UI gate: RLS does not inspect the flag.
- **Rate limit.** Every authenticated request consumes `private.consume_rate_limit(actor, 'staff-accounts', 10, 60)` (migration `20261106150000_staff_accounts_rate_limit.sql`) before parsing; over the limit returns `429 staff_rate_limited`. The counter is in the database so it holds across function instances; browser roles cannot read or call it.
- **CORS allow-list.** Set the function secret `STAFF_ACCOUNTS_ALLOWED_ORIGINS` (comma-separated, e.g. `https://lom.example.com`). Browser requests, preflight included, from other origins get `403 staff_origin_not_allowed`. Unset keeps `Access-Control-Allow-Origin: *` (bearer auth still required).

Deploy order: apply the migration, then deploy the function (until the migration exists the function skips rate limiting rather than failing), then set the allow-list secret, then run `scripts/staff-account-hosted-test.mjs`, which now also covers the forced self-change.
