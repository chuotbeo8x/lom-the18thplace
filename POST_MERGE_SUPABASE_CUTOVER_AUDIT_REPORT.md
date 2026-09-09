# Post-merge Supabase cutover audit — 2026-09-09

## Scope and verdict

**NOT SIGNED OFF FOR MERGE.** Hosted Auth/PostgREST and operational verification have substantially advanced. A reproduced Location creation defect is fixed. Browser UAT remains environment-blocked. Native PostgreSQL overlapping booking and inventory/deadlock verification now passes. A fresh hosted run passed all 19 groups, including socket disconnect/reconnect, after two earlier Realtime timeouts; their unexplained intermittency remains documented. Green automated checks do not substitute for the blocked gates.

Repository `chuotbeo8x/lom-the18thplace`, PR #4, branch `codex/post-merge-supabase-cutover-audit`. Original main base `d345b3dbe53cb9bc32e232bc3e314e24407875e2`; accepted continuation head `1194009486ca06382a1cfa9697a69dc41254e988`. The final PR commit and its CI identify this report revision without embedding a self-referential hash.

The user explicitly authorized the existing greenfield Supabase project for migration/integration/UAT. Pending migration history was verified before application. No project reset, schema recreation, frontend deployment, merge, paid resource, second backend, weakened authorization or generic refactor was performed.

Status meanings: **VERIFIED** = actually executed at the stated layer; **FIXED** = reproduced defect with narrow correction and regression; **NOT REPRODUCED** = attempted failure not observed, not a guarantee; **ENVIRONMENT-BLOCKED** = exact execution obstacle and residual risk recorded; **ACCEPTED LIMITATION** = documented existing behavior, not a newly waived acceptance gate. A failed integration observation is marked **FAILED / unresolved**, never relabeled PASS.

## New findings since accepted head

- **C1 — P1 product / RLS visibility, FIXED.** Fresh owner bootstraps successfully, then the application's Location INSERT followed by RETURNING (`.insert(...).select('*').single()`) fails with SQLSTATE 42501. The stable `can_access_location(id)` lookup cannot see the newly inserted row during SELECT visibility evaluation. The narrow policy correction checks owner/admin authority against the row's organization directly; non-admin staff retain the original explicit-location predicate. No grants or trusted RPCs changed. The new owner INSERT RETURNING regression failed before correction; both owner success and staff denial regressions now pass. Hosted CI #86 reproduced the defect; CI #87 verified the corrected create/read/update path.
- **C2 — intermittent hosted Realtime observation, NOT REPRODUCED in the final diagnostic; no product fix claimed.** CI #87 and #88 reached SUBSCRIBED but received no staff Location UPDATE within 15 seconds. The publication includes locations and UPDATE; an authenticated subscription and active replication slots were observed. CI #89 used an owner comparison subscriber, a unique updated value with UPDATE result verification, and a 3-second post-subscription settling interval: both owner and staff received one event. Channel removal, fresh resubscription and another event passed; after revocation the existing staff subscription received no new row during 2.5 seconds. A later completely fresh hosted run (CI #98) passed all 19 groups, including actual socket disconnect/reconnect and event recovery. Several diagnostic factors changed, so the earlier timeout's cause is not proven and this is not labeled FIXED. Residual risk: cold-start or intermittent missed events, especially before the first successful delivery.
- **C3 — Security Advisor configuration warning observed during UAT.** Leaked password protection is disabled. No RLS/database security lints were returned. This is a project Auth configuration warning, not a reproduced access exploit; no plan change or paid resource was created.

Accepted fixes below remain preserved: 1 P0, 8 original P1, 6 P2 and relevant P3. C1 brings reproduced fixed P1 findings to 9; C2 is tracked separately as an intermittent observation.

## Findings, reproduction, fixes and regression coverage

All database reproductions use the actual ordered repository SQL in isolated PostgreSQL via PGlite, with `SET ROLE authenticated` and separate owner, reception and outsider identities. These are not assertions against mocked SQL strings. Each test runs in a rolled-back transaction. Hosted auth schema/API-role/publication scaffolding is supplied locally; Supabase Auth, PostgREST and Realtime servers are not emulated.

### P0

