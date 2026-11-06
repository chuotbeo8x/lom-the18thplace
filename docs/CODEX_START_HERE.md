# Codex Start Here — LOM / The 18th Place

This repository is the operational management system for **The 18th Place**. The product is **Location Operations Management (LOM)**, not a generic hotel PMS and not a homestay demo.

## Read this first

Before changing code, read these files in order:

1. `docs/SYSTEM_ARCHITECTURE.md`
2. `docs/SUPABASE_DATA_INTEGRITY.md`
3. `docs/FRONTEND_RUNTIME.md`
4. `docs/CODEX_AUDIT_PLAYBOOK.md`
5. `supabase/migrations/REMOTE_HISTORY.md`

Historical audit and acceptance evidence lives in `docs/reports/` (index: `docs/reports/README.md`).
The pilot readiness gate is `docs/PRODUCTION_READINESS_REAL_STAFF_PILOT.md`.

## Current architectural state

The application is **Supabase-only**.

Firebase has been intentionally removed. Do not reintroduce:

- Firebase SDKs;
- Firestore repositories;
- Firebase Auth;
- `VITE_DATA_BACKEND`;
- dual-backend abstractions;
- fallback providers;
- Firestore `SpaceLock` or equivalent client-side locking;
- demo persona switching;
- reset-to-demo-data runtime behavior.

The UI and domain model are retained, but persistence, authentication, authorization, realtime and trusted mutations are Supabase/Postgres based.

## Canonical product model

```text
Organization
   ↓
Location                       ← data / management / authorization boundary
   ├── Spaces
   ├── Assets
   ├── Inventory
   ├── People / Access
   │
   └── Bookings                ← main operational/business episode
          ↓
       Operations
       ├── Tasks
       ├── Check-in / Check-out
       ├── Cleaning
       ├── Guest requests
       ├── Inventory usage
       ├── Damage / Maintenance
       └── Activity
```

Important: **Location is the root boundary; Booking is an operational axis inside a Location.** Not every task, maintenance issue or stock movement must belong to a Booking.

## Non-negotiable invariants

- UI may organize work around Booking, but persistence and authorization are Location-scoped.
- Booking overlap protection is enforced in Postgres via `space_reservations` + exclusion constraint, not client locks.
- Booking lifecycle changes use trusted RPCs.
- Canonical stock movement uses `record_stock_movement`.
- Canonical Task mutations use trusted Task RPCs.
- Canonical Maintenance mutations use trusted Maintenance RPCs.
- RLS is the authorization boundary for exposed tables.
- Client-side capability checks are advisory UX only; they are not the source of truth.
- Activity/audit entries created by trusted lifecycle RPCs must not be duplicated by the frontend.
- Do not weaken database constraints, RLS, policies or trusted boundaries to make tests pass.

## Runtime validation gate

Before merge-ready status, regenerate the lockfile from the Supabase-only `package.json` and run:

```bash
bun install
bun run lint
bun test
bun run build
```

Do not hand-edit or synthesize `bun.lock`.

## Change philosophy

When auditing or fixing this repository:

- reproduce a concrete defect first;
- prefer narrow fixes;
- preserve UI unless a UI bug is directly reproduced;
- do not redesign product flows during hardening;
- do not perform generic architecture cleanup merely because code could look prettier;
- do not move canonical integrity back into the browser;
- do not reintroduce temporary migration/fallback architecture.

If a change conflicts with these docs and current migrations, stop and verify the intended invariant before proceeding.
