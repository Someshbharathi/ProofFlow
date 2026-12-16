# Roadmap

Updated: 2026-12-15 (Asia/Kolkata)

## Complete and verified locally

1. **Local escrow service MVP:** disposable authenticated Client/Freelancer flow, wallet ownership challenges, assignment, escrow initialization, deposit, milestone submission/advisory evaluation/approval, release, finalized reconciliation, replay/idempotency and authorization failures passed in the local end-to-end harness. The transactions used only a loopback validator and synthetic accounts.
2. **Escrow decoder and API corrections:** Anchor ProtocolConfig discriminator and allocated zero padding are handled; numeric milestone values are read as text to preserve exact amounts; wallet challenge expiry retains clock-skew headroom; reconciliation uses PostgreSQL's unqualified `LEAST` expression with a follow-up corrective migration for databases that already applied the original version.
3. **Local database:** nine migrations reconstruct in the isolated Supabase stack; pgTAP passes 38/38; the intentional failed-migration rollback test confirms failed DDL and history are rolled back. This is local-only evidence.
4. **Application and contract validation:** typecheck, ESLint, 40 application tests, production build, Rust tests (4/4) and Anchor integration tests (29/29) pass. One pre-existing SQL lint warning remains.
5. **Local transaction evidence:** the tested run recorded 10,000,000 lamports allocated/deposited/released and a completed escrow. See `DEMO_RUNBOOK.md` for the signatures and the later limitation on RPC transaction-history retrieval.

## Active work

1. **Commit and push milestone:** implementation and documentation are under review. Commit only the reviewed tracked files, verify staged contents and secrets, then push normally to `development/proofflow-mvp` and record the result.
2. **Browser acceptance:** not completed. A prior Escape interrupted interactive Computer Use, and renewed permission was explicitly withheld. No browser automation framework or wallet extension is installed in the project. Follow the manual sequence in `DEMO_RUNBOOK.md` when permitted.
3. **UX stabilization:** initialization now requires the connected Client wallet, and the initial status fetch has a loading state and actionable wallet mismatch guidance. Review this change with the normal application validation suite.

## Blocked or awaiting a supervisor decision

1. **Production schema/history reconciliation:** live history relation is absent and no authenticated read-only connection is currently available. The existing PRE1-PRE9 snapshot is not a full migration-by-migration comparison. No history baseline can be proposed as applied without more evidence.
2. **Production migration execution:** NO-GO. Prepare the reviewed read-only baseline and backup/rollback gate first, then request separate approval for any production history or schema mutation.
3. **Financial lifecycle authority:** refunds, mutual cancellation, disputes/resolution, expiry, inactive participant recovery, account closure, rent and production signer governance remain proposals in `SUPERVISOR_DECISIONS.md`. No fund-moving authority was added.
4. **Live AI provider:** architecture planning exists; no provider, external data sharing or AI-backed decision path is configured.

Keep local test settlement clearly separated from production, public-chain deployment and actual payment. Do not weaken RLS or signer requirements to clear a blocked item.

## Phase 2 continuation update — 2026-12-16

### Completed locally, pending milestone review

1. **Interrupted escrow transaction handling:** local action controls now block duplicate init/deposit/release while a submitted signature awaits reconciliation. Only verified finalized reconciliation success or failure clears the pending signature. Added browser regression coverage for a recoverable initialization.
2. **UX consistency and clarity:** the Client and Freelancer review surfaces use planned-allocation language with funding tracked separately. Workflow/database errors are translated into user-oriented guidance. The full local acceptance test data now describes a realistic sample project and deliverable.
3. **AI evaluation architecture:** a provider-neutral interface, bounds, prompt-injection resistance guidance, structured result validation, evidence checks, timeout, safe error path, process-local rate limit, and history-store interface are implemented with mocked tests. The deterministic evaluator remains the active fallback. No provider is configured or called.
4. **Approval and demo material:** a lifecycle decision matrix and grouped supervisor request are in `SUPERVISOR_DECISIONS.md`. Provider research is in `AI_PROVIDER_COMPARISON.md`. The runbook includes sample work, test account generation, repeat steps, coordinated disposable reset guidance, demo script and outage contingencies.

### Validation and active blockers

- Latest `npm.cmd run validate` passed typecheck, ESLint, 46 tests and optimized production build. Node experimental type-stripping and module warnings remain visible.
- The corrected full Playwright settlement test has not been rerun because WSL access was denied and its isolated Supabase/validator ports were not listening. A mobile viewport assertion is added but not executed. See `BLOCKERS.md`.
- Production per-migration reconciliation is still blocked by unavailable authenticated read-only access and absent migration history. No migration or history change occurred.
- Registry audit refresh failed. No dependency changed. External AI provider evaluation and data transmission remain unapproved.
- Commit d4bd3eb is created locally after validation. Push is pending because GitHub ref verification failed with a port 443 network error. Do not claim remote completion until a later normal push is verified.
