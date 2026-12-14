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
