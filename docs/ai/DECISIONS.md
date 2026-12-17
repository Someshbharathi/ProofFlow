# Decisions and constraints

- Product is an early milestone marketplace/escrow foundation; demo balances and activity must remain clearly identified as illustrative.
- Phantom connection and Devnet balance display are separate from signing transactions or transferring funds. Do not claim wallet cluster verification when the provider does not expose it.
- Existing profile role checks, server-side dashboard authorization, project/milestone validation triggers, and RLS are security boundaries. Preserve them.
- The official Supabase CLI migration system is the authoritative mechanism for future ProofFlow migrations. `supabase` is pinned as a project dev dependency. This decision does not authorize a live migration, migration repair, or history mutation.
- The escrow database migration is not authorized for application. Keep it NO-GO until the live schema is reconciled, a safe baseline for existing schema is approved, local transaction/rollback behavior is verified, and the supervisor separately approves the live operation.
- Never seed or fabricate `supabase_migrations.schema_migrations` history. The live relation is absent; investigate the prior mechanism and preserve uncertainty where it cannot be proven.
- Supervisor authorization covers local disposable database mutation, isolated local validator transactions, and routine commits/pushes on a verified development branch. It does not authorize production database/history changes, deployment, live-chain settlement, destructive operations outside disposable test resources, force pushes, or merges to `main`.
- The development branch is `development/proofflow-mvp`, based on remote `main` at `feaace6`. Commit `ed58cc2` was pushed and the branch tracks `origin/development/proofflow-mvp`. Local commits may proceed for validated milestones; never force push or merge to `main`.
- Keep the untracked wallet-provider backup out of commits; do not delete it without separate authorization. It is not byte-identical to the current file, so do not treat it as a redundant exact copy.
- Use a shared streamed JSON reader for wallet endpoints. Challenge input is capped at 1024 bytes and verification at 4096 bytes; do not parse these untrusted bodies with unbounded `request.json()`.
- Keep Node's experimental type-stripping warning visible in test output rather than suppressing it. The project test script uses it because the test suite imports TypeScript directly and no test-runner dependency is configured.

## Implementation decisions — escrow milestone finalization

- Read Postgres `numeric` milestone amounts as text before converting to integer lamports. Converting a JSON number could round a large/exact amount; preserve decimal values through the conversion boundary.
- Decode the Anchor `ProtocolConfig` account using its generated account discriminator. Anchor account allocations may contain zero-filled capacity beyond serialized fields; accept only zero padding and continue rejecting nonzero trailing data.
- Keep wallet challenges below the database's five-minute maximum (4 minutes 30 seconds) to allow for host/database clock skew. The challenge remains single-use and bounded by database validation.
- PostgreSQL `LEAST` is an expression and must not be referenced as `pg_catalog.least`. Migration `202612140002_fix_reconciliation_least.sql` applies a narrow function-definition correction for local or future databases where `202612140001` is already recorded. It does not mark or mutate production migration history.
- The local escrow controls now require the connected key to equal the verified assigned Client wallet before initialization, deposit or release. The first status request is represented as loading, and wallet mismatch is explained to the user.
- The local E2E harness is tracked and exposed as `npm run test:escrow:e2e:local`. It rejects non-loopback HTTP targets and reads test credentials only from the invoking process environment. Run it only against disposable local services; synthetic records remain in that disposable database.
- Escrow finality is established at test time through finalized transaction confirmation, finalized transaction verification and database reconciliation. The current validator may later stop returning old transaction details; persist the captured evidence as historical local test evidence and do not imply that a missing historical lookup is fresh confirmation.

## Phase 3 engineering decisions — 2026-12-17

Keep the provider behind a synthetic-only Node entry point with a reviewed approval gate. Store reviewer-private evaluation metadata without raw text. Keep the in-app bell on existing recipient RLS and mark-read RPCs. Count all unread items on mount, window focus, menu open and read acknowledgement, and show the latest ten. Payment and dispute notifications remain future work. Draft notes are page-local and cannot open disputes.

Retain the working SDK following failed isolated compatibility checks. Recovery accepts a public signature through the existing verification endpoint. It cannot sign, resubmit, change accounts or bypass finalized reconciliation.

## Phase 2 verification — 2026-12-17

- Pin the original disposable stack identity across branch changes. Obtain local fixture sessions in memory without resetting existing passwords. Use only synthetic users on the loopback stack.
- Hold a submitted signature before awaiting confirmation. Keep actions disabled during uncertainty. Only a matching finalized failure or verified reconciliation clears the pending transaction. Check wallet message integrity and verify the program, derived address and project digest before showing finalized account status.
- Keep evaluation advisory. An already cancelled request never reaches the provider. Unsupported positive scores, whitespace citations, malformed responses and upstream error details fail closed. A no-evidence result uses a local summary. Exact excerpts still require human judgment.
- Retain the current Solana SDK pending a compatible patch or a separately reviewed migration. Approval of lifecycle design or the synthetic benchmark is independent of production deployment.
