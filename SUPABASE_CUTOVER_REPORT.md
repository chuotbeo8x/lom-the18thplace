# LOM Supabase Cutover Checkpoint

Branch: `codex/supabase-cutover`

Base: `main` at `cc91802b88f4353fcc72101213d8cfa6debdf215`

## Architecture decision

- Location is the persistence boundary/root of operations.
- Booking is the primary operational episode inside a Location.
- Space reservation conflicts are canonical in PostgreSQL `space_reservations`, not client-side lock documents.
- Inventory mutation is canonical through trusted SQL/RPC; `stock_movements` is append-only and `stock_balances` is a controlled projection.
- Authorization is canonical in organization memberships and location assignments, enforced by RLS.

## Completed

- Supabase/Postgres core data model created.
- RLS enabled on exposed tables.
- Trusted booking create/update/status mutations created.
- Trusted inventory movement mutation created.
- First-owner organization bootstrap created.
- Security Advisor clean after schema/policy changes.
- Supabase browser client added with publishable-key-only configuration.
- Auth gate added for email/password and Google OAuth.
- Membership-scoped runtime identity added.
- Supabase repositories added for core, operations, inventory, and activity.
- App runtime context switched from Firebase/seed state to Supabase hydration.
- UUID generation replaces Firestore-style synthetic IDs in runtime writes.
- Firestore repository implementations removed.
- Firestore persona/seed services removed.
- Firebase package/configuration removed.
- Firebase-specific architecture tests replaced with Supabase/Postgres gates.
- Stale Bun lock removed; npm is used by validation workflow until a fresh lockfile is generated.

## Validation status

GitHub-hosted validation could not start in this private repository (jobs had no runner assigned). Workflow now targets the existing self-hosted runner and runs on PR/manual dispatch.

No deployment and no merge have been performed.

## Remaining before merge

1. Run `npm install`, `npm run lint`, `npm test`, `npm run build` on the self-hosted runner.
2. Fix any TypeScript/test/build regressions exposed by that run.
3. Generate and commit a fresh `package-lock.json`.
4. Browser UAT: sign-up/sign-in, first-owner bootstrap, Location/Space CRUD, Booking overlap/status flow, Task lifecycle, Maintenance, Inventory movement.
5. Final Supabase Security Advisor check.
6. Remove any remaining demo-only UI/persona affordances that are now misleading.
