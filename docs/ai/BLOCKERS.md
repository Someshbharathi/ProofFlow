# Blockers

## 2027-01-01 developer-tool activation

- Ponytail 5.4.0 is installed and all three hook scripts passed standalone tests. This current session did not receive Ponytail hook context. Its official trust step requires the normal VS Code Codex `/hooks` screen, unavailable to this execution environment; trust the reviewed hooks and start a fresh thread before claiming activation.
- The eleven selected Addy Osmani skills are installed at `.agents/skills` using Codex's project skill layout and are present in this session's available skill catalog.
- Graphify 0.9.140 is verified and usable. Its code-only graph, ProofFlow queries, and incremental add/remove checks passed. No supervisor or host-system intervention is needed for Graphify.

## Notification browser acceptance — 2027-01-02

- Focused browser assertions now exercise list-load retry, empty state, failed mark-read feedback, and successful retry while checking request counts. The browser runtime requires the isolated Supabase/validator fixture and secret environment variables; the prior status command exposed local auth keys, so do not load or reuse those values. Run this acceptance only after a supported volume-preserving credential rotation path and paired disposable runtime are restored. Current app validation (typecheck, ESLint, 83/83 tests, optimized build) passes; browser assertions remain unexecuted.

## Sanitized runtime inventory — 2027-01-02

- The only local Supabase credential exposure established by retained evidence is generated authentication material printed by `supabase stack status --stack 5ced1e0f`; the exact field/value inventory is not retained and must not be reconstructed by rerunning that command. Treat all auth credentials from that output and any copies in `.env.local` as compromised. Do not use them. No production configuration was accessed or changed.
- Rootless Podman shows the ProofFlow Postgres container stopped, with the preserved `supabase_db_ProofFlow` volume still mounted. It has a stale `0.0.0.0:54322` port mapping in its container configuration. Other Supabase remnants are `Created` containers with loopback mappings. No container was started, removed, or changed.
- Existing validator ledger directories were enumerated by name only; no ledger contents or recovery phrases were read. The old validator recovery phrase remains separately compromised. Do not reuse it or pair an unverified ledger with the application.
- WSL access now succeeds with `wsl.exe -d Ubuntu-24.04 -- true`; rootless Podman 4.9.3 is available. The CLI has no documented supported in-place key rotation path. Do not resume stack `5ced1e0f` using the exposed values. Browser acceptance awaits a fresh, verified local-only runtime using new credentials and a paired disposable validator, while preserving this volume and all ledgers.

## Fresh stack and validator toolchain — 2027-01-02

- Fresh Supabase experimental stack `proofflow-isolated-20270102-a` is ready under `/home/somesh/.cache/proofflow-runtime/`, using Supabase CLI 3.6.0 and rootless Podman. CLI status was parsed in memory; no credential fields or URLs were emitted. All reported service endpoints use `127.0.0.1` and dynamic ports. Migration history matches all 16 repository migrations and pgTAP passes 64/64.
- Current source built to the isolated artifacts directory with installed platform-tools v1.43. Fresh validator ledger `validator-ledger` runs at 127.0.0.1:28100 and has the program loaded at its configured public ID. The genesis-loaded ProgramData has no usable upgrade authority, so council initialization failed. Do not reuse old program keypairs. Resolve a fresh local program identity/authority pairing before escrow acceptance.
- The browser runner now supports validated external WSL cache project and attestor paths. A focused payment test started Next.js with fresh process-only Supabase values but failed during fixture setup waiting for finalized lifecycle status; it did not reach payment or notification assertions. No old runtime was contacted.

## 2026-12-31 recovery gates

- **GitHub:** `github.com` resolves on the Windows host, but TCP 443 fails. Git returns `getaddrinfo() thread failed to start`. `origin` is the intended ProofFlow repository. The live branch refs are unverified; do not push until a live `git ls-remote` succeeds and the development branch is confirmed safe.
- **WSL:** ordinary WSL calls from Codex return `Wsl/E_ACCESSDENIED`; the previously documented scoped elevated check succeeds. Ubuntu 24.04 and rootless Podman 4.9.3 are available, so this is not evidence of a broken host WSL installation.
- **Local services and credential containment:** stack `5ced1e0f` currently reports unavailable. A status command unexpectedly emitted its local auth keys; values are intentionally omitted and must not be reused. Browser tests, migration checks, validator pairing/reconciliation, and the demo are blocked until a supported local key rotation procedure that preserves the existing volume is supplied. No validator ledger or database was changed.

