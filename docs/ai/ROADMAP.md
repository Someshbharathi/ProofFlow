# Roadmap

## Phase 5 current gate

The supervisor-approved appeal interim design preserves the seven-day appeal filing window, permits one appeal, requires all three arbiters to agree within 14 days, and moves failed quorum to `UNRESOLVED` without a transfer. Principal remains locked in that terminal fallback pending a separate financial policy choice. Recommend a two-participant signed settlement restricted to recorded participants, or an explicitly appointed replacement panel; do not automatically execute an old award or default refund.

Local validation at this checkpoint: application tests 65/65, Rust workspace 12/12 (10 unit, 2 program), pgTAP 59/59, typecheck, lint, and optimized build passed. The new migration is applied only to the pinned disposable local stack. Local runtime credential rotation, extended dispute/appeal browser acceptance, real Phantom interaction, and authenticated production schema reconciliation remain open. Devnet remains preparation only.

Updated: 2026-12-18 (Asia/Kolkata)

## Phase 5 active work — 2026-12-18

1. Obtain a financial policy decision for failed appeal quorum. The implemented 14-day appeal round is unanimous and one-shot; no quorum records `UNRESOLVED` with principal held and no transfer. Recommend settlement only when both recorded participants sign amounts to participant destinations, or keep the hold until a separately appointed independent panel resolves it. Do not add an automatic default transfer.
2. Complete local credential rotation through a supported Supabase stack process, then run dispute, appeal, inactivity, governance suspension and signer-rotation browser acceptance on a fresh paired local ledger. Preserve existing volumes and validator ledgers.
3. Continue the P0 Devnet readiness pack and authenticated production read-only reconciliation. Do not send public transactions or mutate production history/schema.
4. Keep external AI disabled while obtaining independent review of the three synthetic label disagreements and the private key; retain the ₹10 cumulative cap and ₹8 notice threshold.
5. Complete hackathon feature, README, architecture, install/deploy, demo and judge-question materials after the P0 security and acceptance gates.

Validated Phase 5 interim change: inactivity escalation now enters the ordinary dispute vote path after a seven-day response window, and legacy `REVIEW` holds can still be voted. Evidence and limits are in [the Phase 5 audit](PHASE5_SECURITY_AUDIT.md). Application (63), Rust contract (10), pgTAP (56), typecheck and lint passed; the updated SBF artifact was built offline to a separate temp directory. No public deployment occurred.

Phase 4 local integration is verified: lifecycle controls, finalized receipt indexing, 56 pgTAP assertions, the full local browser lifecycle, and offline Rust tests pass. Next work is read-only production schema/history reconciliation and separate real-Phantom readiness. Production migration, public deployment, live-fund and external AI gates remain closed.

## Phase 4 local track

Contract and validator checks passed. Integrate finalized receipts and dashboards, verify recovery, then evaluate extension readiness. Retain the public deployment and production migration gates.

## Design gates

The lifecycle and Devnet specifications are prepared for [supervisor review](SUPERVISOR_DECISIONS.md). Implement no new cancellation, refund, arbitration, rent or recovery authority without explicit approval. The local adapter remains the verified demo path.

## Phase 3 progress

- Completed local evaluation metadata storage, reviewer RLS, synthetic-only transport and offline benchmark, recovery by public signature, a transient dispute draft and notification accessibility. PostgreSQL regression passed 49/49 and browser acceptance passed 4/4. The isolated SDK 3 typecheck failed, so the SDK is unchanged.
- Pending approval are the external synthetic pilot, lifecycle implementation, real Phantom acceptance and public testing. The production object comparison requires a verified read-only session.

## Complete and verified locally

1. **Local escrow service MVP:** disposable authenticated Client/Freelancer flow, wallet ownership challenges, assignment, escrow initialization, deposit, milestone submission/advisory evaluation/approval, release, finalized reconciliation, replay/idempotency and authorization failures passed in the local end-to-end harness. The transactions used only a loopback validator and synthetic accounts.
2. **Escrow decoder and API corrections:** Anchor ProtocolConfig discriminator and allocated zero padding are handled; numeric milestone values are read as text to preserve exact amounts; wallet challenge expiry retains clock-skew headroom; reconciliation uses PostgreSQL's unqualified `LEAST` expression with a follow-up corrective migration for databases that already applied the original version.
3. **Local database:** nine migrations reconstruct in the isolated Supabase stack; pgTAP passes 38/38; the intentional failed-migration rollback test confirms failed DDL and history are rolled back. This is local-only evidence.
4. **Application and contract validation:** typecheck, ESLint, 40 application tests, production build, Rust tests (4/4) and Anchor integration tests (29/29) pass. One pre-existing SQL lint warning remains.
5. **Local transaction evidence:** the tested run recorded 10,000,000 lamports allocated/deposited/released and a completed escrow. See `DEMO_RUNBOOK.md` for the signatures and the later limitation on RPC transaction-history retrieval.

## Phase 2 local acceptance — 2026-12-17

- All four browser tests pass, including synthetic interruption recovery, responsive layout, origin handling and complete settlement. The runbook preserves the receipts. Real Phantom requires separate approval.
- The mock-only provider contract, strict validation and proposed benchmark are ready for review. Retain the local checklist. Monitor the four moderate transitive audit findings.

## Blocked or awaiting a supervisor decision

1. **Production schema/history reconciliation:** live history relation is absent and no authenticated read-only connection is currently available. The existing PRE1-PRE9 snapshot is not a full migration-by-migration comparison. No history baseline can be proposed as applied without more evidence.
2. **Production migration execution:** NO-GO. Prepare the reviewed read-only baseline and backup/rollback gate first, then request separate approval for any production history or schema mutation.
3. **Financial lifecycle authority:** refunds, mutual cancellation, disputes/resolution, expiry, inactive participant recovery, account closure, rent and production signer governance remain proposals in `SUPERVISOR_DECISIONS.md`. No fund-moving authority was added.
4. The offline AI adapter runs with mocks only. The proposed pilot requires separate approval.

Keep local test settlement clearly separated from production, public-chain deployment and actual payment. Do not weaken RLS or signer requirements to clear a blocked item.
