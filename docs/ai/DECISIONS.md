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
