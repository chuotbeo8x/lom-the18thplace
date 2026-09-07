# Supabase backend baseline

Project: `The 18th Place Project` (`nuqvsubteppsopuubgza`)

The initial LOM database was established directly against the empty Supabase project while the product was still a greenfield prototype. The remote migration history at the cutover checkpoint is:

1. `20260907075012_lom_core_data_model_v1`
2. `20260907075022_harden_rls_auto_enable_function`
3. `20260907075032_add_core_foreign_key_indexes`
4. `20260907081747_lom_trusted_mutations_v1`
5. `20260907081757_lom_trusted_mutations_security_invoker`
6. `20260907082401_lom_update_booking_with_spaces_v1`
7. `20260907082716_lom_auth_bootstrap_and_core_crud_v1`
8. `20260907083810_lom_operational_crud_policies_v1`

## Baseline rule

The current remote schema is **LOM Data Model v1 baseline**. There is no production data to migrate from Firebase.

From this checkpoint forward:

- every DDL change must be represented by a committed SQL migration under `supabase/migrations/`;
- every exposed table must keep RLS enabled;
- authorization comes from database memberships, never `user_metadata`;
- booking/resource overlap remains database-enforced through `space_reservations`;
- stock movements remain append-only and stock balances remain a trusted projection;
- the browser must not receive a service-role/secret key;
- Security Advisor must be clean after schema/policy changes.

The historical bootstrap migrations above remain recorded in the remote Supabase migration table. A future clean environment should be initialized from a generated baseline migration/snapshot before additional migrations are replayed.