## Dashboard workflow accessibility — 2026-12-31

The Client and Freelancer overview workflow tabs now support keyboard navigation and explicit ARIA tab/panel relationships. Application validation passes 83/83 plus typecheck, lint, and optimized build. Browser regressions were authored but are not verified until service credentials are rotated and the isolated environment is restored.

## Offline AI pilot gate — 2026-12-29

Offline tests now exercise a ₹10 conservative reservation stop and a ₹8 notice that blocks further transport on failure. The pilot remains disabled in code. Two independent label reviews, secure process-only key access, provider/data-use approval, a reviewed upper bound for billing conversion and posted-charge reconciliation are still required before any paid request. No external request or cost occurred. The escrow guard commit `2706559` and earlier local commits await GitHub connectivity.

## Local endpoint guard update — 2026-12-29

The six local escrow handlers and the local attestor now share the strict loopback HTTP guard. A focused browser spec passed 3/3 after the change. This does not resolve the timed-browser, Phantom, production, Devnet, external AI, GitHub connectivity or online audit gates below. Local dashboard commit `24a3ea9` is awaiting push because the live GitHub ref check failed on port 443.

## Dashboard acceptance update — 2026-12-29

The new cross-role fallback and navigation browser case passed, bringing the full isolated suite to 7/7. The generic fallback now enforces the requested role. Local escrow and read-only Devnet wallet labels are distinct. Timed browser journeys, real Phantom, production read-only comparison, public Devnet operations, external AI review, GitHub connectivity and an online dependency audit remain open under the gates below.

## Local recovery update — 2026-12-29

The pinned Supabase stack `5ced1e0f` is healthy again on loopback API 56421, DB 56422 and inspector 28083. Its 16 migrations and pgTAP 64/64 were verified today. The preserved 2026-12-21 validator ledger cannot resume because its latest snapshot is zero bytes; a separate copy with only that zero-byte snapshot excluded later failed discovery. A fresh ledger `phase6-fresh-20261229-01` now runs the current upgradeable program and council on RPC 28011. The local lifecycle harness and full browser acceptance pass 6/6. Keep the original, recovery copy, older ledgers and old stopped Supabase stack intact. GitHub still refuses a port-443 connection, so the three prior commits and this milestone remain local until a live remote-ref check succeeds. Online dependency audit remains unavailable.

Timed financial browser paths, real Phantom, production read-only access, Devnet authorization and external AI review remain gated as described below. The passing local suite does not resolve those gates.

## Current Phase 6 gates — 2026-12-21

- **Local MVP validation:** clear for the documented synthetic demo. Current-code browser acceptance passes 6/6 on loopback RPC 28011; `npm.cmd run validate` passes 80/80 application tests; Rust passes 14 unit plus 5 program tests; Anchor passes 29/29; the local lifecycle harness passes. This is not Phantom or public-chain evidence.
- **Timed financial browser paths:** still open. ProgramTest controls the clock and covers arbitration, appeal, failed quorum, inactivity and governance restrictions. A fresh test-validator `--warp-slot` startup reaches the target slot but leaves finalized block time at current wall time; live RPC `warpSlot` is unavailable (`-32601`). Browser acceptance therefore cannot advance Unix deadline windows with the current validator. No production timeout or authority change is proposed.
- **Supabase evidence:** stack `5ced1e0f` is active on API 56421, DB 56422, inspector 28083. All 16 migrations and pgTAP 64/64 were verified on 2026-12-19 and not rerun in this checkpoint. Keep the old stopped stack/data and all pre-existing validator ledgers preserved. The stalled 27997 ledger was not reset; acceptance used a separate new ledger on 28011.
- **External integrations:** real Phantom interaction still needs an accessible browser and supervisor-provided access to a disposable wallet environment. Production schema/history comparison still needs an authenticated read-only Dashboard SQL Editor session or approved read-only connector. Devnet deployment/public transactions need separate operation-specific approval and an isolated program identity/database. AI remains offline pending independent label review and secure key injection; the approved cumulative budget remains ₹10 with an ₹8 notification threshold.
- **Credential incident:** the old temporary validator phrase remains compromised and must not be reused or disclosed. Prior public loader scans found no active Buffer accounts, but attribution is unresolved without the public account address from the original sanitized output. No account or ledger was closed or deleted.
- **Dependency review:** `npm.cmd audit --offline` completed with 0 reported vulnerabilities from locally cached audit metadata. The online `npm.cmd audit` request to registry.npmjs.org failed, so advisory freshness could not be verified. No independent security certification is claimed.

