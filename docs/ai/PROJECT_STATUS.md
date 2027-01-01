# Project status

## Notification retry and developer tooling — 2027-01-01

The dashboard notification menu now offers an in-place retry when loading the list fails and reports read-state failures separately. Browser regressions now cover list retry to empty state, read-update failure, recovery, and exactly one request per retry; they are authored but browser-unverified while the isolated runtime is blocked by the prior credential incident. TypeScript, ESLint, 83/83 application tests, and optimized build pass. Graphify incrementally updated to 1,145 nodes and 3,035 edges. The eleven selected skills are discovered in this Codex session; Ponytail hooks remain inactive/unverified here pending trust through VS Code `/hooks` and a fresh thread. Scoped WSL access and rootless Podman 4.9.3 are available. No database or chain state changed.

## Fresh isolated database runtime — 2027-01-02

Created Supabase CLI 3.6.0 experimental stack `proofflow-isolated-20270102-a` under `/home/somesh/.cache/proofflow-runtime/`, with fresh credentials and dynamic loopback endpoints. All 16 migrations match and pgTAP passes 64/64. Current source built to an isolated artifact directory with installed platform-tools v1.43; fresh validator runs on 127.0.0.1:28100 with the program loaded at its configured ID. The genesis-loaded program has no usable upgrade authority, so council initialization failed and the first focused payment browser test stopped before lifecycle/notification assertions. Existing signer files and old ledgers remain untouched. Resolve local program identity/authority pairing before browser acceptance.

## Local developer tooling — 2027-01-01

Graphify 0.9.140 is installed in a dedicated Python 3.12.7 venv and builds the ProofFlow graph entirely locally from 153 code files: 1,144 nodes, 3,033 edges, and 21 SQL source paths, with JavaScript, TypeScript, Rust/Anchor, and SQL in scope. Graphify query and disposable add/remove incremental-update checks passed. Dependencies, generated builds, environment files, logs, docs, and validator ledgers are excluded. Eleven relevant Addy Osmani skills were installed from a verified upstream commit into project `.agents/skills`; `AGENTS.md` explicitly keeps its ProofFlow safeguards authoritative. Ponytail 5.4.0 is installed and its standalone hooks pass, but activation in this current session is still unverified pending trust in the normal VS Code Codex `/hooks` screen and a new thread. See `DEVELOPER_TOOLING.md` and `BLOCKERS.md`.

## Dashboard workflow keyboard access and infrastructure recovery — 2026-12-31

Client and Freelancer dashboard workflow tabs now expose linked tab/panel semantics, roving keyboard focus, and Arrow/Home/End navigation. TypeScript, ESLint, all 83 application tests, and optimized build pass. Browser regression assertions were added but could not run because local service credentials were unexpectedly emitted by a status command and are now treated as compromised.

Recovery diagnosis: Windows DNS resolves GitHub, but a Windows TCP 443 probe fails; Git reports `getaddrinfo() thread failed to start`. The configured origin is the intended ProofFlow GitHub repository, and no URL rewrite or project Git override was found. The live remote refs remain unverified and no push was attempted. Ordinary Codex WSL access returns `Wsl/E_ACCESSDENIED`; the previously documented scoped call `wsl.exe -d Ubuntu-24.04 -- true` succeeds, confirming the denial is execution-environment-specific. Ubuntu 24.04 and rootless Podman 4.9.3 are available. The pinned stack currently reports unavailable. Do not use the exposed local keys or resume that stack until an approved rotation path that preserves its volume is available. No database, validator, production, or public-chain mutation was performed.

## Offline AI budget preparation — 2026-12-29

The disabled synthetic pilot now requires a reviewed INR-per-USD ceiling embedded in its approval and reserves each possible request against both its $0.05 ceiling and the cumulative ₹10 limit before transport. It emits a one-time ₹8 notice; if notice delivery throws, subsequent requests are denied. Mock transport tests cover the threshold, cap, missing usage and failed notice. The local deterministic 20-case benchmark completed with 17 matching draft labels and zero provider requests. No external AI request was made. Independent label review, private process-only key injection, provider/data terms, a verified billing conversion ceiling and posted-INR reconciliation remain open; the `approvedPilot` gate remains `null`.

## Escrow endpoint guard review — 2026-12-29

All six local escrow API handlers, the local attestor loader, browser wallet signer and legacy action panel now use the shared `isLoopbackHttpEndpoint` guard. It requires root-path HTTP loopback URLs without userinfo, query or fragment; the previous checks accepted more URL forms. The shared guard regression covers unsafe forms, and an attestor-loader test checks rejection before key decoding. `npm.cmd run validate` passed TypeScript, ESLint, 81/81 application tests and optimized build after the source edits; `npm.cmd test` passed 81/81 again after the fixture-only change. The focused escrow browser spec passed 3/3, including role navigation and a finalized milestone payment, on the isolated stack and validator. This narrows local configuration exposure; it does not certify production security or add live signing authority.

## Dashboard role and network verification — 2026-12-29

