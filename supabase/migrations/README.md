# Supabase migrations

This directory mirrors the migration history applied to the Supabase project for LOM / The 18th Place.

Rules for this project:

- PostgreSQL/RLS is the canonical persistence and authorization boundary.
- Browser clients use only the publishable key; never commit a service-role or secret key.
- Booking reservations and inventory balances are canonical protected state. Browser writes must go through trusted RPC boundaries rather than direct table mutation.
- Every exposed `public` table must have RLS enabled.
- Authorization comes from `organization_memberships` plus `membership_locations`, never user-editable auth metadata.
- Keep migration timestamps aligned with the remote Supabase migration history.

The remote project was initialized before this directory was added, so the initial files here are a source-controlled mirror of already-applied migrations. New schema changes must be represented here as part of the same change that applies them remotely.
