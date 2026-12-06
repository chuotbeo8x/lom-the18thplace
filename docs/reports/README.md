# Audit and acceptance reports

Historical evidence from the hardening programs. These files are snapshots of what
was verified at the time; they are not maintained as current documentation. For how
the system works today, start with `docs/CODEX_START_HERE.md`.

Reports reference each other by file name; they all live in this folder.

## Supabase cutover
- `POST_MERGE_SUPABASE_CUTOVER_AUDIT_REPORT.md` — post-merge Supabase cutover audit (2026-09-09)
- `POST_MERGE_BROWSER_UAT_REPORT.md` — targeted post-merge browser / product UAT

## Authorization hardening
1. `AUTHORIZATION_PHASE1_READ_VISIBILITY_REPORT.md` — read visibility and data exposure
2. `AUTHORIZATION_PHASE2_ACTION_BOUNDARIES_REPORT.md` — action and lifecycle boundaries
3. `AUTHORIZATION_PHASE3_INVENTORY_ROLE_BOUNDARIES_REPORT.md` — inventory, location manager and finance boundaries
4. `AUTHORIZATION_PHASE4_FINAL_ACCEPTANCE_REPORT.md` — role-aware UI, navigation and final acceptance
- `AUTHORIZATION_INDEPENDENT_FINAL_REVIEW.md` — independent final review

## Data presentation integrity
1. `DATA_PRESENTATION_INTEGRITY_PHASE1_REPORT.md`
2. `DATA_PRESENTATION_INTEGRITY_PHASE2_REPORT.md`
3. `DATA_PRESENTATION_INTEGRITY_PHASE3_REPORT.md`
4. `DATA_PRESENTATION_INTEGRITY_PHASE4_REPORT.md`
5. `DATA_PRESENTATION_INTEGRITY_PHASE5_REPORT.md`
- `DATA_PRESENTATION_INTEGRITY_FINAL_REPORT.md` — final report

## Operational workflow integrity
1. `OPERATIONAL_INTEGRITY_PHASE1_BOOKING_READINESS_REPORT.md` — booking readiness and check-in
2. `OPERATIONAL_INTEGRITY_PHASE2_CHECKOUT_TURNOVER_REPORT.md` — checkout and turnover
3. `OPERATIONAL_INTEGRITY_PHASE3_CANCELLATION_NOSHOW_REPORT.md` — cancellation and no-show
4. `OPERATIONAL_INTEGRITY_PHASE4_CROSS_DOMAIN_REPORT.md` — cross-domain lifecycle authority
5. `OPERATIONAL_INTEGRITY_FINAL_ACCEPTANCE_REPORT.md` — phase 5 final acceptance (superseded by the closure below)
- `OPERATIONAL_INTEGRITY_FINAL_ACCEPTANCE_CLOSURE.md` — phase 5 hosted closure

## Responsive UI/UX
1. `RESPONSIVE_UI_UX_PHASE1_REPORT.md`
2. `RESPONSIVE_UI_UX_PHASE2_REPORT.md` — core operations
3. `RESPONSIVE_UI_UX_PHASE3_REPORT.md`
- `RESPONSIVE_UI_UX_FINAL_REPORT.md` — final report

## UI/UX audit (rendered, 2026-11)
- `UI_UX_AUDIT_2026-11.md` — browser-rendered audit (axe WCAG 2.2 AA, role walkthroughs), findings U1–U23, fix plan and pilot usability script; evidence in `ui-audit-2026-11/`

## Current planning documents (in `docs/`)
- `docs/PRODUCTION_READINESS_REAL_STAFF_PILOT.md` — production readiness and real-staff pilot gate
- `docs/PWA_PLAN.md` — PWA plan
- `docs/TEST_PLAN_LOM.md` — end-to-end 5-phase LOM & CMS QA plan
- `docs/PILOT_EXECUTION_KIT_PHASE5.md` — Phase 5 real-staff pilot kit, launch gate usage & Day 0–5 runbook

## Ops, Security, PWA & Backup readiness
- `PHASE4_OPS_SECURITY_PWA_READINESS_REPORT.md` — Phase 4 live deployment/CORS/CI audit, `TC-SEC-01/02`, `TC-PWA-01`, `TC-OPS-01` PG 17.12/`age` backup-restore drill, and DB advisor cleanup (`2026-12-06`)

