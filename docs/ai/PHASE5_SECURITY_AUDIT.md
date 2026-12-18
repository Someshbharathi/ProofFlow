# Phase 5 security and financial audit

Updated: 2026-12-18 (Asia/Kolkata)

This is a source and local-test audit. It is not a production security certification, independent audit opinion, or deployment approval.

## Appeal lifecycle interim state

The approved local account/state design preserves the seven-day appeal window, permits one appeal per allocation, and gives the appeal panel a 14-day resolution window. Appeal outcomes require all three registered arbiters to agree. A final award cannot be appealed again, and already completed allocations stay immutable. Existing serialized account layout is retained by using the unused high bit of the award byte as the appeal-used marker.

If the panel is split or cannot reach unanimous quorum by the deadline, operation 15 records `UNRESOLVED` and transfers nothing. This is fail-closed with principal conservation and participant-only destinations, but it **does not recover the funds**: principal remains held and agreement close remains blocked. The same financial availability risk therefore remains pending a separate financial policy decision. No automatic transfer, administrator payout, or AI authority was added. Do not claim appeal recovery or production security certification.

Policy options for failed quorum are documented in the current handoff: retain the locked hold for an explicit future case decision; allow a settlement signed by both recorded participants to specified participant-only amounts; or appoint a fresh independent panel under separately approved governance. Automatic execution of the original award or a default refund is not recommended because either transfers principal without fresh participant consent. The recommended path for supervisor consideration is a jointly signed participant settlement, with recorded identities, conserved amounts, replay protection, and no single-party or administrator override.

## Corrected inactivity review path

Inactivity escalation now enters the ordinary dispute phase and starts a seven-day response window. Registered arbiters can then use the existing 2-of-3 vote and award process. The vote path also accepts legacy `REVIEW` allocations written by the prior local revision so those holds remain resolvable after an upgrade. Regression coverage checks the response boundary, panel quorum, refund conservation, terminal award, and legacy `REVIEW` recovery. No new payout destination or arbiter role was introduced.

## Reviewed control areas

- **Program authorization and account constraints:** setup verifies the actual upgrade authority and program-data PDA; governor operations require two distinct configured governor signatures; participant and arbiter identities are separated; lifecycle entry points reject CPI invocation. Legacy release and initialization messages bind program, PDA, parties, amount, milestone, nonce, expiry and signer.
- **Principal and refund integrity:** tracked principal is computed from allocation state with checked arithmetic; deposits and pay/refund flows assert before/after conservation; transfers are bounded to the original Client or Freelancer account; refund account is constrained to the immutable Client, and transfer destinations must be system-owned. Rent reserve and close-balance checks are separate from principal.
- **Arbitration and governance:** the active panel has three distinct configured arbiters and each seat votes once; ordinary awards require 2 matching votes, while appealed awards require 3. Awards are amount-limited and only target recorded participants. Governors can suspend, schedule/cancel signer rotation and activate after the time-and-slot delay, but cannot directly pay escrow principal. Failed appeal quorum remains held as described above.
- **Replay and reconciliation:** lifecycle commands bind current revision and council epoch and use short slot expiry. State-changing actions increment revision. Receipt indexing verifies finalized transaction data and uses a database uniqueness/consistency gate; duplicate and stale receipt cases have regression coverage.
- **API, wallet and storage:** reviewed lifecycle and legacy escrow routes authenticate the Supabase user, enforce same-origin/local endpoint gates, derive participant identity from active membership and verified wallet rows, and validate chain state before reconciliation. Wallet challenges are one-time, bounded and signature-checked. Deliverables use a private bucket with participant and assignment-aware RLS and short-lived signed URLs.
- **AI authority and prompt injection:** the application evaluator is deterministic and advisory. It has no transaction signing or payment authorization path. External requests remain disabled. The untracked `scripts/ai/review.mjs` was read and run without modification; it checks only the fixed synthetic cases.
- **Secrets:** no `.env.local`, private key, browser cookie, access token or connection secret was added to tracked files. Keep local credentials out of this document and all command output.

These checks found no additional confirmed exploit in the inspected API, wallet, RLS, private deliverable, replay, accounting or AI boundaries. This is a bounded source review and does not establish production behavior or certification.

## Local evidence

- Current local DB ledger contains all 13 repository migrations through `202612180001`.
- `supabase test db` against the pinned disposable stack passed 59/59 assertions after correcting the regression plan count.
- Application suite passed 65/65; typecheck, ESLint and optimized build passed.
- Rust contract workspace passed 10 unit tests and 2 program tests after the bounded appeal change. Anchor macro `unexpected_cfgs` warnings remain.
- Updated SBF output was built offline with the installed Solana 2.1 platform tools into a new temporary directory. No validator program was deployed by this build.
- The offline deterministic baseline checked 20 synthetic cases and matched 17 draft labels. It made zero external requests and recorded zero cost. Cases 2, 5 and 7 disagree with draft labels; these labels require independent human review before any external pilot.

## Not verified

The extended dispute/appeal/inactivity/governance browser journey and a new SBF validator run remain pending. Local runtime credential rotation is not complete: the experimental stack CLI exposes no dedicated rotation command, and the only existing helper was blocked because it prints credential values. Do not bypass that rejection or use the emitted credentials. Production schema/RLS and migration-history reconciliation remains read-only and unavailable without an authenticated production database session. Real Phantom extension behavior and Devnet deployment are unverified. No public transaction, production write, live fund movement or AI provider call occurred. See [Phantom and Devnet readiness](PHANTOM_DEVNET.md), [migration readiness](MIGRATION_READINESS.md), and [current blockers](BLOCKERS.md).
