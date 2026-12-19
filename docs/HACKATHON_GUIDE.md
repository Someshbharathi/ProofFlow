# Hackathon demonstration guide

Updated: 2026-12-19

This guide distinguishes verified local behavior from planned work. Run the demo only with synthetic accounts, the pinned disposable Supabase stack, and a disposable local validator. The Playwright wallet adapter is not the Phantom extension. Dashboard sample balances are illustrative. No production database, public cluster, live funds or external AI provider is part of the demo.

## Feature inventory

| Feature | Status |
| --- | --- |
| Role-based Client, Freelancer and Admin dashboards | Implemented; local Auth flow tested |
| Project creation, applications/invitations, assignment and milestones | Implemented; local database and browser tested |
| Private milestone files, versioned submissions, review and revision | Implemented with Storage RLS; local flow covered |
| Wallet ownership challenge | Implemented; local synthetic wallet flow tested |
| Local escrow open, accept, fund, approved release and finalized receipt | Verified in the local seven-receipt browser journey |
| Mutual cancellation, tracked Client refund, vault close and rent return | Verified locally with exact accounting assertions |
| Stale replay and duplicate receipt rejection | Verified in contract, database and browser checks |
| Dispute, 2-of-3 arbitration, inactivity and signer governance | Contract implementation and unit/program coverage; extended browser journey pending |
| Appeal review and recovery | One appeal remains within seven days; 3-of-3 arbiters must resolve within 14 days. Failed quorum holds principal in `UNRESOLVED`; bilateral participant settlement is implemented, but extended browser acceptance remains pending |
| Deliverable evaluation | Deterministic offline advisory only; not an AI model and never financial authority |
| Real Phantom extension and mobile wallet | Not verified; permission was renewed for disposable test wallets, but Computer Use currently has no available browser host |
| Devnet deploy and production database rollout | Prepared as gated plans; neither has been executed |

## Technology stack

- Next.js App Router, React, TypeScript and Tailwind CSS for the web application.
- Supabase Auth, PostgreSQL, Storage, RLS and narrow security-definer functions for identities, projects, milestones, private deliverables and finalized receipts.
- Anchor and Rust for the isolated Solana escrow program; Solana web3.js for transaction construction and finalized-state verification.
- Playwright for synthetic browser acceptance and a deterministic local checklist for advisory deliverable evaluation.

## Architecture and security

The browser authenticates with Supabase and requests an unsigned local transaction. The Client or Freelancer's wallet signs it. The program independently enforces participant, arbiter, governor, state, amount, account, deadline, revision and destination constraints. A server route may attest only the approved initialization/release payload; it cannot sign for the Client. After finality, the verifier decodes the transaction and current program state before the narrow database writer records an immutable receipt. Database approval alone never proves settlement.

Private files stay in a non-public bucket and use participant/assignment-aware Storage RLS. Wallet ownership challenges are bounded, one-time and signature-verified. The deterministic evaluator is advisory; it cannot approve milestones, sign transactions or authorize payments. See the [architecture](ai/ARCHITECTURE.md), [security audit](ai/PHASE5_SECURITY_AUDIT.md), and [financial decisions](ai/SUPERVISOR_DECISIONS.md).

An appeal now has a one-shot 14-day unanimous panel round. Failed quorum remains fail-closed with no transfer, but principal stays held pending a separately approved settlement or replacement panel. No production-security certification is claimed.

## Local installation and verification

1. Use the existing isolated Ubuntu 24.04 WSL and Node 22 toolchains. Do not reinstall WSL or replace the pinned local stack.
2. Install locked project dependencies with `npm ci` only when needed.
3. Start or resume the exact fresh disposable Supabase stack by the ID in [DEMO_RUNBOOK.md](ai/DEMO_RUNBOOK.md). Validate API/DB endpoints are loopback. The fresh stack is healthy with process-scoped credentials; this is separate from the old stopped stack, whose credentials were not rotated. Do not use `.env.local` for local acceptance; it targets production.
4. Start a separate disposable validator using a new ledger and a loopback endpoint. Never reset an existing ledger. Use only local test keypairs and local faucet funds.
5. Start Next.js through `scripts/run-local-browser-acceptance.ps1`. It blocks non-local requests and uses a Playwright wallet adapter. Do not describe it as a Phantom test.
6. Create synthetic Client/Freelancer accounts, assign a project, submit a sample deliverable, and run the deterministic checklist. Require human Client approval before local release.