The generic role dashboard fallback now calls `requireRole` before rendering. Browser acceptance verified that anonymous users reach login, a Client cannot render the Freelancer fallback, and a Freelancer cannot render the Client fallback. It also followed each role's fallback link to its implemented finalized transaction screen. The dashboard network control identifies local escrow separately from the read-only Devnet wallet balance and states that finalized reconciled chain state is the payment evidence. The full isolated Playwright suite passed 7/7 on the pinned Supabase stack and fresh loopback validator. This is synthetic Playwright-wallet evidence, not Phantom or a public-chain result.

## Local recovery and browser acceptance — 2026-12-29

Scoped WSL access resumed Ubuntu and pinned Supabase stack `5ced1e0f` without changing its volume or credentials. The generated inspector port remains 28083. Local Auth health returned HTTP 200, the migration ledger contains all 16 repository migrations, and pgTAP passed 64/64. The previously accepted validator ledger at RPC 28011 has a zero-byte latest snapshot and could not resume. A preserved recovery copy briefly served RPC but later failed validator discovery; neither ledger was reset or deleted. A new disposable ledger `~/.cache/proofflow/phase6-fresh-20261229-01` on loopback RPC 28011 loaded the existing upgradeable SBF with the local-only authority. Its council was initialized and `scripts/lifecycle-local.mjs` passed.

`npm.cmd run validate` passed TypeScript, ESLint, 80/80 application tests and optimized build. The full Playwright suite then passed 6/6 on the pinned stack and fresh validator. It uses the Playwright test-wallet adapter, not Phantom. The generic dashboard fallback now links to working sections and accurately distinguishes available local escrow and finalized receipts from pending Phantom acceptance. Online `npm audit` did not return registry data. Timed appeal/quorum/inactivity/governance browser acceptance, real Phantom, production comparison and Devnet remain open. No production, public-chain or external AI operation occurred.

## Current Phase 6 dashboard and acceptance checkpoint — 2026-12-21

Client and Freelancer dashboards now derive SOL totals and recent transactions from participant-visible finalized lifecycle receipts and finalized legacy escrow transactions. Amounts use integer lamports, each lifecycle project is counted from its latest receipt, and legacy projects are excluded when lifecycle receipts exist to prevent double counting. Admin overview counts confirmed-admin-visible project records; it does not expose participant-private financial records or transfer controls. Illustrative financial amounts and mock dashboard transaction rows were removed. `/dashboard` now routes signed-in users to the role dashboard. Empty/error/loading handling remains explicit. New dashboard finance tests cover exact formatting, settlement splits, legacy rows and accounting rejection.

Current validation: `npm.cmd run validate` passes TypeScript, ESLint, 80/80 application tests and optimized build. Locked Rust workspace tests pass 14 unit and 5 program tests; Anchor integration passes 29/29; `scripts/lifecycle-local.mjs` passes on a disposable loopback validator. The full browser acceptance run passes 6/6 across recovery, wallet origin checks, finalized milestone payment, refund/closure, dispute response and responsive receipt presentation. The Playwright test-wallet adapter is not Phantom. Browser suite order was corrected so the responsive receipt test runs after it creates the required closed receipt.

The isolated Supabase stack is active at API 56421, DB 56422 and inspector 28083. Its 16 migrations and pgTAP 64/64 were last verified 2026-12-19; no database changes were made during this checkpoint. Current browser acceptance used a new upgradeable program fixture on loopback RPC 28011 with its own preserved ledger. The previously used 27997 ledger was observed stalled; it was preserved. No production database, public cluster, real funds or external AI were used. Timed arbitration/appeal/no-quorum and governance recovery have ProgramTest evidence but still lack browser acceptance. Phantom, production reconciliation and Devnet remain gated.

The test-validator startup option `--warp-slot 7776000` was verified on a separate disposable ledger: the RPC started healthy and reached that slot, but finalized `getBlockTime` remained at current wall-clock time. The validator JSON-RPC `warpSlot` method returns `-32601 Method not found`. Neither method advances Unix deadline windows during a live browser journey. ProgramTest's explicit `Clock` fixture remains the confirmed method for delayed arbitration, appeal, no-quorum and inactivity coverage. No production deadline was bypassed.

The project is in local MVP integration and reliability work. A reproducible local synthetic demonstration is ready when the documented disposable services are available; public deployment and public hackathon operations are not ready. This checkpoint supersedes earlier infrastructure and test statements below where they conflict.

## Historical Phase 6 readiness checkpoint — 2026-12-19 (superseded by the 2026-12-21 checkpoint above)

Read-only upgradeable-loader scans of loopback RPC 8999 and 27997 found no active Buffer accounts. This does not conclusively identify the account created by the earlier exposed temporary validator phrase. No phrase was reused, no account or ledger was closed/deleted, and all existing evidence remains preserved. The remaining attribution step needs only the public account address from the original sanitized output; never retrieve or share the phrase.

