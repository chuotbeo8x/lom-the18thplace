# Post-merge Supabase cutover audit — 2026-09-08

## Scope and verdict

**AUTOMATED VALIDATION PASSES WITH FIXES; THE END-TO-END AUDIT IS NOT COMPLETE.** Browser/Auth/Realtime UAT and independent-connection concurrency are blocked by the execution environment. Production application is outside the authorized scope.

Base: `d345b3dbe53cb9bc32e232bc3e314e24407875e2` (rechecked against remote main). Base tree: `9aedf20149c417dc4fd08f5068d93e6b343fad6b`. Branch: `codex/post-merge-supabase-cutover-audit`. The PR head/CI identify the final commit; this document does not embed its own self-referential commit hash.

No deployment, merge, live migration, live test-user creation, or production data mutation was performed. The remote project's existing defects remain until the proposed changes are separately approved and applied. No UI redesign, new product module, persistence backend, or generic refactor was introduced.

## Findings, reproduction, fixes and regression coverage

All database reproductions use the actual ordered repository SQL in isolated PostgreSQL via PGlite, with `SET ROLE authenticated` and separate owner, reception and outsider identities. These are not assertions against mocked SQL strings. Each test runs in a rolled-back transaction. Hosted auth schema/API-role/publication scaffolding is supplied locally; Supabase Auth, PostgREST and Realtime servers are not emulated.

### P0

**N1 — canonical nonfinite numeric corruption, fixed in the continuation.** At the prior audit head `49d3e3bc3fa0d513df8db79296dbe30acb2d7b4b`, an authenticated owner can call `record_stock_movement` with `p_quantity='NaN'::numeric` and successfully poison the stock balance and movement history. `create_booking_with_spaces(p_total_amount=>'NaN'::numeric)` also succeeds. This is canonical stock/financial corruption under the playbook's P0 definition, not a cross-tenant exploit.

Root cause: PostgreSQL numeric NaN satisfies ordinary nonnegative/positive comparisons, so the existing checks did not reject it. The new migration `20260908141404_reject_nonfinite_operational_numbers.sql` adds seven table constraints requiring numeric values below numeric Infinity. Existing nonnegative checks, precision, grants, RLS and RPC boundaries remain unchanged. It covers all six booking amounts, stock balances/movements, both minimum-stock fields, asset purchase price and maintenance cost.

Before fix: the two new existing-RPC regression tests **both failed because the calls succeeded**; the original 39 DB tests passed. After fix: the tests reject these writes and verify rollback; expanded coverage exercises all six booking amounts and authorized catalog/asset CRUD. A read-only production preflight found **zero NaN rows across all seven tables**. No records were edited. Migration validation intentionally fails if invalid records appear before a future cutover; it does not silently repair financial or stock history.

### P1 — fixed in the proposed branch