Useful validation commands:

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
```

Run locked Rust and pgTAP commands as documented in [Anchor setup](ai/ANCHOR_SETUP.md) and the runbook. Current local evidence: application tests 75/75, Rust workspace 14 unit and 5 program tests, Anchor integration 29/29, pgTAP 64/64, typecheck, lint and optimized build passed. Six current-code browser tests pass on the paired disposable stack and validator. Time-dependent appeal, failed quorum, inactivity, governance and mutual settlement acceptance remains contract-level only. See [DEMO_RUNBOOK.md](ai/DEMO_RUNBOOK.md) for exact fixture and ledger rules.

## Three-minute demonstration script

| Time | Show and say |
| --- | --- |
| 0:00–0:20 | **Problem.** “Milestone work, client approval and payment evidence often live in separate places. ProofFlow records workflow separately from escrow settlement.” |
| 0:20–0:50 | **Project.** Show the synthetic Client project and assigned Freelancer view. “The assignment and milestone schedule are workflow records. They do not mean funds are deposited.” |
| 0:50–1:20 | **Delivery.** Show the Freelancer submission and private file controls. Run the deterministic checklist. “This is offline text matching, not a model and not proof of delivery. The Client decides whether to approve.” |
| 1:20–2:10 | **Escrow.** Show local agreement acceptance, funded allocation, Client approval, separate test-wallet release and finalized receipt. “The demo uses a disposable validator and Playwright test wallet. Only verified finalized chain state reconciled to the receipt counts as paid.” |
| 2:10–2:35 | **Verification.** Show the receipt revision and exact deposited/released totals. “A stale signature cannot replay a payment, and retries reconcile the existing public transaction rather than signing a new one.” |
| 2:35–2:50 | **Refund.** If the completed run includes the cancellation path, show mutual cancellation, tracked Client refund and exact rent return. Otherwise use a sanitized prior local receipt and label it as prior evidence. |
| 2:50–3:00 | **Limit.** “This uses a local validator and Playwright test wallet. Real Phantom, public Devnet and production data are not in this run. If appeal quorum fails, funds remain held; a policy decision is still needed.” |

## Five-minute presentation script

1. **0:00–0:40 — Problem and users.** Introduce a Client who funds a bounded milestone and a Freelancer who needs clear acceptance evidence. Separate workflow status, Client approval and settled chain state.
2. **0:40–1:30 — Product.** Show onboarding, role dashboards, project assignment, milestone schedule and versioned deliverable history. Identify which values are live workflow data and which dashboard values are illustrative.
3. **1:30–2:20 — Evaluation and review.** Run the offline deterministic checklist on the synthetic note. Show the Client review action. State that files remain private, evaluation is advisory and AI never controls money.
4. **2:20–3:35 — Escrow and finality.** Show acceptance, exact local funding, approval-gated release, wallet signature and finalized receipt. Explain account constraints, revision/replay checks, immutable payout destinations and server reconciliation.
5. **3:35–4:20 — Cancellation and accounting.** Show the local mutual cancellation/refund receipt or sanitized prior evidence. Compare deposited, released, refunded and rent-reserve values.
6. **4:20–5:00 — Security and roadmap.** State the use of synthetic local infrastructure, the fail-closed no-quorum hold, unverified Phantom/Devnet/production integrations, and the gates before public deployment.

## Expected judge questions

**Is the evaluation AI?** No. The current shipped path is deterministic offline text matching. It is advisory and does not make approval or payment decisions. External requests remain disabled.

**Is this a real Solana payment?** The verified demo uses only a disposable local validator and synthetic test funds. It is not Devnet or Mainnet evidence.

**How do you prevent a Freelancer or backend from releasing funds?** The program requires the recorded Client signer for a release and validates the attestation, exact allocation, destination, current state, revision and expiry. The backend cannot sign as the Client.

**How do you know a payment settled?** The verifier checks finalized transaction data and resulting program state, then indexes the receipt. A browser confirmation or database approval alone is not settlement evidence.

**Can an Admin withdraw escrow?** No Admin/backend withdrawal path is part of the reviewed contract. Governance can suspend and rotate the attestor under quorum but does not directly transfer principal.

**Can a party appeal arbitration?** Yes, once during the seven-day window. Three of three registered arbiters must agree within 14 days. If they cannot, the state becomes `UNRESOLVED`, no transfer occurs, and principal remains held until a separately approved recovery policy is implemented.

**Are deliverables public?** No. The bucket is non-public, reads are participant/assignment scoped, and the UI requests a short-lived signed URL after access checks.

**What has not been verified?** Real Phantom extension behavior, Devnet deployment, production schema/RLS parity, and appeal settlement. No production security certification is claimed.

## Known limitations and next roadmap

- Decide how to resolve failed appeal quorum; the current interim path intentionally holds principal without a transfer. Never add an Admin, backend or AI payout override.
- Extend Playwright acceptance to arbitration quorum, appeals, failed quorum, inactivity escalation, governance recovery and mutual settlement with a supported controlled-time browser fixture.
- Complete read-only production comparison of all 16 migrations, RLS policies and migration history. No authenticated read-only session is currently attached.
- Complete real Phantom acceptance with fresh disposable wallets when the Computer Use browser host is available. Phantom cannot target the local validator; use Devnet only for separately approved public transactions.
- Freeze a network-specific Devnet build, program ID, genesis, authority, attestor, deployment cost cap, verification manifest and recovery plan before a separately approved public transaction.
- Obtain independent review of draft AI labels and preserve the approved cumulative ₹10 API budget, ₹8 notice and hard stop before ₹10.
