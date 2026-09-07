# Supabase migration history

Project: `nuqvsubteppsopuubgza` (The 18th Place Project)

This file records the migration versions currently applied to the connected Supabase project. The latest integration-owned migrations are materialized beside this file. Earlier migrations predate the repository migration directory and must be pulled/materialized before this branch is considered merge-ready; do not treat the remote database as the sole long-term schema source of truth.

Applied order:

1. `20260907075012_lom_core_data_model_v1`
2. `20260907075022_harden_rls_auto_enable_function`
3. `20260907075032_add_core_foreign_key_indexes`
4. `20260907081747_lom_trusted_mutations_v1`
5. `20260907081757_lom_trusted_mutations_security_invoker`
6. `20260907082401_lom_update_booking_with_spaces_v1`
7. `20260907082716_lom_auth_bootstrap_and_core_crud_v1`
8. `20260907083810_lom_operational_crud_policies_v1`
9. `20260907090236_lock_canonical_booking_inventory_mutations`
10. `20260907093918_lom_operational_lifecycle_integrity_v1`
11. `20260907094037_lom_task_completion_integrity_v1`
12. `20260907094233_lom_people_insert_policy_consolidation`
13. `20260907094658_lom_activity_trust_boundary_v1`
14. `20260907094829_lom_membership_invitation_lifecycle_v1`
15. `20260907094841_lom_bootstrap_availability_v1`
16. `20260907095201_lom_membership_invitation_fk_indexes`
17. `20260907105825_lom_integrity_layer_v1_tightening`
18. `20260907105923_fix_booking_task_uuid_aggregation`
19. `20260907113209_lom_booking_realtime_publication_v1`
20. `20260907181933_lom_operational_realtime_publication_v1`
21. `20260907182410_lom_task_trusted_write_boundary_v1`
22. `20260907182601_harden_public_table_non_dml_grants`
23. `20260907182637_lom_maintenance_trusted_write_boundary_v1`

## Merge gate

Before merge, materialize versions 1-16 using the exact SQL stored in `supabase_migrations.schema_migrations`, verify migration ordering against the connected project, generate/update `bun.lock` using a real Bun install, and run TypeScript/build/tests when an execution environment is available.