Time-dependent lifecycle transitions remain covered by supported ProgramTest clock fixtures, but browser acceptance remains pending because the validator RPC has no reliable browser-facing clock control. A prior isolated `--warp-slot` startup exceeded four minutes without RPC readiness and was stopped with its ledger preserved. No deadline bypass was added.

AI remains offline and cumulative API spend is unchanged. Current official docs list `gpt-6-luna` at Standard short rates of $0.10/M input and $0.50/M output; independent review of the 20 synthetic labels, secure process-only key injection and a hard INR-aware cost stop remain prerequisites. No external model request was made.

Devnet and Phantom are preparation-only. Local program identity is not isolated for Devnet; the release manifest, separate authority/payer/attestor, exact current SOL estimate, isolated database and accessible browser are required before any separately approved public operation. Production read-only comparison was attempted but blocked: the Windows Computer Use helper had no native pipe and the browser host reported unavailable. No production query was run. A SELECT-only inventory pack and migration-specific NO-GO plan are in [production migration readiness](PRODUCTION_MIGRATION_PLAN.md) and [the SQL inventory](../../supabase/preflight/phase6_production_read_only_inventory.sql).

## Historical final local acceptance checkpoint - 2026-12-19 (superseded above)

The isolated Supabase stack `5ced1e0f` is healthy on loopback API 56421 and DB 56422; its generated functions inspector uses 28083 after correcting the reserved 18083 port. All 16 repository migrations are applied and pgTAP passes 64/64. The old stopped stack, its volume and records, `.env.local`, and validator RPC 8999 are preserved; the old stack credentials were not rotated.

Current-code browser acceptance passes 6/6 tests across five specs using synthetic users and Playwright test-wallet adapters on disposable validator RPC 27997: signature recovery after browser restart; client and freelancer onboarding, funding, advisory-only offline evaluation, explicit Client approval and finalized milestone payment; seven-receipt cancellation/refund/vault closure; dispute/response with held principal and replay denial; and finalized account accounting at 320/390/768 px. The validator at 27997 uses fresh ledger `~/.cache/proofflow/phase5-acceptance-20261219-03`; RPC 8999 remains unchanged because its deployed program is an older binary. These tests are local acceptance, not Phantom extension tests.

`npm.cmd run validate` passes typecheck, ESLint, 75/75 application tests and optimized production build. Rust passes 14 unit and 5 program tests; Anchor integration passes 29/29; lifecycle local harness passes; pgTAP passes 64/64. ProgramTest controlled-clock fixtures cover delayed arbitration, one-time appeal, failed quorum hold, bilateral settlement, inactivity and governance constraints. Those deadline-dependent scenarios have not been accepted through the browser. A separate-ledger CLI `--warp-slot` restart did not become RPC-ready in over four minutes; its fixture ledger was preserved when stopped. No application deadline bypass was added. This is not production security certification.

External AI remains offline; the untracked `scripts/ai/review.mjs` is preserved. Phantom extension acceptance, authenticated read-only production reconciliation and public Devnet deployment remain blocked or unapproved. See the latest handoff, blockers and demo runbook for commands, limits and remaining gates.

Last updated on 2026-12-21 (Asia/Kolkata)

## Current verified Phase 5 checkpoint — 2026-12-19

The fresh disposable Supabase stack `ProofFlowPhase5Fresh` (`5ced1e0f`) is running on API `127.0.0.1:56421` and DB `127.0.0.1:56422`. Startup failed because the generated functions inspector public port was 18083, inside the reserved 10000–19999 range. The ignored project config now uses available port 28083; all other configured public ports were checked for that range. API health returned HTTP 200 and the DB accepted `pg_isready` and Windows loopback TCP checks. The old stack remains stopped with its volume intact; its credentials were not rotated. `.env.local` and all existing validator ledgers were preserved.

All 16 repository migrations are applied to the fresh stack; the complete pgTAP suite passes 64/64. A forward-only receipt-writer fix removes unsupported `jsonb_object_length` calls while preserving strict JSON object equality. Authenticated Playwright acceptance passes 2/2 specs: the seven-receipt lifecycle and the dispute/response journey against the fresh stack and disposable validator RPC 8996. The dispute journey verifies the unresolved principal remains held, participant refund voting is rejected, replay is rejected, and receipt accounting stays unchanged. Existing RPC 8999 was not used or changed.

`npm.cmd run validate` passes typecheck, lint, 75/75 application tests and optimized build. Rust passes 14 unit and 3 program tests. The lifecycle-local validator harness passes. Rust state-machine tests cover dispute quorum, bounded one-time appeal, failed quorum hold, mutual settlement consent/conservation, inactivity and governance constraints. A full browser journey through time-delayed quorum, appeal, inactivity, suspension and mutual settlement has not yet been run. This is not production security certification. Phantom extension, authenticated production read-only schema reconciliation, Devnet deployment and external AI remain blocked or unapproved; AI requests remain offline.

The latest recovery and test evidence is in [handoff](HANDOFF.md); next steps and limitations are in [blockers](BLOCKERS.md) and [demo runbook](DEMO_RUNBOOK.md).

