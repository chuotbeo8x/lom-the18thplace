# Targeted Post-Merge Browser / Product UAT

Date: 2026-09-09 (UTC)
Repository: `chuotbeo8x/lom-the18thplace`
Starting main: `52507ccd4851cf12630ef74d9e068dcd08215d88`
Starting tree: `4a9621e986055e2fc9cab73a0740fa70be26fca5`
Branch: `codex/post-merge-browser-uat`

## Outcome — ENVIRONMENT-BLOCKED

**Zero product scenarios executed in a real browser. No browser evidence gap is closed by this round.** Local-address navigation was denied by the supported Cloud Browser. This is an environment blocker, not a reproduced application defect. No product, architecture, dependency, workflow or database changes were made. This report is the only repository change.

PR #4's prior hosted Auth/PostgREST/Realtime and native concurrency results are historical evidence. They are not counted as browser passes or fresh hosted tests in this round.

## Setup — PASS

- GitHub main was read through the authenticated connector and matched the requested exact SHA.
- Direct HTTPS clone failed: `could not read Username for 'https://github.com'`.
- An older local checkout existed but was dirty and lacked the starting commit. It was preserved unchanged.
- A separate checkout was materialized from existing file/Git-object bytes, checking every blob SHA against the recursively fetched GitHub tree. The signed merge commit was restored from GitHub's signed payload and signature; its Git object SHA matched exactly. The complete index tree matched the starting tree. This is a shallow checkout of the genuine merge commit, not a synthetic replacement commit.
- `git status --porcelain` was empty before setup/testing. No AGENTS.md exists in the fetched repository tree. Repository architecture/runtime/audit instructions were read.
- The new branch was created locally and remotely from the exact starting SHA. The old PR #4 branch was not reused.

## Supabase preflight — PASS with documented historical exception

Project: `nuqvsubteppsopuubgza`.

Fresh read-only queries of `supabase_migrations.schema_migrations` confirmed all 26 version/name pairs match the repository, in order, with no missing or extra migration.

Content comparison: MD5 of remote statements joined by newline, versus local SQL, after trimming trailing newline/CR/space, matches **25/26** migrations. The sole difference, `20260907075022`, is the previously documented optional-helper guard: remote contains the direct revoke on `public.rls_auto_enable()`; local wraps that same revoke in a function-existence check for fresh/local databases. Both contents were read. This is not a newly discovered mismatch and was not reapplied.

The final three migrations also match byte-for-byte without normalization:

| Version | Raw content MD5 |
| --- | --- |
| 20260908212816 | 6e9ffe1c1694962aa257575aad866bc0 |
| 20260908212822 | ca01e0ef56517e5eb105ab2dc632d008 |
| 20260908213848 | 632d650bea984c852d59c25faef99201 |

No DDL, migration, reset, Auth setting change or data mutation was performed. Security Advisor and DB-change validation are **NOT APPLICABLE** to this documentation-only round.

## Browser access — exact attempts

The supported browser runtime connected successfully and created one Chrome tab.

| Attempt | Observed result | Status |
| --- | --- | --- |
| Start exact-source Vite with `--host 0.0.0.0 --port 3000 --strictPort` | Startup failed in network-interface enumeration: `uv_interface_addresses returned Unknown system error 1` | ENVIRONMENT-BLOCKED |
| Start Vite with `--host 127.0.0.1 --port 3000 --strictPort` | Vite 6.4.3 reported ready at `http://127.0.0.1:3000/` | PASS for server startup only |
| Navigate Chrome to `http://127.0.0.1:3000` | `net::ERR_BLOCKED_BY_CLIENT` | ENVIRONMENT-BLOCKED |
| Start Vite with `--host localhost --port 5173 --strictPort` | Vite reported ready at `http://localhost:5173/` | PASS for server startup only |
| Navigate Chrome to `http://localhost:5173` | `net::ERR_BLOCKED_BY_CLIENT` | ENVIRONMENT-BLOCKED |
| Discover reachable local interface using `hostname -I` | `Operation not permitted` | ENVIRONMENT-BLOCKED |
| Independent shell HTTP probe to `127.0.0.1:3000` | Connection refused; a separate execution surface could not reach the server | ENVIRONMENT-BLOCKED |
| Request browser URL/DOM evidence after failed navigation | Explicit Cloud Browser URL-policy rejection; runtime forbids indirect workarounds or alternate browser surfaces for this denial | ENVIRONMENT-BLOCKED |

No application DOM rendered. The Vite ready messages do not establish HTTP reachability from other execution surfaces or successful Supabase runtime configuration. No test credentials were entered. No production deployment, tunnel, browser-policy change, raw CDP or replacement browser was used. Attempts stopped after the explicit policy denial.

## Product scenario ledger

Every row below is **ENVIRONMENT-BLOCKED**, not PASS and not NOT APPLICABLE. These are the exact requested scenarios still unexecuted through UI.