## Earlier outstanding gates — 2026-12-19

- **Validator incident attribution:** public loader scans of RPC 8999 and 27997 found zero active Buffer accounts, so no live buffer account was observed. The exact exposed key/account cannot be matched without the public account address from the sanitized original output. Do not retrieve or reuse the phrase. Preserve both ledgers; no closure/deletion occurred. If attribution matters, supervisor supplies the public address only.
- **Timed browser lifecycle:** supported ProgramTest clock fixtures cover the underlying arbitration, appeal, failed quorum, mutual settlement, inactivity and governance paths. Browser acceptance is pending. The earlier isolated `--warp-slot` startup remained unavailable after four minutes, so do not retry without new evidence or weaken production deadlines.
- **AI pilot:** official current model/pricing and run controls are documented in `PHASE6_READINESS.md`. Two independent synthetic-label reviews, private key injection and INR-aware cap/alert enforcement are still prerequisites. Zero Phase 6 API calls; offline evaluation remains active.
- **Phantom/Devnet:** no accessible browser is currently available for extension acceptance. No public request/deploy occurred. A separate Devnet program identity/database and exact preflight estimate are outstanding; deployment/test transaction needs separate operation-specific approval.
- **Production schema:** all 16 local migrations are inventoried; production read-only comparison waits on an authenticated Dashboard SQL Editor session shared read-only with this workspace or an approved read-only connector. Supervisor must not send credentials in chat. No production query or mutation occurred.
- **Dashboard host availability:** current access attempt failed with Windows Computer Use `native pipe is unavailable` on two reads; browser inventory says `The browser access host is unavailable`. Make the authenticated SQL Editor accessible to the browser host or attach the approved read-only connector. Exact SELECT-only inventory and NO-GO migration plan are in `supabase/preflight/phase6_production_read_only_inventory.sql` and `docs/ai/PRODUCTION_MIGRATION_PLAN.md`.

## Historical final local acceptance status - 2026-12-19 (superseded above)

- The fresh isolated stack is healthy: API 56421, DB 56422, functions inspector 28083; migration history is 16/16 and pgTAP is 64/64. Port 18083 failed because it falls in the reserved native-service range; the disposable generated config now uses 28083. The old stack and its volume remain stopped and preserved, with old credentials unrotated.
- Six Playwright tests across five specs pass against current code and loopback validator 27997. Coverage includes signature recovery, explicit Client approval and finalized payment, seven-receipt refund/closure, dispute response, replay and responsive layouts. RPC 8999 remains untouched and runs an older deployed program; see the runbook for the fresh ledger setup.
- ProgramTest, Anchor 29/29, application 75/75, optimized build, lifecycle harness and pgTAP have passed. Time-delayed appeal/quorum, inactivity and governance-recovery cases have controlled-clock Rust fixtures but do not yet have browser acceptance. The live RPC has no clock-warp method. A separate-ledger CLI `--warp-slot` restart did not become RPC-ready in over four minutes; its fixture ledger was preserved when stopped. No browser shortcut was added, and on-chain deadlines remain enforced.
- Real Phantom interaction needs an accessible browser and renewed Computer Use permission immediately before extension interaction. Use disposable wallets only.
- Production catalog/RLS reconciliation needs authenticated read-only production access. No production mutation is authorized.
- Devnet configuration is preparation only. Public transactions or deployment require separate approval identifying the operation and test-SOL cost.
- External AI stays offline until its private key and independent review prerequisites are available. Preserve the cumulative INR 10 limit and notify at INR 8; `scripts/ai/review.mjs` remains untracked and untouched.

