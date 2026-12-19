# Phase 5 security and financial audit

## Updated local evidence - 2026-12-19

The control-area review below covers contract signer/account constraints, tracked principal conservation and participant destinations, appeal/quorum authority, suspension and rotation, replay/reconciliation, API auth, Supabase RLS/private deliverables, wallet signatures, secret handling and AI prompt/financial-authority isolation. It is a source-level local review with regression tests, not a production audit or security certification. No new confirmed vulnerability was found in the reviewed implementation.

Verified local regression: 75/75 application tests, typecheck, lint, optimized build; Rust 14 unit + 5 program tests; Anchor 29/29; pgTAP 64/64; lifecycle harness; six browser tests across recovery, funded milestone approval/payment, refund/closure, dispute response, replay and responsive layouts. Browser tests use synthetic accounts, disposable wallets and a current-code local validator. They do not cover elapsed-time appeal, failed quorum, inactivity or governance recovery; controlled-clock ProgramTest fixtures cover those states. The old RPC 8999 ledger is preserved and was not upgraded. No production or public-cluster state was read or changed during this local acceptance.

## Updated local evidence - 2026-12-19

The control-area review below covers contract signer/account constraints, tracked principal conservation and participant destinations, appeal/quorum authority, suspension and rotation, replay/reconciliation, API auth, Supabase RLS/private deliverables, wallet signatures, secret handling and AI prompt/financial-authority isolation. It is a source-level local review with regression tests, not a production audit or security certification. No new confirmed vulnerability was found in the reviewed implementation.

Verified local regression: 75/75 application tests, typecheck, lint, optimized build; Rust 14 unit + 5 program tests; Anchor 29/29; pgTAP 64/64; lifecycle harness; six browser tests across recovery, funded milestone approval/payment, refund/closure, dispute response, replay and responsive layouts. Browser tests use synthetic accounts, disposable wallets and a current-code local validator. They do not cover elapsed-time appeal, failed quorum, inactivity or governance recovery; controlled-clock ProgramTest fixtures cover those states. The old RPC 8999 ledger is preserved and was not upgraded. No production or public-cluster state was read or changed during this local acceptance.

Updated: 2026-12-18 (Asia/Kolkata)

This is a source and local-test audit. It is not a production security certification, independent audit opinion, or deployment approval.

## Appeal lifecycle interim state

The approved local account/state design preserves the seven-day appeal window, permits one appeal per allocation, and gives the appeal panel a 14-day resolution window. Appeal outcomes require all three registered arbiters to agree. A final award cannot be appealed again, and already completed allocations stay immutable. Existing serialized account layout is retained by using the unused high bit of the award byte as the appeal-used marker.

If the panel is split or cannot reach unanimous quorum by the deadline, operation 15 records `UNRESOLVED` and transfers nothing. The approved mutual settlement then allows either participant to propose or replace exact Client/Freelancer shares; only the other recorded participant can confirm. Its digest binds program, escrow, project, allocation index, both participant destination keys and exact shares. On-chain account constraints keep destinations fixed to the agreement. Confirmation transfers exactly that unresolved allocation principal, preserves case commitments, panel votes and completed payments, and prevents stale or duplicate execution through the revision check. Closure remains blocked until all obligations resolve.

If either participant declines, principal remains held and close remains unavailable. No replacement panel or new financial authority was approved. Mutual settlement is the only new disposition for failed appeal quorum; non-cooperation preserves the hold. No default transfer or administrator, arbiter, or AI override exists.

## Corrected inactivity review path

Inactivity escalation now enters the ordinary dispute phase and starts a seven-day response window. Registered arbiters can then use the existing 2-of-3 vote and award process. The vote path also accepts legacy `REVIEW` allocations written by the prior local revision so those holds remain resolvable after an upgrade. Regression coverage checks the response boundary, panel quorum, refund conservation, terminal award, and legacy `REVIEW` recovery. No new payout destination or arbiter role was introduced.

## Reviewed control areas

- **Program authorization and account constraints:** setup verifies the actual upgrade authority and program-data PDA; governor operations require two distinct configured governor signatures; participant and arbiter identities are separated; lifecycle entry points reject CPI invocation. Legacy release and initialization messages bind program, PDA, parties, amount, milestone, nonce, expiry and signer.
- **Principal and refund integrity:** tracked principal is computed from allocation state with checked arithmetic; deposits and pay/refund flows assert before/after conservation; transfers are bounded to the original Client or Freelancer account; refund account is constrained to the immutable Client, and transfer destinations must be system-owned. Rent reserve and close-balance checks are separate from principal.
- **Arbitration and governance:** the active panel has three distinct configured arbiters and each seat votes once; ordinary awards require 2 matching votes, while appealed awards require 3. Awards are amount-limited and only target recorded participants. Governors can suspend, schedule/cancel signer rotation and activate after the time-and-slot delay, but cannot directly pay escrow principal. Direct arbiter votes fail while governance is suspended. Failed appeal quorum remains held as described above.
- **Replay and reconciliation:** lifecycle commands bind current revision and council epoch and use short slot expiry. State-changing actions increment revision. Receipt indexing verifies finalized transaction data and uses a database uniqueness/consistency gate; duplicate and stale receipt cases have regression coverage.
- **API, wallet and storage:** reviewed lifecycle and legacy escrow routes authenticate the Supabase user, enforce same-origin/local endpoint gates, derive participant identity from active membership and verified wallet rows, and validate chain state before reconciliation. Wallet challenges are one-time, bounded and signature-checked. Deliverables use a private bucket with participant and assignment-aware RLS and short-lived signed URLs.
- **AI authority and prompt injection:** the application evaluator is deterministic and advisory. It has no transaction signing or payment authorization path. External requests remain disabled. The untracked `scripts/ai/review.mjs` was read and run without modification; it checks only the fixed synthetic cases.
- **Secrets:** no `.env.local`, private key, browser cookie, access token or connection secret was added to tracked files. Keep local credentials out of this document and all command output.

These checks found no additional confirmed exploit in the inspected API, wallet, RLS, private deliverable, replay, accounting or AI boundaries. This is a bounded source review and does not establish production behavior or certification.

## Local evidence

- Previous local DB ledger had all 13 repository migrations through `202612180001`; the new settlement migration is authored but unapplied.
- Previous `supabase test db` run passed 59/59 assertions. The 14-migration pgTAP suite has not run.
- Latest application suite passed 73/73; typecheck, ESLint and optimized build passed. Latest Rust workspace run passed 14 unit and 2 program tests. Anchor macro `unexpected_cfgs` warnings remain.
- The prior local SBF artifact was built offline. The updated settlement program has not been deployed to a validator.
- The offline deterministic baseline checked 20 synthetic cases and matched 17 draft labels. It made zero external requests and recorded zero cost. Cases 2, 5 and 7 disagree with draft labels; these labels require independent human review before any external pilot.

## Not verified

The extended dispute/appeal/inactivity/governance browser journey and a new SBF validator run remain pending. The old disposable Supabase stack is stopped with its volume retained; runtime credentials were not rotated and remain in that preserved stack data. The fresh project config is valid and uses ports 56421/56422, but native and Podman startup attempts failed. An automatic approval review rejected a stack status command because it could emit credentials; it was not retried or worked around. Production schema/RLS and migration-history reconciliation remains read-only and unavailable without an authenticated production database session. Real Phantom extension behavior and Devnet deployment are unverified. No public transaction, production write, live fund movement or AI provider call occurred. See [Phantom and Devnet readiness](PHANTOM_DEVNET.md), [migration readiness](MIGRATION_READINESS.md), and [current blockers](BLOCKERS.md).