| Area | Unexecuted scenarios |
| --- | --- |
| Authentication / session | Sign in, sign out, refresh/persisted session restore, signed-out to signed-in return, account switching and removal of prior account data |
| Revocation | Open authorized app, revoke from another account/admin, disappearance of revoked data, navigation/action denial, removal of privileged UI |
| Multi-tab | Two same-account tabs, data and permission revalidation, sign-out/switch propagation, listener lifecycle and absence of duplicate data |
| Organization / Location / Space | First organization bootstrap where needed, Location create/edit including INSERT RETURNING regression, Space create/edit, owner/admin/staff visibility |
| Booking | Create/edit, pending/confirmed, check-in/out, cancel/no-show if supported, overlap rejection and feedback, repeated actions, readiness/state |
| Tasks / checklist | Create/edit/toggle/complete, repeated completion, generated task protection, loading/error presentation |
| Maintenance | Create critical issue, block, update/close, availability restoration and consistent Space state |
| Inventory | Supported in/out/adjust/transfer, displayed balance, invalid/cross-location rejection, loading/error and backend-failure handling |
| People / Access / Invitations | Profile create/update, membership/location access, invite/claim, owner protection, atomic failure presentation |
| Async UX / navigation | Form stays open until success, disabled/loading submit, visible backend error, retained draft on failure, no false success/duplicate toast/submission, refresh/back/forward correctness, no stuck loading |

Supported/not-supported UI action distinctions (for example cancel/no-show or transfer) were not inferred as browser evidence from source. The browser did not reach those controls.

## Findings, fixes and regression tests

- New reproduced product defects: **0**.
- FIXED: **none**.
- NOT REPRODUCED: no new product defect was reproduced; this is not evidence of absence because product UI could not run.
- New regression tests: **0**. No speculative fixes or tests were introduced.
- ENVIRONMENT-BLOCKED: browser URL access, interface discovery, cross-execution HTTP access, local Bun runtime.
- NOT APPLICABLE: DB migration/advisor rerun, test-data cleanup (no fixtures created).

## Validation

All six required commands were attempted locally. Each was **ENVIRONMENT-BLOCKED** because `bun` is unavailable. An existing cached musl Bun binary cannot execute because its interpreter is absent; the cached glibc binary directory is empty. A package-registry fetch could not proceed because network approval was cancelled. No dependency or runtime workaround changes were committed.

The unchanged repository CI already runs the six commands on the existing self-hosted Windows runner, plus its pre-existing isolated native PostgreSQL concurrency gate. Draft [PR #5](https://github.com/chuotbeo8x/lom-the18thplace/pull/5) triggered that existing workflow. The workflow contains no deployment or hosted test-data mutation step.

| Required command | Local result | Fresh CI result |
| --- | --- | --- |
| `bun install` | ENVIRONMENT-BLOCKED | PASS — CI #100 |
| `bun run lint` | ENVIRONMENT-BLOCKED | PASS — CI #100 |
| `bun test` | ENVIRONMENT-BLOCKED | PASS — CI #100 |
| `bun run test` | ENVIRONMENT-BLOCKED | PASS — CI #100 |
| `bun run build` | ENVIRONMENT-BLOCKED | PASS — CI #100 |
| `bun audit` | ENVIRONMENT-BLOCKED | PASS — CI #100 |

Fresh [CI #100](https://github.com/chuotbeo8x/lom-the18thplace/actions/runs/34333739979) completed successfully on report head `6c331d18665a1fe6b0f21b1a93d2c91684dc6de2`:
- Bun 1.4.2 install succeeded; lint succeeded.
- Bun: **115 passed, 0 failed**, 10 files.
- Vitest: **115 passed**, 10 files. This is the same suite under a second runner, not 230 distinct tests.
- Dependency audit: **0 vulnerabilities**, 336 packages checked.
- Build succeeded; existing >500 kB chunk warning remains informational.
- The unchanged CI native PostgreSQL 17.10 gate passed both booking contention and inventory deadlock/rollback scenarios, with `NATIVE_AUDIT_PASS`, `NATIVE_AUDIT_STOPPED` and `NATIVE_AUDIT_CLEANUP_VERIFIED`. These are isolated native tests, not hosted or browser UAT.

Actions checked out PR merge commit `705689135457800d12fd8005124a576511cb409c`. Its tree `9bfe71a7f17b8f598038de6f7844df2c02d39257` was verified equal to the report head's tree, with exact starting main as the other parent. Therefore the tested source matches that head.

Supplementary local TypeScript check using the installed Node runtime (`node node_modules/typescript/bin/tsc --noEmit`) also exited 0. It is not mislabeled as a successful local `bun run lint`.

This closeout update changes only the report and triggers another normal PR CI run. The final branch SHA and that run's conclusion are supplied in the accompanying completion message/PR checks; CI #100 above remains the immutable logged evidence in this report.

## Cleanup

No UAT users, identities, organizations, invitations or operational data were created. No invitation email/message was sent. Therefore no hosted deletion is necessary. Existing user data was not modified. Both local Vite processes were stopped (exit 130).

## Deployment / UAT readiness

This round supplies **no new browser acceptance evidence** and does not authorize an unconditional production-readiness conclusion. The prior backend audit remains useful evidence for beginning a controlled human/product UAT in a browser-reachable non-production environment. Browser product flows, async mutation UX, session/account switching, revocation and multi-tab behavior must still be verified before treating the app as operationally accepted.

Main remains unchanged. **Not merged. Not deployed.** No broader audit/hardening pass was started.