No production security certification is claimed. Mutual settlement requires both original participants to sign the same allocation, destinations and exact amounts; if either refuses, unresolved principal remains held.

## Current blockers — 2026-12-19

- **Fresh local stack:** resolved. Supabase rejected public functions inspector port 18083 because it falls within reserved 10000–19999. The ignored fresh config now uses verified free port 28083. Stack `5ced1e0f` is healthy at API 56421 and DB 56422; 16/16 migrations are applied and pgTAP passes 64/64. The old stack remains stopped and preserved; its disposable credentials were not rotated.
- **Receipt reconciliation:** resolved locally with forward-only migration `202612190002_supported_lifecycle_receipt_shape.sql`. PostgreSQL lacked `jsonb_object_length`; exact JSONB equality continues to enforce the expected receipt shape. Authenticated seven-receipt browser acceptance passes on validator RPC 8996.
- **Extended browser acceptance:** dispute initiation and participant response now pass in the browser, including held-principal accounting, denied participant refund voting and replay rejection. Multi-day arbitration/appeal/no-quorum, inactivity escalation, governance suspension and mutual settlement remain unverified end-to-end in the browser. Rust state-machine tests and the lifecycle validator harness pass.
- **Real Phantom:** extension interaction has not started because no accessible browser surface is available. Permission is limited to isolated disposable wallets. Never use personal wallets, recovery phrases or real funds.
- **Production comparison:** authenticated read-only schema access is unavailable. Supervisor must expose the intended authenticated production SQL editor/session or an approved read-only connector. No production mutation is authorized.
- **Devnet:** configuration/readiness only. No deployment or public transaction is approved. Obtain separate approval naming the program, operation and estimated test SOL.
- **External AI:** remains offline pending the private key and independent label review. Preserve the ₹10 cap, notify at ₹8, and never allow AI to authorize financial transactions.
- **Old local credentials:** the preserved stopped stack's runtime credentials were not rotated. Fresh stack credentials are separate and used only in the process-scoped local browser runner. No credential values are recorded here.

Historical checkpoint notes below describe earlier states and are superseded where they conflict with this current section.

At the Phase 4 checkpoint on 2026-12-18, the local DB, validator and browser acceptance passed. WSL needed narrowly scoped elevated command execution because sandboxed WSL calls returned `E_ACCESSDENIED`. The pinned stack then had all 13 migrations applied and pgTAP passed 59 assertions. The old Supabase stack is now stopped as recorded below. Phase 4 acceptance used a new disposable ledger on loopback port 8999. Existing ledgers, including `phase4-lifecycle-02` and the original 8899 ledger, remain preserved. The full test used the Playwright wallet adapter, not the Phantom extension. External AI stayed offline.

## Current Phase 5 blocker update — 2026-12-18

### Infrastructure diagnostics — 2026-12-19

- Host-provided WSL verification says Ubuntu-24.04 is running under WSL 2 and `wsl ... -- true` works. In this managed sandbox, ordinary `wsl.exe` still returns `E_ACCESSDENIED`; scoped elevated read-only calls work. No WSL installation or system configuration change is indicated.
- Confirmed available: Podman 4.9.3, rootless crun 1.14.1, netavark, active user `podman.socket`, and HTTP `/_ping` success on the Podman Unix socket. Supabase CLI is 3.6.0. The fresh project config validates; stack ID `5ced1e0f` resolves to the intended project path and Podman runtime. Frozen artifact install succeeds and reports all 12/12 locked images present.
- Capacity and listeners do not explain the failure: WSL filesystem has 898 GB free, WSL memory has about 12.4 GiB available, D: has 66 GB free, and configured API/DB/Studio/analytics/pooler ports are free. No fresh container or network event appeared after full or DB-only startup; the sole listed container is an unrelated, stopped legacy database container with exit 0.
- Full and DB-only `supabase stack start` still exit 1 before any Podman create/network event, even after artifacts are ready. No raw logs, runtime environment, credentials, connection strings, or full inspect data were retrieved. Exact CLI failure remains undiagnosed. Supervisor action: provide the single sanitized CLI error category/message from a host-supported diagnostic, omitting commands, environment, keys, passwords, credential-bearing URLs, and logs. Do not rerun the previous start until that evidence is available.