| ID | Reproduction and impact on the base | Exact correction | Regression in `databaseIntegrity.test.ts` unless stated |
| --- | --- | --- | --- |
| A1 | Invoke first-organization bootstrap as an authenticated user on an empty project: recursive membership RLS fails instead of creating the organization. | Keep the public invoker RPC; perform authenticated, advisory-lock-protected bootstrap in private definer code; remove recursive bootstrap insert policies and revoke direct organization/membership inserts. | `bootstraps an empty project atomically`; second bootstrap rejected; outsider insertion rejected. The outsider insert was already rejected on the base by policy recursion; no successful owner-insertion exploit is claimed. |
| A2 | An admin calls `set_person_access` for an existing owner with `roles=['reception']`: the owner is demoted because only newly granted elevated roles were checked. | Check the target's existing active elevated roles as well as the requested roles; only an owner can change owner/admin access. Match the People editor gate. | `does not let an admin demote an owner via the access RPC`. |
| A3 | Insert an asset with a space in another location; attach another organization's category to an item; move a stock location after balances exist. The base accepts inconsistent scope links. Maintenance also accepts a foreign-organization assignee. | Validate CRUD references with database triggers, prevent reassignment of canonical organization/location scope, and validate maintenance assignees in its RPC. No grants are broadened. | Cross-location asset, category/settings, stock-location scope and maintenance-assignee tests. |
| A4 | Complete checkout, finish housekeeping, then repeat checkout: the base marks the room dirty and reopens the turnover task. Check-in also accepts an unavailable space through the RPC; changing spaces after arrival leaves the old room occupied. | Check authority and return before repeating effects; enforce readiness in SQL; reject space reassignment after arrival/closure. Preserve existing status transition and reservation constraints. | Checkout idempotence, SQL readiness and arrival reassignment tests. |
| A5 | Repeat completed housekeeping after a subsequent dirty state: the base cleans the room again and appends another completion. Multi-space turnover only cleans its first space. Generic task updates can change system linkage or reopen terminal tasks; post-checkout cleaning can complete before checkout; terminal checklists remain editable. | Lock task completion/checklist edits on the parent task, stop repeated effects, protect generated linkage/type, reject terminal edits and premature turnover, and clean every reserved space of the generated turnover task atomically. UI uses the same completion prerequisite. | Repeated effects/audit, multi-space checkout, generated linkage, terminal edit/checklist and pre-checkout completion tests; helper eligibility test. |
| A6 | Create critical maintenance, close it, then set it to `in_progress`: the base accepts an active issue with no restored reservation block. | Reject reopening resolved/closed maintenance through this lifecycle boundary; repeated same status is a no-op. Existing active-block exclusion remains enforced. | Closed-issue reopening rejection; critical maintenance overlap/release; direct maintenance writes denied. |
| A7 | Call `record_stock_movement('stock_out', source, destination)`: the base debits and credits even though the movement is recorded as stock-out. Reception can also perform adjustment types forbidden by its frontend capability. | Reject contradictory endpoints and restrict adjustments to owner/admin/location_manager within the trusted RPC. Preserve row locking, nonnegative constraints and transactional movement/audit writes. | Contradictory endpoint, adjustment-role, transfer balance, insufficient stock rollback and direct balance-write tests. |
| A8 | Frontend permission helpers treat no assigned locations as unrestricted and merge `capability_overrides` into role capabilities. An old hydration request can also publish after an account change/unmount; RLS can suppress the event that revokes access. | Derive browser capabilities from roles only, require explicit non-admin assignments, invalidate stale hydration generations, clear identity changes immediately, revalidate membership on focus/visible-tab 30-second intervals, and clean subscriptions/timers. | Three permission tests fail on the original helper; controlled deferred-request tests verify stale-result/error rejection and stop behavior; SQL revocation test verifies immediate DB denial. Actual two-browser revocation timing remains UAT-only. |

### P2 — fixed in the proposed branch

| ID | Reproduction / evidence | Correction and regression coverage |
| --- | --- | --- |
| B1 | Location form closes before its async write settles; a rejected write loses the form context. Multiple views do not await the new Supabase action promises. Non-admin People create remains enabled. | Await mutations, show rejection errors, preserve forms until success and prevent duplicate pending submissions across mutation views. Gate controls against existing database roles/scopes. Actual React component tests reproduce pending/rejected Location behavior and non-admin People controls. Missing React type packages are installed so lint catches these call-site errors. |
| B2 | SQL creates bookings as pending, but the UI assumes confirmed and has no pending-confirmation control. A ready account has no sign-out control. Guest identification entered on creation is never sent/stored. | Match pending/unpaid creation, restore the existing confirmation transition, expose sign-out, and pass optional identification through the trusted create RPC. Component tests cover pending confirmation and ready-account sign-out; SQL test covers stored identification. |
| B3 | People profile save and access/invitation changes are separate requests; rejection can leave a partial profile. Maintenance issue creation and its repair task are separate requests, so a partial failure leaves the issue without its intended task. Pending invitation roles/locations also disappear from People hydration before claim. | Save profile/access/audit in one RPC; generate the existing repair task inside issue creation; hydrate pending invitation access before active memberships override it. SQL tests verify profile rollback, atomic linked repair task, authenticated email-only claim, one-time claim and assigned-location visibility. The pending-invitation list presentation itself still requires browser UAT. |
| B4 | Direct trusted maintenance status calls produce no activity entry; booking detail updates depend on a second browser logging request. | Append those activities inside their database transactions and remove duplicate browser logging. Maintenance activity test and actor-identity test verify server-derived identity. Existing trusted booking/task/inventory audits are retained. |
| B5 | Fresh migration replay without Supabase's optional hosted `rls_auto_enable()` helper fails at its unconditional historical REVOKE. | Guard the historical hardening statement with `to_regprocedure`; retain the REVOKE when the helper exists. Every normal database test now boots all migrations without the helper, so the suite fails at setup without this correction. |
| B6 | `bun audit` reports two moderate advisories in `qs@6.15.3` through Express/body-parser. A small bracket-key comma input bypasses the configured array limit. Express has no application import, so no deployed server exploit was reproduced. | Pin only transitive `qs` to patched `6.16.0` with a package override and regenerate the real Bun lock. The actual body-parser-resolved parser fails `dependencySecurity.test.ts` before the change and passes after it. Final dependency audit reports zero vulnerabilities. |

