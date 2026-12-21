# ProofFlow hackathon guide

## Current demo status — 2026-12-21

ProofFlow is ready for a reproducible **local synthetic demonstration**. The local browser suite passes 6/6; it exercises role onboarding, verified test wallets, project assignment, finalized escrow payment, cancellation/refund/closure, dispute response, replay protection and responsive receipts. Client/Freelancer dashboard SOL totals now come from finalized receipt-backed history, and admin project counts are live. The wallet is a Playwright test adapter, not Phantom; do not describe these local signatures as Devnet activity. Timed appeal/no-quorum/inactivity/governance recovery is supported by ProgramTest coverage but is not part of the browser demo. The application is not ready for public deployment or production funds.

Latest code validation passes TypeScript, ESLint, 80/80 application tests, optimized build, Rust workspace 19/19, Anchor 29/29, and the local lifecycle harness. See the [runbook](DEMO_RUNBOOK.md) for the verified stack and validator ports. This is not independent security certification.

Updated: 2026-12-21

## Product in one sentence

ProofFlow helps a client and freelancer agree on milestone work, submit and review deliverables, and settle approved work through a participant-authorized Solana escrow whose receipts reconcile only after finalized chain evidence.

The verified demo is local-only. Use synthetic accounts, the disposable Supabase stack, the loopback validator, and the Playwright test-wallet adapter. Never present mock dashboard balances as escrow accounting. Never present the deterministic checklist as model output.

## Feature inventory

| Area | Current behavior | Demo evidence |
| --- | --- | --- |
| Onboarding and access | Supabase-authenticated Client/Freelancer profiles; role checks and assigned-project access | Local synthetic accounts |
| Project workflow | Create project and milestones, accept an assignment, track submission and revision | Browser demo data |
| Private deliverables | Private Storage, assignment-aware policies, short-lived signed download URLs | Local review workflow |
| Wallet ownership | One-time challenge, wallet signature verification, same-origin checks | Playwright test-wallet adapter |
| Escrow lifecycle | Agreement open/accept, deposit, Client-approved release, mutual cancellation/refund, dispute and response | Current-code disposable validator |
| Financial records | Finalized chain transaction and post-state validation before receipt reconciliation; replay and duplicate guards | Six passing browser tests; 64 pgTAP assertions |
| Advisory evaluation | Deterministic local requirement checklist; reviewer history is private; Client separately decides approval | Offline, synthetic text only |
| Arbitration and governance | Dispute quorum, appeal bound, inactivity and signer governance in the isolated Anchor program | Rust ProgramTest and Anchor suites; some browser scenarios remain open |
| Bilateral recovery | For unresolved principal, both original participants sign exact allocation and destination terms | Rust/Anchor tests; if either refuses, principal remains held |

## Technology stack

- **Next.js App Router, React, TypeScript:** dashboards, authenticated server routes, wallet flow and local acceptance UI.
- **Supabase Auth and PostgreSQL:** sessions, roles, project workflow and receipt projections; row-level security limits participant access.
- **Supabase Storage:** private deliverables with participant and assignment checks.
- **Solana and Anchor:** escrow account state machine, participant signatures, arbiter quorum, governance controls and vault accounting.
- **Playwright:** browser acceptance using synthetic accounts and a test-wallet adapter. It is not Phantom extension testing.
- **Node test runner, Cargo and Anchor tests:** application, database, program and integration regression suites.

For the component diagram and accounting boundaries, see [ARCHITECTURE.md](ARCHITECTURE.md). For port correction, local service start and demo reset rules, see [DEMO_RUNBOOK.md](DEMO_RUNBOOK.md).

## Security architecture

1. The server authenticates the Supabase session and derives project membership and the verified wallet. Client-supplied IDs do not establish participant authority.
2. Wallet challenge messages are single-use, bounded, origin-checked and signature-verified. APIs return unsigned transactions for participants to sign.
3. The program checks signer identity, account relationships, lifecycle phase, allocation, revision, council epoch, short authorization expiry, quorum and rent reserve.
4. Destinations are fixed to recorded participants. Refund destinations are the original Client; release destinations are the recorded Freelancer. Mutual settlement requires both participant signatures on the exact escrow, allocation, shares and participant accounts.
5. Only finalized transaction evidence and matching post-state can update the receipt projection. Replayed signatures, stale revisions and duplicate accounting are rejected or idempotently reconciled.
6. Disputed or failed-quorum funds remain held. Arbiters cannot settle while governance is suspended. Administrators and AI have no unilateral transfer path.
7. RLS and narrow server-side RPCs protect project, submission, evaluation and receipt data. Deliverables remain private. Secret keys stay server-side and local runtime settings are process-scoped.
8. Evaluation output is advisory. It cannot approve a milestone, sign a transaction, or authorize a payment.

This is a bounded code and local-test review, not independent audit work, production verification, or security certification.

## Local installation and verification

Requirements: Node.js 20.9+, npm, WSL Ubuntu-24.04, Podman, the pinned disposable Supabase stack and the approved local Solana validator. Follow [DEMO_RUNBOOK.md](DEMO_RUNBOOK.md) for exact stack ID, loopback ports, validator ledger and startup sequence.

```powershell
npm install
npm.cmd run validate
```

For the currently verified local browser suite, run the isolated runner from PowerShell with the disposable stack and current-code validator described in the runbook. The runner loads fresh local Supabase runtime values only into its child process. Do not use the production-targeted `.env.local` for local acceptance. Do not reset or replace old ledgers or the stopped Supabase volume. The deterministic checklist does not make an external AI request.