Historical snapshot from 2026-12-18; the current checkpoint above supersedes the infrastructure, migration and browser statuses here.

## Mutual settlement implementation — 2026-12-18

The approved unresolved-appeal fallback is implemented locally: either recorded participant may offer or replace a split, and only the other recorded participant can confirm it. The signed command commits to the escrow, allocation, both participant destinations and exact Client/Freelancer shares. Destination accounts remain constrained by the agreement; no admin, arbiter or AI path can settle. Offers move no funds. Confirmation transfers only that unresolved allocation's tracked principal, preserves case evidence, votes and completed payments, and permits closure only when every allocation is terminal. If a participant refuses, the principal remains held. The seven-day appeal window and 14-day unanimous appeal quorum are unchanged.

Governance suspension now blocks direct arbiter votes at the contract boundary. Application tests pass 73/73, `npm run typecheck`, lint and optimized build pass, and Rust passes 14 unit plus 2 program tests. Partial settlement no longer blocks later funding or release. The SQL migration and pgTAP suite are authored but not applied or executed. Browser acceptance for dispute, appeal, failed quorum, mutual settlement and inactivity is still pending.

The old disposable Supabase stack was stopped through its pinned ID; its volume and records were retained. Ports 56321 and 56322 are closed. The old disposable runtime credentials were not rotated and remain in the preserved stack data. The fresh stack config targets ports 56421/56422 and validates. Infra diagnosis confirms Ubuntu 24.04 WSL works with scoped elevated access, Podman 4.9.3 rootless and its API socket work, the CLI is 3.6.0, all 12 locked images install, and configured ports/resources are available. Nevertheless `supabase stack start` and DB-only start exit 1 before any fresh container/network event. No fresh runtime credentials, database migrations or Auth browser acceptance are verified. Do not claim rotation or fresh-stack recovery. Existing validator RPC 8999 remains untouched. `scripts/ai/review.mjs` remains unmodified and untracked.

Recovery follow-up (2026-12-19): host confirmation says Ubuntu 24.04 WSL 2 is healthy; ordinary sandbox WSL invocation still gets `E_ACCESSDENIED`, while scoped elevated commands work. Podman 4.9.3 rootless API ping passes, Supabase CLI 3.6.0 config validation and frozen artifact install pass, and all 12/12 locked images are present. Disk/memory are ample and configured ports are free. Full and DB-only starts still exit 1 before any new container or network event. The exact CLI failure is not known. Do not capture raw startup output or logs; request a host-provided sanitized CLI error category (no command, env, credential values or connection strings) before trying another correction. The offline review of the preserved AI script found synthetic-only checks and no network or write operations; it remains unchanged.

## Phase 5 security and recovery progress — 2026-12-18

The supervisor approved a local bounded appeal design. One appeal remains available during the original seven-day period; appeal quorum is unanimous among the three registered arbiters within 14 days. Repeated appeals are rejected, completed payments are preserved, and failed quorum records `UNRESOLVED` without moving principal. This is a fail-closed interim policy, not fund recovery: principal can still remain held indefinitely if no quorum forms. A separate financial policy decision is required before implementing a mutual participant settlement or replacement-panel recovery. See [Phase 5 security audit](PHASE5_SECURITY_AUDIT.md).

Migration `202612180001` is applied to the pinned disposable local stack; its ledger contains all 13 migrations. pgTAP passes 59/59, application tests pass 65/65, typecheck/lint/optimized build pass, and Rust passes 10 unit plus 2 program tests. The expanded delayed browser journey and new validator deployment have not run.

Credential rotation remains blocked. The experimental Supabase stack CLI provides no dedicated runtime credential rotation command. The existing helper that emits runtime credentials was rejected by automatic review, and that rejection will not be bypassed. Existing stack volumes, records, `.env.local`, and validator ledgers remain preserved. Authenticated browser acceptance stays paused until a supported rotation path is available. Production read-only schema reconciliation still needs an authenticated session.

The focused review before the supervisor's appeal approval found that appealed principal had no bounded panel resolution. The approved interim design now bounds review, but unavailable quorum still results in a held `UNRESOLVED` allocation pending a separate financial policy. Do not claim appeal recovery or production security certification. See [Phase 5 security audit](PHASE5_SECURITY_AUDIT.md).

Fixed inactivity escalation so it enters normal arbitration after the 30-day notice period and gives the other participant a final seven-day response window. Existing `REVIEW` accounts from the prior local program revision remain vote-resolvable. Rust regression coverage checks new and legacy paths. The application tests (63/63), typecheck, lint, Rust workspace (10/10), local pgTAP (56/56), and offline SBF build pass. SBF output went to a new temporary directory; the validator program was not replaced.

The WSL diagnosis found sandboxed `wsl.exe` calls return `E_ACCESSDENIED`; read-only WSL inspection succeeds with a narrowly scoped elevated invocation. The existing WSL service and Ubuntu 24.04 distribution are running. The pinned Supabase stack is healthy, all 12 migrations are applied locally, and validator RPC 8999 reports healthy. Existing ledgers were not changed. Browser acceptance for time-delayed dispute, appeal and inactivity paths remains incomplete. Real Phantom interaction has not started; request renewed interactive permission immediately before extension use.

