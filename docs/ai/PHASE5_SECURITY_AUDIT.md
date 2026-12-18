# Phase 5 security and financial audit

Updated: 2026-12-18 (Asia/Kolkata)

This is a source and local-test audit. It is not a production security certification, independent audit opinion, or deployment approval.

## Confirmed finding

**High: an appeal can lock an allocation indefinitely.** In `programs/proofflow_escrow/programs/proofflow_escrow/src/lifecycle.rs`, operation 9 moves a proposed award into `APPEAL`. Award execution (operation 10) accepts only `PROPOSED`; no current operation moves `APPEAL` to a settleable or mutually settled state. The principal remains included in outstanding funds, the allocation remains held, and agreement closure requires terminal `PAID` or `RETURNED` allocations. The lifecycle design describes a replacement panel or mutual settlement, but neither resolution path is implemented in the contract. Do not represent appeals as recoverable. A safe resolution needs a reviewed state/account design and must not add unilateral backend, governance, or AI payout authority. This requires supervisor approval before a major contract architecture change.

## Corrected inactivity review path

Inactivity escalation now enters the ordinary dispute phase and starts a seven-day response window. Registered arbiters can then use the existing 2-of-3 vote and award process. The vote path also accepts legacy `REVIEW` allocations written by the prior local revision so those holds remain resolvable after an upgrade. Regression coverage checks the response boundary, panel quorum, refund conservation, terminal award, and legacy `REVIEW` recovery. No new payout destination or arbiter role was introduced.

## Reviewed control areas

- **Program authorization and account constraints:** setup verifies the actual upgrade authority and program-data PDA; governor operations require two distinct configured governor signatures; participant and arbiter identities are separated; lifecycle entry points reject CPI invocation. Legacy release and initialization messages bind program, PDA, parties, amount, milestone, nonce, expiry and signer.
- **Principal and refund integrity:** tracked principal is computed from allocation state with checked arithmetic; deposits and pay/refund flows assert before/after conservation; transfers are bounded to the original Client or Freelancer account; refund account is constrained to the immutable Client, and transfer destinations must be system-owned. Rent reserve and close-balance checks are separate from principal.
- **Arbitration and governance:** the active panel has three distinct configured arbiters and each seat votes once; 2 matching votes are required; awards are amount-limited and only target recorded participants. Governors can suspend, schedule/cancel signer rotation and activate after the time-and-slot delay, but cannot directly pay escrow principal. An appeal can still create the confirmed permanent hold described above.
- **Replay and reconciliation:** lifecycle commands bind current revision and council epoch and use short slot expiry. State-changing actions increment revision. Receipt indexing verifies finalized transaction data and uses a database uniqueness/consistency gate; duplicate and stale receipt cases have regression coverage.
- **API, wallet and storage:** reviewed lifecycle and legacy escrow routes authenticate the Supabase user, enforce same-origin/local endpoint gates, derive participant identity from active membership and verified wallet rows, and validate chain state before reconciliation. Wallet challenges are one-time, bounded and signature-checked. Deliverables use a private bucket with participant and assignment-aware RLS and short-lived signed URLs.
- **AI authority and prompt injection:** the application evaluator is deterministic and advisory. It has no transaction signing or payment authorization path. External requests remain disabled. The untracked `scripts/ai/review.mjs` was read and run without modification; it checks only the fixed synthetic cases.
- **Secrets:** no `.env.local`, private key, browser cookie, access token or connection secret was added to tracked files. Keep local credentials out of this document and all command output.

These checks found no additional confirmed exploit in the inspected API, wallet, RLS, private deliverable, replay, accounting or AI boundaries. This is a bounded source review and does not establish production behavior or certification.

## Local evidence

- Current local DB ledger contains all 12 repository migrations through `202612170003`; none was pending.
- `supabase test db` against the pinned disposable stack passed 56/56 assertions.
- Application suite passed 63/63; typecheck and ESLint passed.
- Rust contract workspace passed 10/10 after the inactivity recovery regression. Anchor macro `unexpected_cfgs` warnings remain.
- Updated SBF output was built offline with the installed Solana 2.1 platform tools into a new temporary directory. No validator program was deployed by this build.
- The offline deterministic baseline checked 20 synthetic cases and matched 17 draft labels. It made zero external requests and recorded zero cost. Cases 2, 5 and 7 disagree with draft labels; these labels require independent human review before any external pilot.

## Not verified

Production schema/RLS and migration-history reconciliation remains read-only and unavailable without an authenticated production database session. Real Phantom extension behavior, Devnet configuration and deployment are untested. No public transaction, production write, live fund movement or AI provider call occurred. See [Phantom and Devnet readiness](PHANTOM_DEVNET.md), [migration readiness](MIGRATION_READINESS.md), and [current blockers](BLOCKERS.md).