- Follow-up recovery on the authorized fresh stack: WSL works under narrowly scoped elevated calls; rootless Podman and its API socket work. The config and CLI lock validate, all pinned images are installed, required ports are free, and the stack ID/workdir pairing is correct. Both full and DB-only starts still exit 1 before any new container or network event. Raw startup diagnostics remain prohibited by automatic review; no workaround was attempted. Need a host-provided sanitized CLI failure category to proceed safely.
- The stopped legacy stack remains data-preserved and its credentials remain unrotated. The old API/DB ports are closed; this reduces service availability but does not revoke credentials stored in its retained data.
- Offline review of the preserved untracked `scripts/ai/review.mjs` found a 27-line synthetic-only mechanical label comparison. It has no network call sites, file writes, or common credential-token patterns. It identifies cases 3, 8 and 20 for human judgment; its `expected` labels are draft labels, not independent ground truth. The file remains untouched and untracked.

- The old disposable Supabase stack was stopped by its pinned ID; loopback ports 56321 and 56322 are closed. Its database volume and records remain preserved. Stopping is not credential rotation: old runtime credentials remain in the preserved stack data and must stay out of use.
- A separate project-scoped test config and 14-migration copy use non-conflicting API/DB ports 56421/56422. Native and Podman stack startup both exited unsuccessfully without exposing generated credential output. The stack is not healthy, migrations are not applied, and authenticated browser acceptance cannot resume yet. A status command that could emit runtime credentials was rejected by automatic approval review; I did not retry or route around that restriction. Need a safe, filtered startup diagnostic or a host-supported startup path that reports no credential fields.
- Contract, API, dashboard and DB receipt code for bilateral settlement are implemented, with local application and Rust regressions passing. SQL/pgTAP, validator deployment of the local program, and end-to-end browser reconciliation remain pending until a fresh stack and paired validator path are available.
- Existing validator RPC 8999 and all validator ledgers remain untouched. Phantom extension interaction still awaits an accessible host browser; production comparison still awaits authenticated read-only access. External AI remains offline.

## Current Phase 5 decision gates

- **Failed appeal quorum policy:** bilateral participant settlement is approved and implemented in contract/API/UI source. Application and Rust checks pass; SQL/pgTAP and browser acceptance remain blocked on the fresh stack. Until those pass, treat the flow as unvalidated and keep funds on the unresolved hold when participants do not both agree.
- **Local credential rotation:** not complete. Supabase CLI v3 experimental stack help exposes no dedicated rotation command. Automatic review rejected the existing helper because it would emit credentials; that rejection will not be bypassed. Preserve existing stack data, `.env.local`, and validator ledgers. Browser acceptance against Auth remains paused until a supported safe rotation path is available.
- **Extended browser acceptance:** dispute quorum, appeal, inactivity escalation, and governance suspension/rotation journey remains unrun. Application/Rust/pgTAP suites pass, but do not treat those as browser acceptance.
- **Production read-only reconciliation:** no authenticated production SQL editor/session or approved connector is attached. Supervisor intervention required: open the intended production Supabase Dashboard SQL Editor in an authenticated browser session and make that read-only session available to this workspace, or provide an approved read-only connection through a secure process-only secret store. Do not paste credentials into chat. No production mutation is authorized.

## Phase 5 active blockers

