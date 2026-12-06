# Phase 4 Readiness Report — Ops, Security, PWA, Backup/Restore Drill & Hygiene

**Date:** 2026-12-06  
**Target Supabase Project:** `nuqvsubteppsopuubgza` (`PostgreSQL 17.11` remote; tested locally on `PostgreSQL 17.10` / `17.12`)  
**Repositories Inspected:** `chuotbeo8x/lom-the18thplace` (`main`), `chuotbeo8x/cms-the18thplace` (`main`, read-only audit)  
**Scope:** Execute Phase 4 of [TEST_PLAN_LOM.md](../TEST_PLAN_LOM.md) — verify production build security (`TC-SEC-01`, `TC-SEC-02`), live Vercel/Edge Function ops posture, automated PWA verification (`TC-PWA-01`), end-to-end encrypted Backup & Restore drill (`TC-OPS-01`), Supabase DB/Advisor hygiene, and regression checks across all **50** migrations.

---

## 1. Executive Summary & Phase 5 Pilot Go/No-Go Verdict

**Code & Database Readiness:** **PASS** — Current `main` passes every automated local, security, concurrency, PWA, and backup/restore gate across all 50 migrations with `0` P0 defects.

**Production Infrastructure Readiness (Go/No-Go for Remote Pilot/Go-Live):** **NO-GO UNTIL OWNER COMPLETES 4 P1 INFRASTRUCTURE ACTIONS** (no code blocker; all 4 are live Vercel / Edge Function / GitHub Actions settings outside repository code):
1. **Redeploy `lom-the18thplace` to Vercel from `main`** — live `https://lom-the18thplace.vercel.app` is currently serving a stale build (`last-modified: Thu, 26 Nov 2026`, old `#336633` theme color, no CSP `<meta>`, missing `vercel.json` headers/SPA rewrite, `/bookings` returning `404`).
2. **Fix & redeploy `cms-the18thplace` on Vercel** — live `https://cms-the18thplace.vercel.app` currently returns `HTTP/2 500`.
3. **Configure Edge Function CORS allow-lists on Supabase `nuqvsubteppsopuubgza`** — `STAFF_ACCOUNTS_ALLOWED_ORIGINS` (must include `https://lom-the18thplace.vercel.app`) and `PUBLIC_BOOKING_ALLOWED_ORIGINS` (must include `https://cms-the18thplace.vercel.app`) currently fail closed with `403`.
4. **Configure GitHub Actions backup secret/variable in `chuotbeo8x/lom-the18thplace`** — nightly workflow `.github/workflows/database-backup.yml` fails (`run 47590539381`) because `SUPABASE_DB_URL` secret and `BACKUP_AGE_RECIPIENT` variable are unset.

---

## 2. Live Deployment, Edge Function CORS & Backup CI Audit

| Surface / Endpoint | Observed Live Status | Expected Status (`main`) | Severity | Notes |
|---|---|---|---|---|
| `https://lom-the18thplace.vercel.app` | `HTTP/2 200`, `last-modified: Thu, 26 Nov 2026`, `theme-color: #336633`, `sw.js` (`1424B`), no CSP meta, missing `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `CSP frame-ancestors 'none'` | Current `main` build (`#4f39f6`, runtime CSP meta + all 6 `vercel.json` headers) | **P1** | GitHub deployment `6634282962` (`2026-09-24`) shows `Deployment was blocked`; live CDN still serves Nov 26 artifact. |
| `https://lom-the18thplace.vercel.app/bookings` | `HTTP/2 404 NOT_FOUND` (`x-vercel-error: NOT_FOUND`) | `200` SPA rewrite to `/index.html` (`vercel.json`) | **P1** | Deep links fail on refresh until current `vercel.json` is deployed. |
| `https://cms-the18thplace.vercel.app` | `HTTP/2 500` | `200` SSR storefront | **P1** | Likely missing Apphosting/Vercel env/secrets on deployed target; repo `cms-the18thplace` passes E2E locally (`5/5` unit tests, live LOM API E2E). |
| `OPTIONS .../functions/v1/staff-accounts` (`Origin: https://lom-the18thplace.vercel.app`) | `HTTP/2 403` | `204`/`200` CORS allowed | **P1** | Staff account provisioning/reset/self-password fails from live LOM origin until `STAFF_ACCOUNTS_ALLOWED_ORIGINS` includes `https://lom-the18thplace.vercel.app`. |
| `OPTIONS .../functions/v1/public-booking/*` (`Origin: https://cms-the18thplace.vercel.app`) | `HTTP/2 403` | `204`/`200` if browser calls direct | **P1** | Server-to-server Next.js calls work without `Origin`, but direct browser calls fail until `PUBLIC_BOOKING_ALLOWED_ORIGINS` includes live storefront origin(s). |
| GitHub Actions `Database backup` (`run 47590539381`, `2026-12-06T00:57:32Z`) | Failed in `scripts/db-backup.sh` line 17 (`SUPABASE_DB_URL is not set`) | Nightly encrypted `.dump.age` artifact | **P1** | Supabase Free plan has no managed backups/PITR; automated backup is currently down until secret/variable are added. |

