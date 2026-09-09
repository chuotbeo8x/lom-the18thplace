# Supabase migration history

Project: `nuqvsubteppsopuubgza` (The 18th Place Project)

This file records the migration versions currently applied to the connected Supabase project. The original 23 applied migrations are materialized in this repository using the exact SQL stored in `supabase_migrations.schema_migrations` for versions 1-16 and the integration-owned SQL for versions 17-23. The remote database is no longer the sole schema source of truth for this migration chain.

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

24. `20260908212816_post_merge_integrity`
25. `20260908212822_reject_nonfinite_operational_numbers`
26. `20260908213848_location_insert_returning_visibility`

## Audit application — 2026-09-08/09

The user authorized this existing greenfield project as integration/UAT. The original 23 versions were checked before applying the two pending PR #4 contents. Version 20260907075022 has the documented local optional-helper guard and was not reapplied. The migration tool assigned 20260908212816 and 20260908212822 to the exact contents previously named 20260908030322 and 20260908141404; filenames now match remote versions. The third migration fixes the reproduced owner Location INSERT RETURNING visibility failure. All three content hashes match remote history; see the audit report.

All 26 migrations replay in SQL regression tests and native PostgreSQL 17.10. Independent native booking lock contention and inventory deadlock/rollback scenarios pass; see the audit report. A real Bun lock is committed. The final validation gate includes install, lint, Bun tests, Vitest, build and dependency audit. Security Advisor returned one Auth leaked-password-protection WARN during UAT and zero lints after test identities were deleted; no Auth setting was changed. No merge or frontend deployment is performed by this audit.
