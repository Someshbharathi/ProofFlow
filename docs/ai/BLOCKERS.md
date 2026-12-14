# Blockers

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
