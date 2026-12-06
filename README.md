# LOM — The 18th Place

**Location Operations Management** for The 18th Place: one operational system for
several locations — spaces/rooms, bookings and check-in/out, housekeeping and other
tasks, maintenance, assets, consumable inventory, staff and an activity log. The UI is
in Vietnamese and works on phones (installable PWA) and desktops.

- **Frontend:** React 19, Vite 6, TypeScript, Tailwind 4 — deployed on Vercel.
- **Backend:** Supabase (PostgreSQL 17, Auth, Realtime, Edge Functions). Authorization
  lives in the database: row-level security plus trusted RPCs that re-check role and
  location on every write.

## Run locally

Requires [Bun](https://bun.sh) 1.4.

```bash
bun install
cp .env.example .env.local   # fill in VITE_SUPABASE_PUBLISHABLE_KEY
bun run dev                  # http://localhost:3000
```

## Checks (same as CI)

```bash
bun run lint    # TypeScript
bun test --isolate  # Bun test runner (file-isolated)
bun run test    # Vitest (incl. PGlite database tests on the real migrations)
bun audit
bun run build
bun run ui:walkthrough   # role task walkthroughs on the audit harness (Playwright)
bun run ui:audit         # axe WCAG 2.2 AA, overflow, touch targets: 354 screens, ~7 min
```

The two `ui:` checks need Chromium once: `bunx playwright install chromium`. Reports
and screenshots go to `ui-audit-output/`.

CI (`.github/workflows/ci.yml`) runs these on every pull request and on pushes to
`main` (the `ui:` checks in a separate `ui` job), plus a concurrency audit that
applies every migration to a native PostgreSQL 17.

## Repository layout

| Path | Contents |
|---|---|
| `src/` | App: `components/views` (screens), `context` (Supabase provider), `services` and `repositories` (data access), `locales/vi.ts` (all UI text) |
| `supabase/migrations/` | Database schema, RLS and RPCs; `REMOTE_HISTORY.md` lists what is applied to the hosted project |
| `supabase/functions/staff-accounts/` | Edge Function for staff logins (provision, reset, self password change) |
| `scripts/` | Database backup, native PostgreSQL audit, hosted/browser acceptance scripts |
| `docs/` | Architecture and operations docs; historical audit reports in `docs/reports/` |
| `public/` | PWA manifest, icons, service worker |

Start with `docs/CODEX_START_HERE.md`, then `docs/SYSTEM_ARCHITECTURE.md`.

## Deploying

1. **Database:** `supabase db push` applies new migrations; then record them in
   `supabase/migrations/REMOTE_HISTORY.md`.
2. **Edge Function:** `supabase functions deploy staff-accounts`; optional secret
   `STAFF_ACCOUNTS_ALLOWED_ORIGINS` (see `docs/STAFF_ACCOUNT_PROVISIONING.md`).
3. **Frontend:** merging to `main` deploys on Vercel, which needs `VITE_SUPABASE_URL`
   and `VITE_SUPABASE_PUBLISHABLE_KEY`.

Frontend changes that need a new RPC fall back to the previous one until the migration
is applied, so the order above is recommended but not required.

## Operations

- **Error monitoring (optional):** set `VITE_SENTRY_DSN` (and optionally
  `VITE_SENTRY_ENVIRONMENT`) in Vercel to report crashes and unhandled errors to
  Sentry. Without it nothing is loaded or sent. Reports carry no personal data: no
  user info, cookies, headers, bodies or query strings; e-mail addresses and phone
  numbers are masked; people are identified by internal id and roles only
  (`src/services/errorReporting.ts`). If the site sets a Content-Security-Policy,
  allow the DSN's ingest host in `connect-src`.
- **Backups:** nightly encrypted backup via GitHub Actions — setup and restore in
  `docs/DATABASE_BACKUP.md`.
- **Department SOP & Role Playbooks:** [docs/INTER_DEPARTMENT_WORKFLOW_SOP.md](./docs/INTER_DEPARTMENT_WORKFLOW_SOP.md)
  and role guides under `docs/sop/` ([Manager/Admin](./docs/sop/PLAYBOOK_MANAGER_ADMIN.md),
  [Reception/Security](./docs/sop/PLAYBOOK_RECEPTION_SECURITY.md),
  [Housekeeping/Maintenance/Collaborator](./docs/sop/PLAYBOOK_HOUSEKEEPING_MAINTENANCE.md),
  [Finance/CMS](./docs/sop/PLAYBOOK_FINANCE_CMS.md)).
- **Pilot readiness:** `docs/PRODUCTION_READINESS_REAL_STAFF_PILOT.md`.
- **UI/UX audit:** `audit/` is a development-only harness that renders every screen
  per role with realistic fixtures (`bun run dev`, then `/audit/index.html?role=reception&tab=bookings`).
  `node scripts/ui-audit.mjs` (screenshots + axe-core WCAG 2.2 AA) and
  `node scripts/ui-walkthrough.mjs` (role task walkthroughs) write to `ui-audit-output/`.
  Latest report: `docs/reports/UI_UX_AUDIT_2026-11.md`.
- **Hosted acceptance (manual, writes test data to the target project):**
  `scripts/full-product-hosted-uat.mjs`, `scripts/full-product-browser-uat.mjs` and
  `scripts/staff-account-hosted-test.mjs`. Each script states its required environment
  variables; run them only against a project where disposable fixtures are acceptable.
