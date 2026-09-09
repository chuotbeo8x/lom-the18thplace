# LOM — Responsive UI/UX Audit — Phase 1

Date: 2026-09-09
Repository: `chuotbeo8x/lom-the18thplace`
Branch: `codex/responsive-ui-ux-phase1`
Draft PR: #7
Starting `main`: `f0b8a47ab0f7a3b94cae23f1ef13cd81148bb052`
Final implementation SHA (UI + regression tests): `99e9fb99cdd6bbaa046c7ae85c75ae264b224a7d`

## Outcome

Phase 1 is complete within the requested scope. No P0 was found. Three P1 responsive/mobile foundation problems and one P2 wrapping/touch consistency problem were corrected without changing business logic, Supabase schema, Auth, RLS, trusted boundaries, or domain invariants.

The implementation is **CODE-REVIEW ONLY + regression-tested**, not browser-accepted. No rendered browser/device verification was available in this environment, so no finding is labeled `VERIFIED IN BROWSER` or `FIXED AND VERIFIED`.

## Browser / viewport evidence

Browser viewports actually rendered in this Phase 1 run: **none**.

Requested widths `320`, `360`, `390`, `430`, `768`, `1024`, and `1280+` were reviewed structurally in the responsive classes, but are **not** counted as browser tests.

Status: **ENVIRONMENT-BLOCKED**.

- The connected Vercel account exposes FundHub only; it does not expose a LOM project/deployment that can be used for browser UAT.
- No deployment was created because this phase explicitly forbids deploys.
- The repository's immediately preceding browser UAT documented that the supported browser runtime rejects local `127.0.0.1` / `localhost` navigation. No fresh claim of local browser success is made here.
- The current execution surface has Node but no Bun and no local LOM checkout, so it cannot independently serve this branch for interactive browser testing.

The mobile virtual-keyboard / physical-device evidence gap therefore remains open.

## Findings and fixes

| ID | Priority | Area | Root cause | Fix | Evidence status |
| --- | --- | --- | --- | --- | --- |
| R1 | P1 | Global shell / navigation | The narrow header placed brand, location selector, always-visible logout, and mobile-menu control in one row. The mobile-menu state only changed the icon and rendered no menu content. | Made the shell horizontally contained and shrink-safe; compacted brand below 390px; moved logout into desktop/mobile account surfaces; implemented the existing mobile account menu; constrained the location dropdown; retained intentional scroll for the nav strip. | **CODE-REVIEW ONLY**, regression-tested |
| R2 | P1 | Shared modal | Modal height used `90vh`; narrow/short viewports had fixed padding and a small close target. Body scroll existed but was less reliable under dynamic mobile viewport/keyboard changes. | Switched to dynamic-viewport max height (`dvh`), explicit `min-h-0` scroll containment, overscroll containment and scroll padding; reduced narrow padding; enlarged mobile close target; restore previous body overflow value on cleanup. | **CODE-REVIEW ONLY**, regression-tested |
| R3 | P1 | People / staff provisioning | People cards lacked shrink/word-break safeguards for long identity data. Form fields, password/reset, role/location selectors and actions were small for touch; Save/Cancel sat below a long provisioning form. | Added shrink/wrap guards, 44px-class mobile targets, mobile 16px input text, larger checkbox/selector rows, full-width mobile actions, and a mobile sticky form action footer. Provisioning logic is unchanged. | **CODE-REVIEW ONLY**, regression-tested |
| R4 | P2 | Workspace header / footer | Long Vietnamese workspace and organization/user labels were arranged in rigid horizontal rows. | Added mobile stacking/wrapping and `min-w-0`/break behavior; preserved desktop layout. | **CODE-REVIEW ONLY** |

### Focus / two-tap issue

A source review found no shared Modal or People event handler that deliberately consumes the first input tap. A real touch browser was unavailable, so the reported class of “two taps required before typing” was **not reproduced** and no speculative event workaround was added. Status: **ENVIRONMENT-BLOCKED** for interaction verification.

## Files changed

- `src/components/layout/AppShell.tsx`
- `src/components/common/Modal.tsx`
- `src/components/views/PeopleView.tsx`
- `src/__tests__/responsiveUi.test.tsx`
- `RESPONSIVE_UI_UX_PHASE1_REPORT.md` (report only)

No migration, Supabase function, repository/service, Auth, RLS, permission, booking, inventory, task, maintenance, or other domain-specific file was changed.

## Regression tests added

`src/__tests__/responsiveUi.test.tsx` adds focused coverage for:

1. shared Modal dynamic-viewport containment, internal scrolling, and close touch target;
2. AppShell mobile account menu mounting a real logout surface plus horizontal containment;
3. People provisioning mobile control heights, temporary-password input, and reachable sticky actions.

## Validation

Fresh CI #104 ran on implementation SHA `99e9fb99cdd6bbaa046c7ae85c75ae264b224a7d` and completed **SUCCESS**.

| Gate | Result |
| --- | --- |
| Native PostgreSQL concurrency | PASS |
| `bun install` | PASS |
| `bun run lint` | PASS |
| `bun test` | PASS |
| `bun run test` (Vitest) | PASS |
| `bun audit` | PASS |
| `bun run build` | PASS |

The CI workflow is unchanged and runs on the existing self-hosted Windows `the18thplace` runner. The report commit is documentation-only and triggers the normal Draft-PR CI again; the final branch-head result is reported in PR #7 / closeout after it completes.

## Remaining evidence gaps

- Real rendered browser verification at the requested mobile/tablet/desktop widths.
- Android virtual-keyboard behavior: one-tap focus, viewport resize/pan, focused-field reachability, and Save/Cancel while the keyboard is open.
- Touch behavior of location dropdown and mobile account menu on an actual device/browser.
- Visual inspection of long real-world Vietnamese Person/location names and data at 320–430px.

These are evidence gaps, not claimed defects and not claimed passes.

## Stop condition

Phase 1 shared shell/navigation/modal/form foundations and the People/staff-account provisioning flow have been audited and narrowly corrected. Focused regression tests and the repository CI gates pass on the implementation SHA. Draft PR #7 and this report are ready.

No Phase 2 work was started. **Not deployed. Not merged.**