### P3 — fixed or informational

- **Fixed cutover copy:** Inventory still claimed a Firestore transaction; unused Vietnamese demo-reset strings remained. Replace the inaccurate copy, remove those unused strings, and use actual organization/actor IDs instead of dormant persona fallback IDs in forms. `supabaseBackendBoundaries.test.ts` fails before the copy fix and passes after it. Historical removal documentation and test fixture IDs remain.
- **Reproducible tooling:** Commit the generated Supabase-era `bun.lock`, add real React type/test and PostgreSQL test dependencies, remove duplicate Vite declaration, and update the stale lock-regeneration instruction.
- **Informational:** The existing large production chunk remains approximately 663 kB / 168 kB gzip. No speculative chunk/architecture refactor. React test renderer reports deprecation; Vitest's dependency graph reports Vite config/plugin deprecations. Installation initially noted blocked optional dependency lifecycle scripts; install, lint, tests and build succeed without broadly trusting scripts.

## Mutation and access matrix reviewed

Non-admin location-scoped rows require explicit assigned locations; owner/admin access all locations in their organization. Organization-level catalogs/profiles retain the existing organization model.

| UI | Authoritative write boundary / allowed roles |
| --- | --- |
| Locations | RLS: create owner/admin; edit owner/admin/assigned location_manager |
| Spaces | RLS: owner/admin/location_manager/reception/housekeeping/maintenance at location |
| People/access | Profile/access RPC: owner/admin; elevated access only owner |
| Bookings | Trusted RPC: owner/admin/location_manager/reception |
| Tasks/checklists | Trusted RPC: owner/admin/location_manager/reception/housekeeping/maintenance/security/collaborator |
| Maintenance | Trusted RPC: owner/admin/location_manager/reception/housekeeping/maintenance/security |
| Assets | RLS: owner/admin/location_manager/maintenance |
| Inventory categories | Organization RLS: owner/admin |
| Inventory items | Organization RLS: owner/admin/location_manager |
| Stock locations / location inventory settings | Location RLS: owner/admin/location_manager |
| Stock movements | Trusted RPC: owner/admin/location_manager/reception/housekeeping/maintenance; adjustment subset owner/admin/location_manager |

Negative and positive role checks, mutation UI gates, SQL grants, RLS helpers and invoker/private-definer routing were reviewed. The table is a source-review matrix, not a claim that every role/page permutation was clicked in a browser.

## Integrity checks preserved

- Same-space overlap fails through the exclusion constraint; adjacent reservations and overlapping different spaces succeed. Booking updates cannot replace reservations with a conflicting interval, and failed replacement rolls back. Cancellation/no-show releases blocking reservations. Browser-role direct reservation, task, maintenance and balance updates are denied.
- Booking task creation stays deterministic; repeat confirmation preserves the same task IDs. Tasks, maintenance and stock movements are exercised without a booking.
- Stock transfers change both balances atomically; insufficient stock rolls back, source/destination location references are validated, and direct canonical balance changes fail. Distinct repeated RPC requests are distinct stock movements; no exactly-once delivery guarantee is claimed.
- Existing amount nonnegativity, positive guest count, interval, foreign-key, uniqueness and inventory checks were not removed or weakened. No new accounting policy was invented.
- Actor user/person identity is obtained from `auth.uid()` and active membership, not caller-supplied identity. Canonical lifecycle audit entries remain in trusted transactions. Noncanonical CRUD still uses its existing follow-up activity path; an interrupted client may omit those descriptive logs.
- One operational channel is removed on organization/account change and unmount; refresh debounce and membership revalidation timers/listeners are cleaned up. Realtime events remain protected by RLS; the full snapshot is scoped by authorized organization/location reads.