**N1 — canonical nonfinite numeric corruption, fixed in the continuation.** At the prior audit head `49d3e3bc3fa0d513df8db79296dbe30acb2d7b4b`, an authenticated owner can call `record_stock_movement` with `p_quantity='NaN'::numeric` and successfully poison the stock balance and movement history. `create_booking_with_spaces(p_total_amount=>'NaN'::numeric)` also succeeds. This is canonical stock/financial corruption under the playbook's P0 definition, not a cross-tenant exploit.

Root cause: PostgreSQL numeric NaN satisfies ordinary nonnegative/positive comparisons, so the existing checks did not reject it. The new migration `20260908212822_reject_nonfinite_operational_numbers.sql` adds seven table constraints requiring numeric values below numeric Infinity. Existing nonnegative checks, precision, grants, RLS and RPC boundaries remain unchanged. It covers all six booking amounts, stock balances/movements, both minimum-stock fields, asset purchase price and maintenance cost.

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


## Migration history and advisors — VERIFIED

Project `nuqvsubteppsopuubgza` was initially greenfield: zero Auth users and organizations. Before applying anything, all 23 historical versions were checked: 22 matched local text exactly; `20260907075022` has the already documented optional-helper guard locally and was not replayed remotely.

| Applied remote version | PR migration content | Remote/local content MD5 |
| --- | --- | --- |
| `20260908212816_post_merge_integrity` | Originally `20260908030322_post_merge_integrity.sql` | `6e9ffe1c1694962aa257575aad866bc0` |
| `20260908212822_reject_nonfinite_operational_numbers` | Originally `20260908141404_reject_nonfinite_operational_numbers.sql` | `ca01e0ef56517e5eb105ab2dc632d008` |
| `20260908213848_location_insert_returning_visibility` | C1 narrow policy correction | `632d650bea984c852d59c25faef99201` |

The migration tool assigned execution-time versions. Repository filenames now match those recorded versions to prevent duplicate pending detection. Exact content hashes were verified again against all three remote history rows. The chain is now 26 migrations; no reset or historical replay was performed. `REMOTE_HISTORY.md` records the mapping. All 26 replay in the isolated SQL regression suite.

Security Advisor after application and while test identities existed: **1 WARN, leaked password protection disabled; no database/RLS security lints**. The final rerun after deleting both test identities returned **0 lints**. No Auth setting was changed, so disappearance from the empty-project advisor output is not evidence that password protection was enabled. See [password protection guidance](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). No paid plan change was made. Final Performance Advisor after the last hosted run and cleanup: **3 INFO unused-index findings, no WARN/ERROR**. Earlier scans reported 43 before integration and 27 after the first operational run; counters changed as tests and cleanup exercised indexes. No index removed. See [unused-index guidance](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index).

## Executed hosted verification