Offline AI review of the preserved, untracked `scripts/ai/review.mjs` checked 20 fixed examples and found three draft-label disagreements (2, 5, 7). The deterministic benchmark scored 17/20, with zero external requests and zero cost. External AI remains disabled pending the private key and independent label review. No authenticated production SQL connection is attached, so production reconciliation is still unavailable and read-only only.

## Phase 4 local integration verified — 2026-12-18

The isolated WSL environment was accessible with a narrowly scoped elevated command; no WSL installation, distribution, service configuration or existing ledger was changed. The original Supabase stack was restarted by its pinned ID. API health returned HTTP 200 and its DB port accepted TCP. All 12 repository migrations, including `202612170002` and `202612170003`, were already present in the local migration history; no migration was pending. The complete pgTAP suite passed 56/56.

A new disposable validator ledger at `~/.cache/proofflow/phase4-lifecycle-recovery-20261218` ran on loopback port 8999 with its local faucet on 9999. The pre-existing `phase4-lifecycle-02`, the 8899 ledger and all other ledgers were preserved. `scripts/lifecycle-local.mjs` passed its governance, rejection, cancellation, refund, close and surplus checks. The Phase 4 browser journey passed: it finalized open, accept, deposit, milestone release, mutual cancellation, Client refund and vault close; verified seven receipt revisions, exact 20,000,000 lamports deposited, 10,000,000 released, 10,000,000 refunded, exact rent return, participant denial and replay handling. The pending-signature recovery fix retains the submitted public signature and retries reconciliation through finality.

Latest validation: `npm.cmd run validate` passed typecheck, lint, 60/60 tests and optimized build; offline Rust workspace tests passed 10/10; local pgTAP passed 56/56; lifecycle validator and Phase 4 browser acceptance passed. External AI evaluation remained offline. Production databases, public clusters, live funds and deployments were not used.

## Phase 4 isolated program

New agreements support separate acceptance, mutual cancellation, allocation disputes, inactivity, quorum awards, threshold attestor rotation and exact vault rent return. Local validator and Rust evidence in [handoff](HANDOFF.md). No change to existing v1 escrows or production.

## Phase 3 design review

The [lifecycle specification](PHASE3_LIFECYCLE_SPEC.md), [Phantom checklist and Devnet plan](PHANTOM_DEVNET.md) and [supervisor ballot](SUPERVISOR_DECISIONS.md) are ready. No lifecycle power, network configuration or public deployment was added.

## Phase 3 local implementation — 2026-12-17

The local checklist now writes private summary counts for the reviewer. A separate Node pilot uses only the 20 fixed synthetic examples and is locked pending approval. The local baseline matched 17 draft labels. No external model has been measured. The release workflow remains independent.

The recovered-signature form, draft-only dispute notes and notification menu passed local browser checks. The test wallet received 10,000,000 local lamports after human approval and finalized reconciliation. See [current demo](DEMO_RUNBOOK.md) and [pilot controls](AI_FEATURE_PLAN.md). Prior sections are historical.

## Phase 2 closure