## Migration history and Supabase advisors

Project: `nuqvsubteppsopuubgza`. Remote operations were read-only.

- All **23 original repository migrations** were compared with `supabase_migrations.schema_migrations`, in order, including statement content: all matched the remote history before this audit.
- New migrations: `20260908030322_post_merge_integrity.sql` and `20260908141404_reject_nonfinite_operational_numbers.sql`, both created through the Supabase CLI. Neither is **applied remotely**.
- One intentional historical-text change: conditional REVOKE in `20260907075022_harden_rls_auto_enable_function.sql` to make fresh replay safe. Existing hosted behavior remains identical; this does not claim the edited text is already in remote migration history.
- Full fresh replay succeeds locally. No duplicate new policy definitions or active Firebase/SpaceLock schema exists. The migration changes future write validation; it does not silently rewrite any existing inconsistent records.
- **Security Advisor: 0 lints.**
- **Performance Advisor: 43 INFO `unused_index` notices; 0 WARN/ERROR.** No index was removed merely because current usage counters are empty. See [Supabase unused-index guidance](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index).

These advisor results describe the unchanged remote schema. They do not certify the unapplied migration; local SQL tests and privilege inspection cover the proposal. After a future approved cutover, apply the migration before the updated frontend and rerun advisors/UAT.

## Validation evidence

The original supported workflow was executed with real Bun, including dependency installation. Original suite: 42 passing tests. Initial audit suite: **95 passing tests across 8 files**, including 39 database tests, 7 authorization/refresh tests, 5 React mutation tests, 1 dependency regression, 1 additional cutover-copy assertion and all original tests.

| Check | Result |
| --- | --- |
| `bun install` | PASS; real lockfile, targeted qs override |
| `bun run lint` | PASS (`tsc --noEmit`, with React types installed) |
| `bun test` | PASS, 110/110 in the continuation |
| `bun run test` / `node node_modules/vitest/vitest.mjs run` | PASS via Vitest, 110/110 in the continuation |
| `bun run build` | PASS; existing chunk-size warning retained |
| `bun audit` | PASS, zero vulnerabilities across 336 packages after qs fix |
| Supabase Security / Performance Advisors | Completed; results above |
| `git diff --check` | PASS |
| Browser UAT | BLOCKED: controlled browser navigation to local dev server returns `net::ERR_BLOCKED_BY_CLIENT`; no interactive flow was declared passed |

Before/after evidence: a detached exact-base worktree ran 47 new regression cases, producing **16 pass / 31 fail**. Supporting new test utilities were copied there only to exercise the tests. Failures on new RPC absence (profile atomic save and optional identification signature) establish the missing boundary, not a successful old endpoint exploit. Existing-path failures include bootstrap recursion, owner demotion, repeated checkout/completion, multi-space cleanup, task linkage/terminal edits, maintenance reopening, endpoint contradictions and scope reassignment. The separate copy and dependency tests were also observed failing immediately before their narrow fixes. Normal final runs do not enable the baseline-only migration switch.