Current local evidence: 80/80 application tests, typecheck, ESLint and optimized build; Rust 14 unit + 5 program tests; Anchor 29/29; pgTAP 64/64 (last run 2026-12-19); lifecycle harness; six Playwright tests. Delayed appeal/quorum, failed-quorum, inactivity and governance recovery still lack browser acceptance. ProgramTest uses controlled Clock fixtures; no production deadline bypass was added.

## Deployment preparation

Deployment is not authorized by this guide. The Devnet plan must remain a checklist until separately approved. Before any public transaction or deployment, confirm the network genesis hash, program ID and IDL match, deployment payer and upgrade authority are disposable, governance signers and recovery procedure are documented, rent/test-SOL estimate is reviewed, and an independent verifier can confirm the deployed program and explorer link. Never use a production signer or real funds. See [PHANTOM_DEVNET.md](PHANTOM_DEVNET.md) and [ANCHOR_SETUP.md](ANCHOR_SETUP.md); do not execute a deployment command without separate approval.

## Three-minute product demo

**0:00-0:25 — Problem.** Show the ceramics-studio brief and two milestones. Explain that project budget and approval are separate from escrow deposits and paid amounts.

**0:25-0:55 — Two-sided workflow.** Show the synthetic Client and Freelancer views, accepted assignment and linked milestone. Call out which records are live local data.

**0:55-1:25 — Deliverable review.** Submit the responsive launch-page note as the Freelancer. Run the local deterministic checklist as the Client. Say clearly: “This is offline text matching, not an AI model, and it cannot approve or pay.”

**1:25-2:05 — Funding and payment.** Open and accept the local agreement, fund the milestone, record explicit Client approval, sign with the test adapter, then show the finalized receipt and on-chain balances. Distinguish finalized settlement from a submitted transaction.

**2:05-2:35 — Safety.** Show the denied unauthorized action or stale replay. Explain participant-bound destinations, independent chain checks and idempotent receipt reconciliation.

**2:35-3:00 — Boundaries.** Show mutual cancellation/refund and exact rent closure if the environment permits. Mention that unresolved disputed funds stay held if quorum fails and participants do not both consent. Phantom, public deployment and production reconciliation are not claimed.

## Five-minute presentation

**0:00-0:40 — Why milestone payments fail.** A client and freelancer may disagree about what is complete, while a transfer UI rarely explains which obligations remain funded or why a payment was released.

**0:40-1:20 — Product.** ProofFlow pairs a project workflow with a separate on-chain escrow lifecycle. Acceptance, deliverable review, escrow funding and payment are distinct actions with distinct authorities.

**1:20-2:10 — Architecture.** Walk through browser and Supabase identity, unsigned transaction construction, participant wallet signing, Anchor account constraints, finalized-chain verification and receipt reconciliation. Point to the architecture diagram.

**2:10-3:20 — Demo.** Show project assignment, submission, the offline advisory checklist, explicit Client approval, funding, finalized milestone payment and receipt totals. State that the checklist is deterministic and local.

**3:20-4:15 — Financial safety.** Explain participant-only destinations, principal conservation, replay checks, three-arbiter quorum, bounded appeal, suspension behavior and bilateral settlement for unresolved principal. If either participant refuses, the hold remains; there is no admin or AI payout override.

**4:15-5:00 — Evidence and next steps.** Report local suite results and limitations. Next: finish controlled-time browser acceptance, test with disposable Phantom wallets, complete authenticated read-only production comparison, then seek separate Devnet deployment approval. Do not claim production certification.

## Judge questions and technical answers

**Is the checklist an AI model?** No. The verified demo uses deterministic local text matching. External AI is disabled pending private API configuration and independent label review. Evaluation is advisory and has no financial authority.

**How do you know a payment happened?** A submitted signature is not enough. The server verifies a finalized transaction and matching account state before recording a receipt; duplicate reconciliation is idempotent and stale revisions are rejected.

**Can an administrator withdraw escrow funds?** No. Transfers are constrained to recorded participants and authorized state transitions. Mutual settlement requires both participants to sign exact amounts and destinations.

**What happens if arbiters cannot resolve an appeal?** Funds stay held. Either recorded participant can propose an exact split, but the other must sign. If one refuses, no payment or closure occurs.

**Does milestone approval release funds automatically?** No. The Client approval records work review; a separate participant-authorized escrow transaction releases funds.

**Is the browser test using Phantom?** No. It uses synthetic identities and a Playwright wallet adapter. Real Phantom extension acceptance is still pending accessible browser support and disposable wallet setup.

**Is this deployed to Devnet or production?** No. The demonstrated escrow uses a disposable local validator. Production schema reconciliation is read-only and awaiting authenticated access; no public transaction or deployment was performed.

**What is the largest remaining technical limitation?** Browser coverage does not yet advance chain time through appeal, failed quorum, inactivity and governance recovery. These have controlled-clock program tests; the local validator fixture needs a practical time-warp path before claiming browser acceptance.

## Limitations and roadmap

- Local integration is verified; production database history, schema and RLS have not been reconciled.
- Phantom extension interaction and public Devnet deployment are unverified and gated.
- Appeal quorum failure and participant non-cooperation can leave principal held indefinitely. There is no unilateral recovery path.
- Browser acceptance for delayed arbitration/appeal, failed quorum, inactivity and governance recovery remains open.
- Dashboard sample earnings and balances outside the receipt-backed escrow view remain illustrative.
- External AI evaluation remains disabled. The local checklist is not a model and its labels have not received the required independent review.

Roadmap: finish safe time-controlled browser acceptance; prepare isolated Phantom extension tests; complete authenticated read-only production comparison; rehearse Devnet verification and rollback without submitting a transaction; then request separate approval for any public deployment. See [ROADMAP.md](ROADMAP.md) and [BLOCKERS.md](BLOCKERS.md).