- Development branch synchronized through `b2c7969`, including `d4bd3eb` and `b6d6039`. See the latest handoff for subsequent commits.
- Original isolated Supabase stack and ext4 validator restored. Local pgTAP passed 38/38. Playwright passed 4/4, including restart recovery, mobile layouts, same-origin handling and a finalized 0.01 SOL synthetic payment. Three release authorization failures were verified. See [runbook evidence](DEMO_RUNBOOK.md#browser-receipt--2026-12-17-ist).
- The provider adapter runs with mocks only. The deterministic checklist remains active locally. See [pilot terms](AI_PROVIDER_COMPARISON.md) and [financial decisions](SUPERVISOR_DECISIONS.md).
- Production schema comparison requires authenticated read-only access. Real Phantom and physical devices remain unverified. Four moderate dependency findings remain. All earlier entries below describe historical states.

## Historical record through 2026-12-16

## Verified in repository

- Next.js App Router application with TypeScript, React, Tailwind, Supabase SSR/Auth, and Solana web3 dependencies.
- Role dashboards, project/milestone workflows, Phantom public-key connection, and read-only Devnet balance paths are present.
- The Anchor escrow workspace is separate and is not connected to frontend/Supabase escrow flows.
- A tested client helper now decodes the pinned escrow account layout, derives PDAs, builds unsigned initialize/deposit instructions, and classifies RPC signature status. A reusable escrow status card covers loading, pending, confirmed, finalized, failed, unavailable, and inconsistent presentations. These pieces are not wired to live project escrow reads or transaction submission; initialization also requires the program's separate backend Ed25519 attestation.
- Wallet challenge and verification request bodies are bounded before JSON parsing; `typecheck`, `test`, and `validate` scripts are available.
- Wallet registration/verification and escrow foundation migrations are local untracked files; migration filename order is not proof they were applied.
- Official Supabase CLI 3.6.0 is installed locally for Windows and in WSL; `supabase/config.jsonc` validates under both binaries with PostgreSQL major version 17, migrations enabled, and seeding disabled. Rootless Podman 4.9.3 runs the isolated local Supabase database stack in WSL.
- A blank local reset reconstructed all seven repository migrations, and the local migration ledger records all seven in order. `supabase test db` passed 31/31 pgTAP assertions; a synthetic failed migration rolled back both its DDL and its history row. Production migration history remains absent and must not be inferred from local history.
- `supabase db lint --local --level warning` completed with one warning: `public.start_project_milestone` declares but never reads `milestone_title`. No error was reported.
- Read-only PRE1-PRE9 checks completed in the authenticated ProofFlow Supabase SQL Editor. PRE6 found 12 policies across five core tables; all six inspected tables have RLS enabled. The challenge table has no authenticated policy or grant and grants access only to `service_role` and owner `postgres`.
- The project creation RPC is owned by `postgres`, is security-definer with an empty search path, and grants EXECUTE to `authenticated` and `service_role`; the existing project/milestone validation triggers are enabled. PRE9 reports no expected-name collisions. The expected `supabase_migrations.schema_migrations` relation is absent.
- Anchor 0.31.1 / Solana 2.1.0 format, locked checks, 4 Rust tests, and SBF build passed in WSL. Windows `npm run test:anchor` passed 29/29 on a disposable local validator with the test authorization configured correctly.

## Unverified implementation

- Wallet registration/verification, password recovery, OAuth diagnostics, admin Supabase client, and escrow identity/accounting code have local static/type/test evidence but have not been verified against their deployed Supabase RPC definitions or policies.
- Production Solana program/provider configuration and live chain state are unverified; tests used only a disposable local validator.
- The applied status of individual local migration files cannot be established because the expected Supabase migration history relation is absent. Live schema inspection shows expected base and wallet relations and no escrow relations/functions; this does not prove the old execution mechanism or that every statement in each migration completed.

## Planned or incomplete

- End-to-end escrow initialization, deposit, milestone release, refunds, and dispute flows across UI, server, database, and Solana are not integrated.
- Refund, cancellation, dispute, recovery, and account-close instructions do not exist in Anchor; authority and lifecycle decisions remain open.
- AI-backed functionality is not implemented. Some accounting/admin dashboard values remain illustrative.

## Blocked

- Escrow migration is NO-GO until the full live schema and existing migration baseline are reconciled, a proposed baseline is reviewed, and the supervisor separately approves the live operation. Local CLI reconstruction, catalog regression, and transaction rollback checks now pass. PRE6 is complete. Production migration-history access remains unresolved because the history relation is absent and no authenticated browser/Dashboard session is attached in the current environment.

## Source of truth

See `ARCHITECTURE.md`, `ROADMAP.md`, `DECISIONS.md`, `BLOCKERS.md`, and `HANDOFF.md`. `ANCHOR_SETUP.md` documents the resolved local test setup issue. The README remains the user-facing setup and feature guide.


## MVP execution update — 2026-12-14

### Verified in this execution

- Added deterministic deliverable evaluation and a same-origin authenticated API that reads submissions through the caller's RLS client. It does not read uploaded file contents, call an external provider, approve work, or authorize payment. The client review card exposes this local checklist with advisory-only labeling.
- Added server-only local Ed25519 attestation helpers for initialization and milestone release. The signer loader is disabled in production and requires loopback Supabase and Solana endpoints. No signer key is stored in source or emitted in logs.
- Added unsigned milestone release instruction construction and ProtocolConfig decoding, including the explicit client signer and validated nonce/expiry fields. Identity validation rejects projects that are not `in_progress`.
- Added a local-only release authorization route. It derives Client identity from the authenticated assignment, requires an approved and funded milestone, compares indexed accounting and allocations with owned on-chain accounts, verifies the configured trusted attestor, and returns a client-signable transaction with a 100-slot expiry. It does not broadcast or record settlement.
- `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run test` (35 tests), and `npm.cmd run build` passed. Existing Node experimental type-stripping/module warnings remain.
- The isolated native Supabase stack API health and database port probes passed. Earlier recorded local evidence: seven migrations reconstructed/applied to the local stack, 31/31 pgTAP assertions passed, and synthetic migration rollback left no DDL/history entry.

### Incomplete / blocked queue

1. Local browser E2E is ready but not run. `.env.local` targets a non-loopback project and was not used. The Next process needs disposable stack-generated credentials before creating synthetic users and testing Auth/RLS.
2. App escrow integration remains incomplete: initialization/deposit authorization, wallet transaction submission, signature registration, escrow status reads, and finalized chain-to-database reconciliation are missing. The release authorization route is not yet connected to a wallet UI or confirmation workflow.
3. Production migration-by-migration reconciliation and a proposed baseline remain blocked by missing production history and unavailable authenticated read-only access. No live mutation or remote chain action occurred.
4. Dispute, refund, cancellation, recovery, account close, and production signer governance remain open supervisor decisions.

## Recovery and evidence — 2026-12-14

The previously interrupted work did not leave an active install or migration. The original local Podman database and its volume were preserved. A separate disposable native Supabase stack `ProofFlowMvp` is healthy on its dedicated local ports; its temporary project configuration is under ignored `supabase/.temp/flow-mvp/`. The checked-in `.env.local` is non-loopback, so it was deliberately not used for local MVP traffic.

One CLI help probe and one status-help probe failed before printing useful output because the CLI attempted to write user-profile telemetry outside the workspace. These probes made no configuration or database changes. Next build completed successfully. No credentials, production data, or remote provider data were read into documentation.

## Escrow integration and recovery update — 2026-12-14

This update supersedes the earlier “integration incomplete” list above for initialization, deposit, release authorization, wallet submission, status reads, and database reconciliation.

### Verified

- Added loopback-only APIs for Client-authorized initialization and deposits, approved-milestone release authorization, authenticated escrow status, and finalized transaction reconciliation. Transaction builders return unsigned legacy transactions; only the connected Client wallet signs and submits through the explicitly configured loopback RPC. Production builds and non-loopback endpoints cannot use the local signing/submission flow.
- Reconciliation requires a finalized successful legacy transaction, a matching Client fee payer/signature, exactly one ProofFlow escrow instruction, expected program accounts, the project’s assigned and verified wallets, source milestone allocations/approval, and current owned escrow account state. The service-role RPC writes a finalized transaction atomically and idempotently; the route then compares database totals and allocations against the decoded chain account.
- Client project details now expose the local-only escrow controls for initialization, full remaining allocation deposits, approved milestone releases, finality/reconciliation feedback, and refreshed status.
- Added the `202612140001_finalized_escrow_reconciliation.sql` migration and expanded local pgTAP checks. The isolated Supabase stack records eight reconstructed migrations; `supabase test db` passed 36/36 assertions, including the new RPC security/ACL checks.
- `npm.cmd run validate` passed typecheck, lint, 39 tests, and optimized production build. Node’s experimental type-stripping/module warnings remain.
- An attempted browser/API end-to-end run created four disposable Auth users before the validator transfer step. No test project was created. The four exact synthetic accounts were removed after verifying the missing project marker.

### Still blocked or unverified

- End-to-end validator transaction submission did not pass: the validator returned a signature, but it remained absent from signature history and the signer balance history; Solana CLI confirmation failed. A separate faucet request also timed out without a recorded transaction. No escrow initialization/deposit/release transaction was reconciled, so the browser-to-database-to-validator journey is not verified.
- Production migration-by-migration schema reconciliation and a proposed baseline remain blocked by the missing production migration-history relation and unavailable authenticated read-only session. No production mutation occurred.
- Refund, cancellation, dispute, recovery, account close, and production signer governance remain outside the approved implementation scope.

## Finalization update — 2026-12-15

This section supersedes earlier statements in this file that the application escrow journey was not integrated or that local transaction ingestion was blocked.

### Verified in this milestone

- The local application service E2E completed with synthetic Client/Freelancer users and test-only wallets on the isolated Supabase stack and loopback Solana validator. It covered wallet challenge verification, project assignment, initialization, deposit, milestone submission and advisory evaluation, Client approval, release, finalized reconciliation, idempotent reconciliation, and negative authorization/replay cases. This was service-level acceptance, not browser acceptance.
- Historical local evidence recorded an escrow allocation, deposit and release of 10,000,000 lamports each. The escrow program account and database reported completed/released state; the Freelancer received the 10,000,000-lamport milestone amount. Transaction signatures and balance details are in `DEMO_RUNBOOK.md`. A later read-only RPC lookup no longer returned transaction-detail records for those signatures, so those signatures are documented as evidence captured during the run.
- The protocol config discriminator, Anchor zero-filled account capacity, exact numeric conversion and database `LEAST` function expression were corrected. Migration `202612140002_fix_reconciliation_least.sql` repairs the function where `202612140001` was already applied. Local regression assertions increased to 38.
- The isolated Supabase stack records nine repository migrations and pgTAP passes 38/38. A synthetic failed migration was previously verified to roll back both DDL and its history row.
- Latest validation passed: `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run test` (40 tests), `npm.cmd run build`, `cargo test --workspace` (4 tests), and `npm.cmd run test:anchor` (29 tests). The Rust suite emits 16 existing Anchor configuration warnings. A clean transaction-detail report could not be re-captured after local RPC history stopped returning the signatures.
- The escrow UI's initial status now shows loading, and the initialization action requires the connected wallet to match the assigned Client identity. The UI explains missing or mismatched Client wallet state.

### Still unverified or blocked

- Browser sign-in, Phantom connection and the escrow UI transaction journey have not been tested. Do not resume interactive Computer Use without renewed authorization; Playwright/Puppeteer are not installed. The exact manual acceptance steps are in `DEMO_RUNBOOK.md`.
- Production remains read-only and unreconciled per migration. The production migration-history relation is absent; prior object snapshots are incomplete. Do not infer migration status or seed/repair history. Live migration execution remains NO-GO.
- The financial lifecycle policies in `SUPERVISOR_DECISIONS.md` remain proposals. No refund, cancellation, dispute, recovery or close instruction was implemented.
- Advisory npm findings remain four moderate and zero high/critical in the latest reported registry audit, all in the Solana web3.js 1.x dependency chain. No forced or major upgrade was applied.
- A fresh `npm audit --json` check during finalization could not reach the registry audit endpoint; npm also could not write its user-cache log. The previously successful audit counts remain the last verified registry report, not a new current result.

## Phase 2 browser acceptance update — 2026-12-15

### Verified in the isolated browser environment

- Added exact-pinned `@playwright/test` 1.66.0, project-local Chromium 1259, a loopback-enforced Playwright config, and a PowerShell runner. The test server is loopback-only, uses one worker, blocks non-local requests, and returns a deliberate HTTP 503 for the Devnet balance request.
- The automated wallet adapter is confined to Playwright tests. Ephemeral wallet private keys remain in the Node process; only a public authorization flag and public transaction signature survive page reload in session storage. This is **automated test-wallet acceptance**, not real Phantom extension acceptance.
- The browser journey reached Client/Freelancer signup and login, role dashboards, signed wallet ownership checks, project publication, invitation/assignment, escrow initialization and deposit, milestone submission, advisory evaluation, Client approval, release, and reconciliation.
- The full browser process exited nonzero on an incorrect expectation that escrow release changes the separate project workflow status to `completed`. Read-only local DB and validator verification confirmed workflow status `in_progress`, escrow lifecycle `completed`, milestone payment `released`, 10,000,000 allocated/deposited/released lamports, three finalized DB transactions, three finalized validator transactions, and a matching program-owned escrow account. The test expectation is corrected; the payment flow was not repeated.
- Added and passed a focused recovery browser test. It found an earlier finalized synthetic initialization without DB reconciliation, restored its retained public signature after browser restart, and reconciled it without resubmitting. This local escrow is initialized with zero deposited/released lamports. One other pre-initialization project remains without an escrow row/account.
- Added and passed a focused completed-payment UI browser test. It checks accurate settled-state and planned-allocation copy. The screenshot evidence is in ignored `test-results/`; traces are disabled to avoid storing authentication/session material.
- UX fixes: confirmed local signatures survive reload until reconciliation; status presentation reflects confirmed then reconciled states; project planning amounts no longer say “not funded” after settlement; finalized copy states that chain and database accounting match. Retry polling now waits between attempts.
- Added `scripts/run-local-browser-acceptance.ps1` to load disposable local settings into process memory without echoing or saving generated credentials. `.env.local` was not used for local traffic.

### Validation and limits

- Focused recovery and completed-payment UI tests each passed 1/1. TypeScript typecheck and ESLint passed after the implementation. The full UI settlement completed, while the runner’s final project-status assertion was corrected after read-only evidence; no second full settlement was run.
- Browser testing used synthetic users, local airdrops, and the local validator. No Phantom extension, Devnet balance, production authentication, remote database, live chain, or production schema was tested.
- The disposable local stack retains synthetic test data: ten matching profiles, three browser projects, two escrow records (`initialized` and `completed`), and one pre-initialization project with no escrow.

## Phase 2 continuation — 2026-12-16

### Verified in the current local worktree

- Added a provider-neutral advisory evaluation contract with bounded input validation, prompt separation for untrusted project text, strict structured output checks, evidence-grounded feedback and summary, abortable provider timeout, safe provider errors, per-user process-local rate limiting, and a content-free history-store boundary. The authenticated checklist route remains deterministic, clearly labelled and disabled in production. No provider SDK, API key or external call was added.
- Added mocked regression tests for request bounds, adversarial prompt content, invalid output, source evidence, provider failures, timeouts and rate limits. `npm.cmd run validate` passes typecheck, ESLint, 46 tests and optimized production build after correcting a Node 22 type-stripping incompatibility. An initial full validation attempt stopped at the test failure before build, then the focused test suite passed.
- Closed a confirmed escrow duplicate-submission UX gap. A saved unreconciled transaction signature disables new initialization, deposit and release actions until reconciliation returns finalized success or failure. Added a pending explanation and user-facing database/workflow error messages. Allocation labels on both Client and Freelancer review views now clarify that actual funding is tracked separately.
- Expanded browser tests with a guard that verifies a pending signature prevents another initialization and a 390px mobile viewport overflow assertion. The payment journey uses a realistic ceramics-studio sample project and deliverable.
- Added a consolidated lifecycle approval matrix, current provider comparison, and reproducible demo sequence with synthetic account behavior and outage guidance. See `SUPERVISOR_DECISIONS.md`, `AI_PROVIDER_COMPARISON.md` and `DEMO_RUNBOOK.md`.