Dependency references: [bracket-key array-limit bypass](https://github.com/advisories/GHSA-x5fp-wj9c-mxmx), [attacker-controlled isBuffer](https://github.com/advisories/GHSA-4mjr-xmp4-gh2g). Both identify 6.16.0 as patched; no broad automatic dependency upgrade was used.

## Remaining manual UAT and deployment risks

1. Interactive sign-in, persisted-session restore, first bootstrap, invitation claim, sign-out, and two-account revoke/switch behavior need a reachable browser environment with approved test accounts.
2. Click through Location/Space, Booking, check-in/out, Tasks, Maintenance, Inventory and People/Access against an isolated Supabase project carrying the new migration. Component tests do not substitute for these end-to-end flows.
3. Verify Realtime reconnects and multi-tab revocation. A visible tab's periodic revalidation has up to a 30-second stale-display window when no event/focus occurs; database authorization is immediate. Hidden tabs revalidate when visible again.
4. PGlite verifies PostgreSQL constraints and transactions, but does not reproduce simultaneous independent production connections, Auth tokens or PostgREST schema reloads. Multi-session booking races and opposite-direction stock transfers should be exercised on isolated Supabase; exclusion/row locks remain the authoritative protections. Retryable deadlocks must never be treated as committed success.
5. Remote advisor cleanliness does not mean the reproduced application defects are absent. This PR is a reviewable proposal, with migration application, production data remediation if needed, merge and deployment all outside this audit's execution.


## Continuation — scope completion ledger

Starting continuation SHA: `49d3e3bc3fa0d513df8db79296dbe30acb2d7b4b`; same audit branch and original main base. **Do not treat CI or this ledger as end-to-end sign-off.** Findings now total **1 P0, 8 P1 and 6 P2**, plus the original P3 items.

The continuation adds **10 SQL tests** (49 total) and **5 mounted-provider tests** (110 total across 9 files). `providerLifecycle.test.tsx` mounts the real React provider with controlled Supabase/auth dependencies. It verifies immediate account-switch clearing, realtime burst debounce with stable channel count, focus-driven membership revocation, hidden-tab suppression/visible-tab revalidation, and unmount cleanup of subscriptions/listeners/timers. These are component integration tests, not hosted Supabase or browser tests. Bun and Vitest both run them.

| Original audit gate | Evidence / current disposition |
| --- | --- |
| Exact base / dedicated branch / no architecture rewrite | Original main and PR base remain `d345b3d...`; continued existing PR #4 |
| RLS, Organization/Location isolation, trusted mutation boundaries | Isolated authenticated SQL success/rejection cases, migration/source review; remote Security Advisor 0 lints |
| Bootstrap and invitation integrity | SQL tests pass; actual Supabase Auth sign-in, session restore, email claim remain BLOCKED |
| Account switching, revocation, subscription cleanup | Mounted-provider tests now pass; multi-browser/token/Realtime transport behavior remains BLOCKED |
| Booking lifecycle, conflicts, reservations and rollback | SQL and existing workflow tests pass; parallel independent DB connections remain BLOCKED |
| Task and Maintenance lifecycle | SQL tests pass including side effects, generated links and atomic repair task; interactive UAT remains BLOCKED |
| Inventory lifecycle, stock invariants, low-stock calculations | SQL/domain tests pass, including new nonfinite-input rejection; opposite-direction concurrent transfers remain BLOCKED |
| Locations/Spaces/People/Assets and mutation UI | Source/RLS review and mutation component tests; full browser click-through remains BLOCKED |
| Calendar/Today/Activity/workspace navigation | Existing domain/workflow and source review; interactive navigation/reload acceptance remains BLOCKED |
| Performance and refresh behavior | Mounted-provider burst/channel/cleanup assertions; remote 43 INFO unused-index notices, no WARN/ERROR; no speculative index removal |
| Migration replay / package lock / local validation | Fresh replay of all 25 migrations in isolated PostgreSQL; frozen Bun install unchanged; lint, 110 tests on both runners and production build pass |
| Production data preflight for new numeric constraints | Read-only counts: 0 invalid rows in each of 7 affected tables at check time |
| Merge / deploy / live migrations | NOT PERFORMED, explicitly outside authorization |

### Environment evidence and exact remaining prerequisites

- Restored the existing checkout and logs; did not replace the audit with a new unrelated branch.
- Started the real Vite dev server. The prescribed cloud browser again rejected `http://localhost:3000` with `net::ERR_BLOCKED_BY_CLIENT`. Read the prescribed browser recovery guidance; no supported browser recovery mechanism exposed a reachable local application. No policy bypass or production deployment was attempted.
- Native `postgres`, `initdb` and Docker are absent in the available workspace. The direct package-registry connection timed out; an isolated native Supabase stack could not be provisioned here from available tools.
- Read-only Supabase branch discovery returned an empty branch list. The connected production project was not repurposed for test writes.
- To close the remaining gates, execution needs a browser-reachable isolated app plus Supabase Auth/PostgREST/Realtime and a PostgreSQL endpoint permitting independent test connections, with this branch's migrations. That environment is not currently available. No claim that the original end-to-end request is complete is made.

Continuation local commands: real Bun 1.4.0 `install --frozen-lockfile` (no changes), `run lint`, `test`; Vitest CLI full run; `bun run build`; `git diff --check`. The earlier dependency audit result is historical evidence, not a new network audit in this restricted environment. Advisor results were refreshed read-only during the continuation.