- **Failed appeal quorum:** bilateral participant settlement is approved and implemented in contract/API/UI source. Application and Rust checks pass; SQL/pgTAP and browser acceptance remain blocked on the fresh stack. Until those pass, treat the flow as unvalidated and keep funds on the unresolved hold when participants do not both agree. No backend, governor, or AI payout override exists.
- **Extended browser journey:** delayed arbitration, appeal and inactivity acceptance has not been completed. Current tests cover the state machine and legacy inactivity recovery, but not a browser-driven panel journey. A fresh paired validator ledger and explicit time advancement are required; preserve the existing 8999 and 8899 ledgers.
- **Real Phantom:** no extension interaction has been performed. The supervisor renewed Computer Use permission for isolated disposable-wallet acceptance, but the current Computer Use host reports no available browser or native app. Use only test wallets when available; never request recovery phrases or real keys, and obtain separate approval before public Devnet transactions or deployment.
- **Production reconciliation:** no authenticated read-only production SQL session or Supabase SQL connector is available. The prior PRE1-PRE9 snapshot is partial; the full schema, history, RLS, trigger, grant and catalog comparison against all 13 local migrations remains pending.
- **AI pilot:** external provider calls remain disabled. The preserved local review and deterministic benchmark disagree with draft labels on cases 2, 5 and 7; obtain independent label reviews and the private API key before any approved synthetic run. Preserve the approved cumulative ₹10 cap, notify at ₹8 and stop before exceeding ₹10.
- **Local credential hygiene:** the CLI has no supported dedicated runtime credential rotation command. The old stack has been stopped with data retained, but prior runtime credential values remain in its preserved data and were not rotated. A separate fresh stack has not started. Browser Auth acceptance remains paused. `.env.local`, stack data and existing ledgers remain preserved.

## Phase 4 recovery limits

Appeals, unavailable panel quorum, absent participants on unfunded items, unresolved inactivity, surplus and increased rent can strand funds or rent. Do not bypass them with administrative transfers. Require a separately approved recovery policy, independent key custody and review before any public deployment.

## Phase 3 security and access — 2026-12-17

