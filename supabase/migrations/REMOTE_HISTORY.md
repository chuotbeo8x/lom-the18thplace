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
27. `20260909144313_admin_provision_staff_accounts` (repo file: `20260909141924_admin_provision_staff_accounts.sql`)
28. `20260910120549_authorization_phase1_read_visibility` (repo file: `20260910182000_authorization_phase1_read_visibility.sql`)
29. `20260910224153_authorization_phase2_action_boundaries` (repo file: `20260910215000_authorization_phase2_action_boundaries.sql`)
30. `20260910234315_authorization_phase3_inventory_role_boundaries` (repo file: `20260911060000_authorization_phase3_inventory_role_boundaries.sql`)
31. `20260912191305_authorization_independent_final_review` (repo file: `20260912104132_authorization_independent_final_review.sql`)
32. `20260912191928_maintenance_status_oracle_hardening` (repo file: `20260912191459_maintenance_status_oracle_hardening.sql`)
33. `20260913095253_operational_integrity_phase1_booking_readiness` (repo file: `20260913093000_operational_integrity_phase1_booking_readiness.sql`)
34. `20260913095330_operational_integrity_phase2_checkout_turnover` (repo file: `20260913100000_operational_integrity_phase2_checkout_turnover.sql`)
35. `20260913095350_operational_integrity_phase3_cancel_noshow` (repo file: `20260913110000_operational_integrity_phase3_cancel_noshow.sql`)
36. `20260913095420_operational_integrity_phase4_cross_domain_authority` (repo file: `20260913123000_operational_integrity_phase4_cross_domain_authority.sql`)
37. `20260913095443_operational_integrity_phase4_maintenance_space_provenance` (repo file: `20260913123500_operational_integrity_phase4_maintenance_space_provenance.sql`)
38. `20260913095522_operational_integrity_phase5_occupied_maintenance` (repo file: `20260913130000_operational_integrity_phase5_occupied_maintenance.sql`)
39. `20261204180834_performance_windowed_reads` (repo file: `20261106120000_performance_windowed_reads.sql`)
40. `20261204180843_staff_accounts_rate_limit` (repo file: `20261106150000_staff_accounts_rate_limit.sql`)
41. `20261204180925_bookings_currency_vnd` (repo file: `20261107120000_bookings_currency_vnd.sql`)
42. `20261204181042_security_hardening_p0_private_grants_and_auth` (repo file: `20261204100000_security_hardening_p0_private_grants_and_auth.sql`)
43. `20261204181111_security_hardening_p1_people_access_and_audit` (repo file: `20261204110000_security_hardening_p1_people_access_and_audit.sql`)
44. `20261204181155_logic_integrity_and_deadlock_fixes` (repo file: `20261204120000_logic_integrity_and_deadlock_fixes.sql`)
45. `20261204181750_security_and_concurrency_hardening_v2` (repo file: `20261205100000_security_and_concurrency_hardening_v2.sql`)
46. `20261204182521_accounting_controls_and_finance_ledger` (repo file: `20261205110000_accounting_controls_and_finance_ledger.sql`)
47. `20261204183201_operational_workflow_fixes` (repo file: `20261205120000_operational_workflow_fixes.sql`)
48. `20261205212514_public_booking_pricing_and_vouchers` (repo file: `20261206100000_public_booking_pricing_and_vouchers.sql`)
49. `20261205212529_public_cms_catalog_and_calendar` (repo file: `20261206140000_public_cms_catalog_and_calendar.sql`)
50. `20261206035415_add_missing_fk_covering_indexes` (repo file: `20261206150000_add_missing_fk_covering_indexes.sql`)
51. `20261206110810_notifications_webpush_and_telegram` (repo file: `20261207100000_notifications_webpush_and_telegram.sql`)

## Audit application — 2026-09-08/09

The user authorized this existing greenfield project as integration/UAT. The original 23 versions were checked before applying the two pending PR #4 contents. Version 20260907075022 has the documented local optional-helper guard and was not reapplied. The migration tool assigned 20260908212816 and 20260908212822 to the exact contents previously named 20260908030322 and 20260908141404; filenames now match remote versions. The third migration fixes the reproduced owner Location INSERT RETURNING visibility failure. All three content hashes match remote history; see the audit report.

All 26 migrations replay in SQL regression tests and native PostgreSQL 17.10. Independent native booking lock contention and inventory deadlock/rollback scenarios pass; see the audit report. A real Bun lock is committed. The final validation gate includes install, lint, Bun tests, Vitest, build and dependency audit. Security Advisor returned one Auth leaked-password-protection WARN during UAT and zero lints after test identities were deleted; no Auth setting was changed. No merge or frontend deployment is performed by this audit.

## Phase 4 verification & DB hygiene — 2026-12-06

- Recorded applied migrations #27–#49 (including remote-vs-local version timestamp differences where `apply_migration` generated server UTC apply timestamps) and applied migration #50 (`20261206035415_add_missing_fk_covering_indexes`; repo file `20261206150000_add_missing_fk_covering_indexes.sql` so local alphabetical replay runs after #48/#49) for the 3 `unindexed_foreign_keys` findings (`private.public_booking_idempotency.booking_id`, `private.public_booking_idempotency.location_id`, `public.booking_payments.recorded_by_person_id`).
- Re-verified Supabase Performance Advisor: `0` remaining `unindexed_foreign_keys` lints.
- Security Advisor (`get_advisors`): `rls_enabled_no_policy` on internal `private.*` tables (intended deny-all to client roles), `authenticated_security_definer_function_executable` on 41 trusted `public.*` RPCs (each enforces caller role/location/tenant + `must_change_password` gates inside function body and is tested across DB suites), and 1 `auth_leaked_password_protection` WARN (Free plan limitation; mitigated via `staff-accounts` min length/policy + temporary password gate + rate limiting, or resolve permanently upon Pro upgrade).
- Legacy Edge Function `auth-phase1-fixture-bootstrap` (v4) returns HTTP `410 {"error":"disabled"}` and can be deleted cleanly via Supabase Dashboard / CLI (`supabase functions delete auth-phase1-fixture-bootstrap --project-ref nuqvsubteppsopuubgza`).
- Full details and live Vercel/backup/PWA findings recorded in `docs/reports/PHASE4_OPS_SECURITY_PWA_READINESS_REPORT.md`.

## Dual Operational Notifications (Web Push & Telegram) — 2026-12-06

- Applied migration #51 (`20261206110810_notifications_webpush_and_telegram`; repo file `20261207100000_notifications_webpush_and_telegram.sql`): added `private.notification_channels`, `private.push_subscriptions`, `private.notification_events`, non-partial FK covering indexes, strict deny-all client grants/RLS, `private.enqueue_notification_event`, and `AFTER INSERT OR UPDATE` triggers (`zz_notify_booking_events`, `zz_notify_task_events`, `zz_notify_maintenance_events`).
- Deployed Edge Function `notifications` (v2, `verify_jwt = false`, JWT `auth.getUser` + internal `x-notification-secret` drain auth + per-location Telegram group configuration/authorization for `owner`/`admin`/`location_manager`) and updated `public-booking` (v2) to trigger best-effort background `drain` after public bookings.
