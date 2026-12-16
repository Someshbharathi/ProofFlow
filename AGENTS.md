# Agent instructions

Before beginning work, read `docs/ai/PROJECT_STATUS.md`, `docs/ai/BLOCKERS.md`, and `docs/ai/HANDOFF.md`.

- Preserve existing user changes. Inspect Git status before editing; never discard, stash, reset, or overwrite user work. Commit and push only validated, reviewed milestones that belong exclusively to the completed task and are authorized by the supervisor.
- Never expose credentials, secrets, tokens, private keys, or connection strings in chat, logs, tests, or documentation.
- Never silently weaken authentication, authorization, or row-level security (RLS).
- Execute routine development and testing independently. Prefer small, reviewable changes and verify implementation through relevant tests.
- Update project documentation after completing tasks, keeping verified implementation distinct from unverified, planned, and blocked work.
- Request supervisor approval before destructive operations, live database mutations, production deployments, or major architectural changes.
- Never claim a task succeeded without supporting evidence. Record commands and results, including failures and environment limitations.
- Continue independent, unblocked work when another task is blocked.
- Do not apply database migrations or mutate production data without explicit supervisor authorization.

## Authorized autonomous development and Git workflow

The supervisor has authorized autonomous implementation of the local ProofFlow escrow MVP and routine commits/pushes for completed milestones. This authorization does not permit production database changes, production deployment, public-chain transactions, live fund movement, force-pushes, or merging into `main`.

### Development loop

- Read `docs/ai/PROJECT_STATUS.md`, `BLOCKERS.md`, and `HANDOFF.md` before new work. Continue the existing queue in dependency order and do not repeat completed work.
- Prioritize a verified end-to-end local escrow payment over unrelated features or cosmetic changes. Use only synthetic accounts, a disposable Supabase stack, a disposable Solana local validator, and local test keys/funds.
- Preserve `.env.local` and all existing credentials. Do not print or document secret values. Load disposable local credentials only into the process that needs them; verify every Supabase and Solana endpoint is loopback before starting the app or authorizing a transaction. Fail closed on any non-local endpoint.
- For browser acceptance, resume the original disposable stack by ID as documented in `docs/ai/DEMO_RUNBOOK.md`. Preserve the paired ledger and use the isolated child-process runner. Distinguish the Playwright test adapter from the Phantom extension.
- Never weaken auth, RLS, wallet verification, signature checks, attestation expiry/replay defenses, or finalized-chain reconciliation to get a demo passing. Client submission and confirmation are not proof of settlement; only verified finalized chain state can reconcile accounting.
- Validate each milestone, inspect its full diff and staged files, scan for secrets, and update status, roadmap, blockers/decisions as relevant, handoff, and demo instructions before committing.

### Git workflow

- The supervisor explicitly authorized Conventional Commit commits and pushes to the verified GitHub development branch. This supersedes the earlier prohibition on routine commits/pushes, but only for complete, validated, reviewed milestones.
- Verify `origin` points to the intended ProofFlow GitHub repository and verify the current branch/ref before pushing. Work on a dedicated development branch such as `development/proofflow-mvp`; keep `main` stable. Never push to an unverified remote or merge into `main` without separate approval.
- Classify existing modified and untracked files before staging. Stage only files reviewed and needed for the completed milestone. Do not use `git add .`. Keep `.env*`, credentials, keys, local DB dumps, validator artifacts, logs, `.bak` files, and generated output out of commits.
- Before commit: run applicable validation, `git diff --check`, inspect both staged and unstaged diffs, inspect staged file names, and perform a secret scan. Do not commit incomplete work as a finished milestone.
- After commit, push only to the verified development branch, verify the remote ref/commit, and record commit hash, branch, push result, validation, and limitations in the handoff.
- If authentication or network access prevents a push, preserve the local commit and record that it is awaiting push. Before retrying an interrupted push, inspect local and remote refs. Never force-push, rewrite shared history, bypass protection, or trigger an unauthorized deploy through CI.

### Separate approval boundaries

The local MVP authorization permits local database writes, synthetic users, disposable local validator transactions using test funds, and local signing keys. Separate approval remains required for administrator/system-wide changes, licensing acceptance, production DB/history mutations, deployments, public-cluster transactions, live funds, production signer governance, and changes that grant refund/dispute/recovery authority.