- The original production inventory is partial. The new single-query inventory was verified locally. No authenticated read-only production channel is attached. No change to NO-GO.
- OpenAI model and pricing are documented publicly. Account entitlements, pilot approval, independently reviewed labels and actual results remain pending.
- npm metadata shows web3.js 1.99.0 is the latest 1.x, requiring jayson ^4.3.0. The installed jayson pins incompatible major ranges for stream-json and uuid. See the [parser](https://github.com/advisories/GHSA-528h-pc64-c93x), [JSONC](https://github.com/advisories/GHSA-hqr4-qq8f-hg3x), [assembler](https://github.com/advisories/GHSA-mjw6-4jj6-33hc) and [UUID](https://github.com/advisories/GHSA-w5hq-g745-h8pq) advisories. Dependency presence alone does not establish exploitability. Preserve loopback RPC restrictions and response bounds.
- Isolated SDK 3.2.1 was installed with scripts disabled under ignored `node_modules/.cache/proofflow-sdk3-phase3`. Its standalone audit had zero findings. A TypeScript paths override in the sandbox found 30 errors across nine source/test files, including bigint account indices, message serialization and wallet/attestation types. Its stake dependency requests Node 24 while this workspace runs 22.14.0. The application dependency and lockfile are unchanged. Keep the four moderate findings open. Require a separate migration branch, compatible runtime, wire-format and signature parity, full browser/contract regression and approval before switching.

## Live Supabase migration gate

- Read-only PRE1-PRE9 checks completed through the authenticated SQL Editor for the intended ProofFlow production project. No live rows or schema were changed.
- PRE1 identified database `postgres`, executing role `postgres`, PostgreSQL 17.11, and `to_regclass('supabase_migrations.schema_migrations') = NULL`. This absent migration-history relation prevents confirming which local migrations are applied or how future migration state is recorded.
- PRE2/PRE3 found `public.create_project_with_milestones(text,text,numeric,date,text[],text,jsonb)` owned by `postgres`, SECURITY DEFINER, empty `search_path`, and EXECUTE for `postgres`, `authenticated`, and `service_role`; no PUBLIC grant was present.
- PRE4 cataloged existing constraints and indexes on projects, milestones, memberships, and wallets. PRE5 found six enabled user triggers; `projects_validate_budget_deadline` and `project_milestones_validate` remain enabled and invoke the existing validation functions.
- PRE6 found RLS enabled on all six target tables and 12 policies on the five user-facing tables. The challenge table has no authenticated policies or grants; `service_role` and `postgres` retain table privileges. Project/milestone policies require role/ownership checks for writes, while wallet reads are user-scoped.
- PRE7 baseline is one project, four milestones, zero projects above 32 milestones. PRE8 found all expected escrow tables/functions absent. PRE9 found all 15 named collision checks false.
- The supervisor selected the official Supabase CLI as the authoritative mechanism for future migrations. CLI v3.6.0 is installed as a pinned project dev dependency and `supabase/config.jsonc` is initialized. This does not clear the live migration gate.
- The live `supabase_migrations.schema_migrations` relation is absent. Catalog evidence cannot distinguish Dashboard SQL Editor/manual execution from another mechanism, and cannot prove every statement in each repository migration was applied. Existing project and wallet relations plus verified project/RPC/trigger state establish schema presence, while PRE8 found escrow relations/functions absent; exact migration-by-migration reconciliation remains incomplete.
- Migration remains NO-GO. No migration, repair, link, or database mutation was performed. Do not run `db push` or `migration repair` on production until the current schema is fully reconciled and a separately approved baseline plan exists. A separate explicit supervisor approval is still required before any live migration or migration-history change.
- Local execution is no longer blocked. Rootless Podman 4.9.3 and Supabase CLI 3.6.0 run in WSL; all seven repository migrations reconstruct successfully, pgTAP passes 31/31, and an intentional migration failure leaves neither DDL nor a history row. Local catalog tests verify RLS enablement, key policy/grant counts, RPC ACL/security, triggers, and constraints. The local lint reports one pre-existing unused-variable warning (`milestone_title` in `start_project_milestone`).
- The latest registry audit reports four moderate advisories, zero high/critical: the `@solana/web3.js` 1.x -> `jayson` -> `stream-json`/`uuid` chain. npm proposes only a major web3.js 3.x upgrade; no compatible narrow fix was applied. PostCSS is pinned to compatible 8.5.35 and is no longer reported.

## Anchor environment

- Resolved: WSL Ubuntu 24.04 has Anchor CLI 0.31.1 and Solana CLI 2.1.0. `cargo fmt --all -- --check`, `cargo check --workspace --tests --locked`, four Rust tests, `anchor build`, and Windows `npm run test:anchor` (29/29) passed.
- The earlier TypeScript simulation failure was caused by manual local validator setup. The program keypair had been reused as its own upgrade authority, aliasing signer and executable-program accounts; a subsequent run also lacked funds for the provider fee payer. A separate disposable local authority, funded on the local validator, made all security assertions pass unchanged. No contract or assertion was weakened.
- WSL lacks Node; the suite ran with the existing Windows Node/npm and workspace dependencies. No system-wide installation or public-cluster transaction occurred.

## Local review item

- `src/components/wallet/wallet-provider.tsx.bak` is an existing untracked backup and is ignored for future commits. It was neither deleted nor modified; a prior heuristic scan found no credential-like assignment but is not a formal secret scan.

## Remaining implementation verification

- Wallet SQL and escrow DB files have been statically reviewed, but deployed wallet RPC definitions and operational semantics remain unverified beyond catalog metadata and RLS/grants.
- Production migration-by-migration reconciliation remains incomplete. The live database history relation is absent, remote access is not currently available through a connected authenticated browser, and schema-object-level comparison still must be performed from read-only live evidence. Do not apply or replay the escrow migration.
- Anchor has no refund/cancel/dispute/close instruction. Deposited or rent-reserve lamports can remain locked in some documented states; this product and recovery limitation needs approved policy and implementation.

## Current local transaction blocker — 2026-12-14

- Application authorization, wallet signing/submission, status and reconciliation paths are implemented and pass application validation. Local database regression passes 36/36 after reconstructing eight migrations.
- Local validator RPC health succeeds, but transaction ingestion did not: a synthetic faucet request timed out with no signature history entry; signed local system-transfer and Solana CLI attempts returned or awaited signatures that remained absent from signature and signer history. Validator metrics show packets dropped before scheduling; the precise cause is not established.
- Four disposable Auth test accounts created before the interrupted integration attempt were counted and deleted. No matching project record or escrow operation was created. No production or remote-chain call was made.
- Do not retry the end-to-end transaction until validator packet ingestion is diagnosed. Preserve the validator ledger and logs as evidence; no successful transaction needs replay or cleanup.
- Production migration reconciliation remains separately blocked by missing migration history and unavailable authenticated read-only access. The production migration remains NO-GO.

## Current state — supersedes the earlier local transaction blocker — 2026-12-15

- A fresh disposable validator on a new ext4 ledger resolved the earlier packet-ingestion setup issue. The authenticated local escrow service flow passed without production data or a remote chain. See the current `DEMO_RUNBOOK.md` evidence and its note that historical transaction-detail lookups later expired from the validator's RPC response.
- The corrected local schema has nine recorded repository migrations. `supabase test db` passes 38/38 assertions. The local-only corrective migration `202612140002_fix_reconciliation_least.sql` repairs the original reconciliation function expression; it does not touch production.
- `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run test` (40 tests), `npm.cmd run build`, `cargo test --workspace` (4 tests), and `npm.cmd run test:anchor` (29 tests) passed in the current validation cycle. Anchor tests used a separate disposable loopback validator and ignored test wallet. The Rust build emitted 16 existing Anchor `unexpected cfg` warnings.
- One implementation UX issue was fixed: initialization now stays disabled until the connected wallet matches the assigned Client. The component also exposes its first-load state and explains a wallet mismatch.
- Browser acceptance remains unverified: do not resume interactive Computer Use without renewed authorization. Project dependencies include no Playwright or Puppeteer installation. The local service harness does not count as browser acceptance; exact manual steps are in `DEMO_RUNBOOK.md`.
- A read-only follow-up can still read the completed escrow account and matching database totals, but the validator RPC no longer returns transaction details for the signatures recorded in the database. The signatures were observed finalized during the passing test run; retain them as historical local-test evidence, not as a current explorer lookup.
- Production reconciliation remains blocked by the missing `supabase_migrations.schema_migrations` relation and unavailable authenticated read-only access. No production migration, history repair, record mutation, or deployment occurred. See `MIGRATION_READINESS.md` for the conditional execution and rollback gates.
- The last successful registry audit reported four moderate and no high/critical advisories, all through the Solana web3.js 1.x dependency chain. A fresh `npm audit --json` attempt in this recovery failed because the npm registry audit request did not complete; npm also could not write its user-cache log. No dependency change was made during the failed refresh.

## Phase 2 browser acceptance — 2026-12-15

- Automated local browser acceptance is established. Real Phantom extension acceptance remains unverified; tested wallet signatures used an ephemeral Playwright adapter and the Devnet RPC request was blocked.
- The complete UI payment flow reached finality and reconciliation. Its test runner first failed only at the wrong expectation that escrow release marks the independent project workflow completed. Read-only DB/validator evidence confirms workflow `in_progress`, escrow `completed`, and milestone payment `released`; the assertion is corrected and the settlement was not resubmitted.
- One earlier initialized-but-unreconciled local escrow was recovered using its existing finalized signature, with zero deposit/release. No second chain transaction was sent. Production migration history/schema reconciliation remains blocked; no live migration or history change was attempted.

## Current gates — 2026-12-17

- GitHub HTTPS, npm audit and WSL worked with scoped access outside the command sandbox. The original stack passed 38 pgTAP assertions. All four Playwright tests passed.
- The validator accepts loopback requests but binds ports 8899, 8900 and 9900 to wildcard addresses inside WSL NAT despite the bind flag. Avoid port forwarding. No firewall or system-wide settings were changed.
- Four moderate npm findings remain in the `@solana/web3.js@1.99.0` → `jayson@4.3.0` dependency chain. Patched versions of `stream-json@1.9.1` and `uuid@8.3.2` fall outside Jayson's ranges. npm proposes web3.js 3.2.1. Track upstream compatibility and retest before upgrading. Zero high or critical findings.
- No authenticated read-only production SQL session is available. PRE1–PRE9 and the absent migration history relation cannot establish applied versions. Follow `MIGRATION_READINESS.md` before any baseline decision. Production remains NO-GO.
- Real Phantom, physical devices, provider benchmarking, AI spend, new financial authority, production governance and deployment remain outside this local acceptance. See `SUPERVISOR_DECISIONS.md`.