Final fresh hosted evidence: [CI #98 — 19/19 hosted groups](https://github.com/chuotbeo8x/lom-the18thplace/actions/runs/34331463899). Earlier evidence: [CI #86 — Location reproduction](https://github.com/chuotbeo8x/lom-the18thplace/actions/runs/34281468223), [CI #87 — operational integration](https://github.com/chuotbeo8x/lom-the18thplace/actions/runs/34281815388), [CI #88 — session/revocation continuation](https://github.com/chuotbeo8x/lom-the18thplace/actions/runs/34307861540), [CI #89 — successful Realtime diagnostic](https://github.com/chuotbeo8x/lom-the18thplace/actions/runs/34308057689). Logs include `AUDIT_RESULTS`; the opt-in harness is `scripts/hosted-audit.ts`. No service-role key is used: ordinary owner/staff Auth access tokens plus the publishable key exercise PostgREST and trusted RPCs. Temporary CI remote-test invocation is removed after completion.

| Gate | Status and exact extent |
| --- | --- |
| Password sign-in | VERIFIED actual hosted Auth identity for owner and staff |
| Session restore | VERIFIED new Supabase client restores persisted token storage and validates via hosted getUser; not browser reload/localStorage |
| First organization | VERIFIED hosted bootstrap succeeds; repeat bootstrap denied |
| Invitation / People | VERIFIED atomic profile save, persisted pending invitation, staff Auth sign-in and claim, resulting membership/person linkage |
| Anonymous / Location authorization | VERIFIED no anonymous application rows, staff cannot read/write unassigned Location; owner Location/Space create/read/update succeeds after C1 |
| Booking lifecycle | VERIFIED hosted create/update/confirm/check-in/check-out, checkout dirty side effect and reservation release |
| Tasks/checklists | VERIFIED create/update/toggle/complete; terminal checklist rejection; generated turnover completion |
| Maintenance | VERIFIED critical block rejects booking; status transitions and resolution release block |
| Inventory | VERIFIED in 100, transfer 40, out 10, rejected overdraw 1000; total 90, A60/B30 |
| Concurrent HTTP Booking | VERIFIED two simultaneous PostgREST requests: one success, one 23P01; only one booking/reservation persisted |
| Concurrent HTTP Inventory | VERIFIED simultaneous opposite transfers of 5: both committed; A60/B30 total90, nonnegative; returned outcomes reconciled |
| Hosted Realtime | VERIFIED owner/staff UPDATE event, removeChannel returns ok and zero staff channels, fresh subscription receives another event; initial timeouts retained as C2 |
| Forced socket recovery | VERIFIED disconnect reaches closed state; connect restores the existing channel to joined and a new owner UPDATE is received. CI #98 logs socket closed 1000, then SUBSCRIBED and successful delivery |
| Revocation | VERIFIED hosted RLS reads return no Location and task RPC fails after assigned scope removed; no new UPDATE on existing staff subscription for 2.5 seconds after a previously successful baseline |
| Sign-out / account switch | VERIFIED sign-out clears stored session; same client signs in as staff and cannot retain owner's Location access; both users sign out, zero Auth sessions observed |
| UI stale data / forms | Provider and mutation component tests VERIFIED; actual DOM clearing, loading/error UX, form persistence and cross-tab storage events ENVIRONMENT-BLOCKED |

The final fresh run is **19/19 hosted groups in one uninterrupted lifecycle**, in addition to 115 unit/component/SQL tests and 2 standalone native concurrency scenarios. CI #88's combined revocation label overstated Realtime suppression when its baseline failed; only its REST/RPC denial and sign-out assertions count. CI #89 and the final CI #98 supply successful delivery baselines and suppression assertions. These remain API/transport tests, not browser UAT.

## PostgreSQL independent-connection evidence and limits

Two connector calls reported distinct PostgreSQL PIDs (181205/181206). Booking attempts used explicit transactions and ordinary authenticated owner context, with a 5-second hold: A failed with 23P01; B committed (PID181323). Follow-up SQL found only booking `7de821a4-3ad1-46a6-811d-ee85f1f138d8` (Audit SQL Race B) and its one reservation; no loser booking exists.

Inventory transactions each used trusted RPCs to debit 1 from its own stock location, wait 5 seconds while retaining locks, then transfer 5 in opposite directions. Both committed on PIDs207446/207445. Exactly four marked movements persisted; balances became A59/B29 (total88), matching both successful debits and net-zero transfers. No nonnegative invariant failed. **Deadlock was NOT REPRODUCED.**

Crucial corrective measurement: two calls dispatched through Promise.all with an 8-second sleep did **not overlap**:

| PID | Server start UTC | Server end UTC |
| --- | --- | --- |
| 207473 | 2026-09-09 03:38:04.713660 | 03:38:12.720054 |
| 207474 | 2026-09-09 03:38:13.719684 | 03:38:21.727740 |

Therefore distinct backend PIDs are not accepted as proof of simultaneous independent transactions. The connector serialized execution. **This connector route could not verify overlapping lock contention**, despite genuine concurrent hosted HTTP requests. The native runner alternative below subsequently closed the real multi-connection concurrency gate. No direct PostgreSQL credential was available; no PostgreSQL/Docker binary was installed. `apt-get install -y postgresql` returned unable to locate package; `apt-get update` failed at setgroups/seteuid permissions. A fresh direct Supabase health probe timed out after 10 seconds; hosted API tests used the existing network-capable CI runner. No database password was reset and no privileged test helper or alternate persistence backend was introduced.

The connector evidence alone did not prove overlapping lock waits or real retryable failures. Three narrow inventory service tests confirm simulated 40P01, 40001 and disconnect errors never report committed success. The subsequent native test establishes a real 40P01 rollback. No real 40001 was induced; the service test covers that returned error path. Exclusion, row locks, rollback and nonnegative constraints remain unchanged.

### Native PostgreSQL alternative — VERIFIED

[CI #96](https://github.com/chuotbeo8x/lom-the18thplace/actions/runs/34330916823) ran PostgreSQL **17.10 native Windows x64**, replayed all 26 unchanged migrations, and opened independent pg clients with PIDs 15864 and 21724. The harness is `scripts/native-concurrency-audit.mjs`; platform Auth-role scaffolding is the same as the SQL regression suite, while queries travel over real PostgreSQL sockets. Hosted Auth/RLS transport was separately verified above. This is a disposable test cluster, not an application persistence backend or a Supabase branch.

- **Booking overlap/rollback VERIFIED:** hold the winner transaction open; launch the second reservation on its independent connection; observe `pg_blocking_pids(loser)` contains the winner PID before commit. After winner commit, loser returns 23P01 and rolls back. Final state is exactly 1 booking, 1 reservation and 2 generated tasks. No partial losing booking/reservation/task state persists.
- **Opposite Inventory transfers/deadlock VERIFIED:** baseline A100/B100. Each transaction first performs a trusted debit of 1 on its own source, and both debits finish before either transfer starts, ensuring both transactions hold opposite row locks. Concurrent transfers of 5 then produce one committed outcome and one real 40P01 error. In CI #96 A won: balances 94/105, total 199. Only the winner's 2 marked movements persisted; loser partial movements 0. Failure is explicitly recorded as `committed:false`, not success. Nonnegative balances and conservation relative to committed outcomes are asserted.
- **Environment recovery:** initial runner attempts found missing npm, missing optional Windows binary and missing Node for its post-install. Bun installed the explicitly pinned wrapper/binary; official setup-node supplied Node 24. The first native startup selected Windows WIN1252, causing 22P05 on Vietnamese SQL. Initializing the disposable cluster with UTF-8/C locale fixed the environment without editing migrations. The server then ran both scenarios and logged `NATIVE_AUDIT_PASS` and `NATIVE_AUDIT_STOPPED`.
- **Cleanup and limits:** native cluster stops with `persistent:false`; tooling lives in a uniquely named runner temp directory removed in finally. No hosted application data is used. PostgreSQL major version 17 matches hosted 17.6, but the native patch version/platform differs (17.10 Windows). The hosted project's exact pooler/network/deadlock behavior is not independently instrumented by this alternative. Native test tooling follows the [package's documented API](https://github.com/leinelissen/embedded-postgres).

## Browser UAT — ENVIRONMENT-BLOCKED

The actual Vite server was attempted with 0.0.0.0; runtime network-interface enumeration failed (`uv_interface_addresses`, Unknown system error 1). Binding explicitly to 127.0.0.1 recovered a running Vite server on port3000. The prescribed cloud browser rejected both localhost and 127.0.0.1 navigation with `net::ERR_BLOCKED_BY_CLIENT`. No supported forwarding path was exposed; no frontend/application deployment or browser-policy bypass was used.

Unverified in a real browser: sign-in, persisted reload, first bootstrap, invitation claim, sign-out, account switching, revoked-data disappearance, Location/Space, all Booking transitions, Tasks/checklists, Maintenance, Inventory, People/Access, loading/disabled-submit/error/form retention, Calendar/Today/Activity navigation. Hosted API success does not prove these UI interactions. True multiple-browser-tab behavior was not executed. Forced socket disconnect/reconnect was executed successfully through the real hosted transport; DOM/app recovery across an actual browser network interruption remains unverified. Residual risk: DOM wiring, cross-tab cache/session synchronization, transport reconnect timing and mutation usability may still differ from component tests.

## Test data and cleanup

Only audit-tagged fixtures were used. Owner `f5ef262f-1ce1-4138-b7b0-526e8d481bdb` and staff `0df82904-3636-4717-a228-9a49c81109ed` used `lom-audit-1194009-{owner,staff}@example.test`; no invitation email was sent. Passwords were generated on the existing runner, never committed or printed; setup used salted hashes and the successful harness deleted its credential file. No frontend secret was added.

The first failed-run bootstrap organization `e39dff35-1d53-4f96-bfbe-e52d78d54041` was removed before the corrected fresh run. The successful operational organization `c4cb279a-f157-4826-bad4-7b8219ca3e3a` contained 2 people, 2 locations, 1 space, 3 bookings, 4 reservations, 8 tasks, 2 checklist items, 1 maintenance issue, 1 invitation, 1 inventory category/item, 2 stock locations/balances, 9 stock movements and 25 activity rows at final cleanup.

Cleanup checked exact organization ID/code and exact user IDs/email/audit metadata, deleted scoped dependent operational rows, then the organization and those two Auth identities in one transaction. No reset or broad table deletion was used. Both users had signed out; zero Auth sessions were observed before identity deletion. Post-cleanup checks returned zero tagged organizations/users. Retained platform audit-log history is not application test data and was not purged. Issued access JWTs are not intrinsically invalidated by deleting an Auth user; removal of memberships/organization makes application RLS scope empty.

A final fresh lifecycle used owner `2547e619-bf87-4dc3-b8e3-d56c3db0610b`, staff `9ae18821-244c-4950-b7c7-2655b6794d7f`, and organization `caaa2597-2521-47af-91ea-1dfd7306118f` with the same audit-only emails/tag after the previous identities were deleted. That run created 2 locations, 1 space, 2 bookings, 3 reservations, 6 tasks, 2 checklist items, 1 maintenance issue, 1 invitation, 1 inventory category/item, 2 stock locations/balances, 5 stock movements and 20 activities. Both users signed out (zero sessions). The same exact-ID/code/email/metadata guard was applied before deleting these fixtures and identities. Final SQL confirmed zero tagged users/orgs and zero associated identities, locations, bookings, tasks, movements or activities. Successful hosted execution removed its runner credential file.

## Final validation

The supported gate is rerun after integration and cleanup on the final commit. CI first executes the two native concurrency scenarios in a disposable cluster, verifies cleanup, then runs all six required commands. The hosted mutation step has been removed; normal CI never creates hosted test users/data. Local final source validation also ran: real Bun1.4.0 install (277 checked installs, no changes), lint, Bun 115/115, Vitest 115/115 in 10 files, build, and bun audit with zero vulnerabilities across 336 packages. The suite includes 51 SQL regressions, 5 mounted-provider lifecycle cases and 3 inventory transport-failure cases. Build retains the existing approximately 663kB chunk warning; test-renderer/config deprecations remain informational.

Before/after evidence remains preserved: original base 47 added cases produced 16 pass / 31 fail; NaN existing-RPC regressions failed before its constraints; Location INSERT RETURNING failed before C1 and passes after. These are actual reproductions, not speculative findings. `git diff --check` is included in final review. No test/constraint was weakened to obtain green validation.

## Completion ledger and merge decision

All original audit areas are accounted for in the findings, hosted matrix, preserved integrity checks and blocked-gate descriptions. Remaining acceptance gaps are browser UAT/multiple tabs/actual DOM stale-data removal, browser recovery after network interruptions and C2's unexplained initial Realtime timeouts. The Auth password-protection warning observed during UAT remains recorded even though the final empty-project scan returns zero lints.

**Do not interpret this report as an end-to-end PASS or an unconditional safe-to-merge recommendation. Keep PR #4 draft while these residual acceptance risks remain.** The authorized migration/integration work and cleanup were executed; the unavailable gates have exact attempts and residual risks documented. No merge or frontend deployment was performed.

Completion under the user's A/B criterion: executable non-browser requirements are verified/fixed; browser requirements are explicitly environment-blocked after the documented attempts, with their residual risks retained. This closes the audit execution/reporting work without claiming unavailable browser evidence.

ACCEPTED LIMITATIONS from the existing design: visible-tab membership revalidation can take up to 30 seconds absent focus/events; hidden tabs revalidate on visibility return, while database denial is immediate. Distinct stock RPC requests are not exactly-once operations. Noncanonical descriptive CRUD logging can be missed on a client interruption. These are not newly granted waivers for the outstanding gates.