---

## 3. Production Build Security (`TC-SEC-01` & `TC-SEC-02`)

Executed clean build on current `main` with `VITE_SUPABASE_URL=https://nuqvsubteppsopuubgza.supabase.co` and publishable key:
- **CSP Meta (`vite.config.ts`)**: Confirmed `dist/index.html` injects `<meta http-equiv="Content-Security-Policy" ...>` locking `connect-src` to `'self' https://nuqvsubteppsopuubgza.supabase.co wss://nuqvsubteppsopuubgza.supabase.co` and Sentry ingest fallback, with **no** `*.supabase.co` wildcard (`TC_SEC_01_DIST_ASSERTIONS_PASS`).
- **Bundle Secret Scan**: Scanned full `dist/` for `SERVICE_ROLE`, `SUPABASE_DB_URL`, `sb_secret_[A-Za-z0-9_-]{6,}`, `TURNSTILE_SECRET`, and `eyJhbGciOi` -> **0 real secret leaks** (`SECRET_SCAN_CLEAN_0_REAL_SECRETS`; the only `"sb_secret_"` literal is inside `@supabase/supabase-js`'s built-in client guard rejecting secret keys in browsers).
- **Vercel Config (`vercel.json`)**: Verified SPA rewrite `/(.*) -> /index.html` and all 6 security headers (`Content-Security-Policy: frame-ancestors 'none'`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`).
- **Sentry Privacy & Opt-In (`TC-SEC-02`)**: Verified `dist/index.html` does not statically preload `vendor-sentry` when `VITE_SENTRY_DSN` is unset (`0.04 kB` dynamic stub), and `bun test src/__tests__/errorReporting.test.ts src/__tests__/financeAndWave4Ui.test.tsx` passed **13/13** tests (`50 expect()` calls) verifying email, phone, JWT, Bearer token, and query-string scrubbing.

---

## 4. PWA Runtime Verification (`TC-PWA-01`)

Added [scripts/pwa-ops-audit.mjs](../../scripts/pwa-ops-audit.mjs) and ran headless Chromium against `vite preview` serving production `dist/` (`PWA_OPS_AUDIT_PASS`):
- **Static Endpoints & Validated PNG Binaries**: All 9 assets returned HTTP `200` (`/manifest.webmanifest`, `/manifest.json`, `/sw.js`, `/offline.html`, `/logo.svg`, `/pwa-192x192.png`, `/pwa-512x512.png`, `/apple-touch-icon.png`, `/favicon.png`), with PNG magic-byte validation (`89 50 4E 47`) and live Chromium `Image()` decode checks confirming exact dimensions (`192x192`, `512x512`, `180x180`, `64x64`).
- **Service Worker & Cache Isolation**:
  - `the18thplace-shell-v3` cached all 3 offline shell entries (`/offline.html`, `/manifest.webmanifest`, `/logo.svg`).
  - `the18thplace-assets-v1` cached 28 entries (immutable `/assets/*` bundles + verified icon assets).
  - Triggered live Supabase Auth sign-in probe (`400`) while `sw.js` controlled the document -> inspected all Cache Storage keys and confirmed **0** cached Supabase URLs (`/auth/`, `/rest/`, `/realtime/`, `/functions/`, `supabase.co`).
- **Offline Fallback & Recovery**: `context.setOffline(true)` navigated cleanly to `The 18th Place - Ngoại tuyến` (`Hiện không có kết nối mạng`); restoring online recovered the login screen with **0** uncaught `pageerror` exceptions.
- **P2 PWA Packaging Finding — Resolved**: Replaced the 4 previously corrupted UTF-8-damaged PNG files (`0xEF 0xBF 0xBD` header) by rewriting [scripts/generate-pwa-icons.js](../../scripts/generate-pwa-icons.js) to rasterize [public/logo.svg](../../public/logo.svg) via Chromium with safe maskable/iOS padding (`192x192`, `512x512`, `180x180`, `64x64`), synced both [public/manifest.webmanifest](../../public/manifest.webmanifest) and [public/manifest.json](../../public/manifest.json) with distinct `any` and `maskable` entries, and added `<link rel="icon" href="/favicon.png" ...>` + `<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />` in [index.html](../../index.html).

---

## 5. End-to-End Backup & Restore Drill (`TC-OPS-01`)

Executed an isolated local disaster-recovery drill using an ephemeral loopback `postgres:17` Docker container (`PostgreSQL 17.12` + exact `pg_dump 17.12`), `age 1.1.1`, and the production backup script [scripts/db-backup.sh](../../scripts/db-backup.sh):
- **Backup & Encryption**: Seeded 20 tables across `auth`, `public`, and `private` schemas (including bookings, `booking_payments`, `booking_vouchers`, `space_rate_rules`, inventory, maintenance, `public_booking_idempotency`, and `edge_rate_limits`). `scripts/db-backup.sh` completed cleanly (`Dump verified: 29 tables with data (400K)`), `.sha256` verified (`OK`), `age --decrypt` succeeded, and `pg_restore --list` listed all 29 table data entries.
- **Restore Path A (Scratch Full Restore per [docs/DATABASE_BACKUP.md](../DATABASE_BACKUP.md))**: Restored into fresh `lom_restore` (`--no-owner --no-privileges --exit-on-error`) -> **20/20** table row counts matched 100% (`DRILL_RESTORE_PATH_A_PASS`).
- **Restore Path B (Supabase DR `--data-only` + `session_replication_role=replica`)**: Applied all 50 migrations into fresh `lom_dr`, restored `public` + `private` and `auth.users` + `auth.identities`, verified **20/20** table row counts matched 100%, verified overlapping `create_booking_with_spaces` still raises SQLSTATE `23P01` (GiST exclusion intact), and verified `quote_booking_pricing` returns exact authoritative totals (`DRILL_RESTORE_PATH_B_PASS`, `BACKUP_DRILL_PASS`).
- Cleaned up container `lom-drill-pg17` and temp drill directory completely (`DRILL_CLEANUP_VERIFIED`).

---

## 6. Database Hygiene, Migration Sync & Advisor Disposition

### 6.1. Migration Sync & 3 Missing FK Covering Indexes (Applied `#50`)
- Supabase Performance Advisor (`get_advisors type=performance`) initially reported **3** `unindexed_foreign_keys` lints:
  - `private.public_booking_idempotency (booking_id)`
  - `private.public_booking_idempotency (location_id)`
  - `public.booking_payments (recorded_by_person_id)`
- Applied migration #50 (`20261206035415_add_missing_fk_covering_indexes`; local replay file [20261206150000_add_missing_fk_covering_indexes.sql](../../supabase/migrations/20261206150000_add_missing_fk_covering_indexes.sql)) adding all 3 indexes (`public_booking_idempotency_booking_idx`, `public_booking_idempotency_location_idx`, `booking_payments_recorded_by_person_idx`).
- **Re-check Performance Advisor**: `unindexed_foreign_keys` reduced **3 → 0**. (The 25 `unused_index` INFO notices are expected on a pre-production database with minimal runtime queries.)
- Updated [supabase/migrations/REMOTE_HISTORY.md](../../supabase/migrations/REMOTE_HISTORY.md) to document all **50** applied migrations in exact order (#1–#50, including remote-to-local filename mappings).

### 6.2. Security Advisor Disposition (`get_advisors type=security`)
| Advisor Lint | Count | Risk Assessment & Disposition |
|---|---:|---|
| `rls_enabled_no_policy` (`private.edge_rate_limits`, `private.public_booking_idempotency`, `private.public_rate_limits`) | 3 (`INFO`) | **Intentional / Safe**: Tables live in unexposed `private` schema with RLS enabled and no client grants/policies (deny-all to `anon`/`authenticated`; accessed only via `SECURITY DEFINER` RPCs or privileged Edge SQL). |
| `authenticated_security_definer_function_executable` (41 `public.*` RPCs) | 41 (`WARN`) | **Intentional / Mitigated**: These form the canonical trusted RPC write/read surface protecting invariants. Every function validates `(select auth.uid())`, tenant/location role membership, `must_change_password` gate, and input constraints in PL/pgSQL (`PUBLIC` execute revoked on all internal `private.*` helpers by migration #42). |
| `auth_leaked_password_protection` | 1 (`WARN`) | **Accepted on Free Plan / Upgrade Recommended**: Enabling HaveIBeenPwned protection requires Supabase Pro plan. Compensated meanwhile via Edge-enforced password policy, mandatory `must_change_password` rotation gate, and actor rate limits (`10 req / 60s`). |

### 6.3. Legacy Edge Functions & Pre-Existing Test Organizations
- **`auth-phase1-fixture-bootstrap` (v4)**: Deployed source already returns `410 {"error":"disabled"}` and gateway requires JWT (`401` unauthenticated). Because MCP exposes no function-delete endpoint, remove it via CLI/Dashboard when convenient (`supabase functions delete auth-phase1-fixture-bootstrap --project-ref nuqvsubteppsopuubgza`).
- **Pre-existing Test Orgs**: `authp1-a-12b440` (`members=1, locations=2, bookings=2`) and `authp1-b-12b440` (`members=0, locations=1, bookings=1`) pre-dated this QA cycle and were intentionally preserved untouched (`the-18th-place` baseline: `members=2, locations=1, bookings=0`). Owner can archive/purge them before Go-Live if desired.

### 6.4. Full 50-Migration Regression Verification
- `bun run lint` (`tsc --noEmit`): **PASS (0 errors)**
- `bun test --isolate`: **537 pass / 0 fail** (73 files)
- `bun run test` (`vitest run`): **73/73 files, 537/537 tests PASS** across all 50 migrations
- [native-concurrency-audit.mjs](../../scripts/native-concurrency-audit.mjs) on PG `17.10`: **`NATIVE_MIGRATIONS 50`**, **9/9 concurrency scenarios PASS** (`NATIVE_AUDIT_PASS`, `NATIVE_AUDIT_CLEANUP_VERIFIED`)

---

## 7. Owner Pre-Go-Live Action Checklist

1. **Redeploy `lom-the18thplace` to Vercel from `main`** (after merging the Phase 1–5 + PWA fix PR; confirm `VITE_SUPABASE_URL` & `VITE_SUPABASE_PUBLISHABLE_KEY` match `nuqvsubteppsopuubgza`), then verify `curl -sI https://lom-the18thplace.vercel.app/bookings` returns `200` and includes all 6 security headers + CSP `<meta>`.
2. **Set Edge Function secrets on Supabase (`nuqvsubteppsopuubgza`)**:
   - `STAFF_ACCOUNTS_ALLOWED_ORIGINS="https://lom-the18thplace.vercel.app"` (plus custom domain if configured)
   - `PUBLIC_BOOKING_ALLOWED_ORIGINS="https://cms-the18thplace.vercel.app"` (and any custom storefront domain)
   - Verify `TURNSTILE_SECRET_KEY` is configured on `public-booking` alongside `NEXT_PUBLIC_TURNSTILE_SITE_KEY` on CMS.
3. **Configure GitHub Actions Database Backup**:
   - Generate offline `age` keypair (`age-keygen -o lom-backup-key.txt`), store private key offline securely.
   - Add GitHub repository variable `BACKUP_AGE_RECIPIENT` (`age1...`) and secret `SUPABASE_DB_URL` (Supabase Session Pooler port `5432` URI).
   - Manually trigger **Database backup** workflow and verify artifact upload.
4. **Fix & redeploy `cms-the18thplace` (`https://cms-the18thplace.vercel.app`)** so live route resolves HTTP `200` instead of `500`, then smoke-test booking creation end-to-end with Turnstile widget enabled.
5. *(PWA Packaging Done; Optional DB/Supabase Hygiene)* P2 PWA PNG regeneration (`192x192`, `512x512`, `180x180`, `64x64`), `manifest.webmanifest` sync, and `<link rel="apple-touch-icon">` have been completed and verified; optionally remove `auth-phase1-fixture-bootstrap` Edge Function + stale `authp1-a-12b440`/`authp1-b-12b440` test orgs, and enable Auth Leaked Password Protection if upgrading to Supabase Pro.
