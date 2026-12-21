# ProofFlow architecture

## Dashboard accounting — 2026-12-21

Client and Freelancer dashboard financial totals are server-loaded after session authentication. Reads use the session-bound Supabase client and participant RLS for `lifecycle_receipts`, `project_escrows` and `project_escrow_transactions`. Lifecycle rows are reduced to the latest revision per project; legacy finalized rows are included only for projects without lifecycle receipts. The loader pages within a fixed bound and fails closed if history exceeds that bound. Lamports stay as `bigint` through conservation checks and are formatted without floating-point arithmetic. Displayed events include finalized signatures/slots and derive from finalized receipt deltas. Admin overview requires a confirmed admin profile and reads project counts only; it has no participant-payout or transfer route.

The visual charts now use live project/milestone data or have been removed when they previously implied mock financial history. These UI totals remain a projection of finalized evidence under participant RLS, not an independent chain reconciliation performed on each dashboard render. Transaction lifecycle API verification and indexed receipts remain the authority for recorded accounting.

## Phase 5 local acceptance - 2026-12-19

The current local design includes an unresolved-appeal bilateral settlement path. After one bounded appeal round, failed quorum marks principal `UNRESOLVED` without transfer. A recorded participant may offer or revise a split; the counterparty must sign the exact escrow, allocation, participant destinations and amounts. No administrator, arbiter or AI can unilaterally settle. Non-cooperation leaves funds held. The seven-day appeal window and unanimous three-arbiter resolution rule remain enforced.

Verified local stack: 16 migrations, pgTAP 64/64, application 75/75, Rust 14 unit + 5 program tests, Anchor 29/29 and six browser acceptance tests. Time-delayed browser scenarios remain open; Rust ProgramTest uses controlled Clock fixtures. Local acceptance is not a production security certification.

Updated: 2026-12-21

## Verified local application path

```mermaid
flowchart LR
  U[Client or Freelancer browser] -->|Supabase session| A[Next.js server routes]
  U -->|project and milestone actions| D[Supabase Auth and PostgreSQL]
  U -->|private file access| S[Private Supabase Storage]
  A -->|identity, assignment, schedule| D
  A -->|unsigned transaction| U
  U -->|wallet signature| V[Disposable Solana validator]
  V -->|finalized transaction and account state| A
  A -->|verified receipt only| D
  U -->|note and requirements| E[Offline deterministic advisory check]
```

## Web application and identity

- Next.js App Router, React and TypeScript provide role dashboards, project assignment, milestone workflow, deliverable review and escrow UI.
- Supabase Auth sessions are checked server-side. Project membership, profile role and verified wallet rows determine the participant. Admin and public clients cannot write escrow accounting receipts directly.
- Supabase PostgreSQL stores workflow and receipt projections. The receipt writer is narrow and server-only; finalized chain evidence is checked before reconciliation.
- Deliverable objects use a non-public Storage bucket. Reads are constrained by authenticated participant and assignment policies; the UI issues short-lived signed URLs after the storage access check.

## Escrow transaction path

1. The authenticated route derives project identity, amount and action eligibility from current database and finalized program state.
2. For initialization or approved release, the local attestor signs only the canonical bounded authorization. The API returns an unsigned transaction; it never signs as a participant.
3. The Client, Freelancer or eligible arbiter signs with the connected wallet. The program independently checks the signer, account addresses, active lifecycle phase, amount, deadline, revision, epoch, short expiry, quorum, rent reserve and transfer destination.
4. Only finalized RPC transaction data and matching post-state are reconciled into `lifecycle_receipts`. Retries index the same signature; stale revisions and duplicates fail closed.

The current integrated acceptance path is strictly local and uses a Playwright test-wallet adapter. It is not a Phantom extension or Devnet escrow deployment. Appeal review is bounded to one 14-day unanimous panel round after the seven-day filing window. If unanimous quorum fails, the allocation becomes `UNRESOLVED` with principal held. The approved fallback requires both participants to sign the same exact participant-only settlement; if either declines, funds remain held and closure stays unavailable. There is no automatic payout or administrator override. See [Phase 5 audit](PHASE5_SECURITY_AUDIT.md).

## Data and financial invariants

- Workflow approval, chain submission, confirmation and settlement are distinct. Only verified finalized chain state establishes settlement.
- Deposit, release and refund transitions update tracked principal with checked arithmetic and exact before/after conservation. Refund destinations are the immutable original Client account; release destinations are the recorded Freelancer account.
- Rent reserve is tracked separately from principal and returned only on valid close. Surplus is not spendable principal.
- RLS and RPC grants restrict profile, membership, submission and receipt access. Service-role credentials stay server-side and are never placed in browser bundles.
- Wallet verification proves control of the submitted public key for a bounded one-time challenge. It does not prove the extension's selected cluster.
- The deterministic checklist is advisory. It cannot sign, approve, adjudicate, release, refund or change any financial state.

## Environments and limits

- **Verified:** disposable local Supabase stack, local validator, synthetic users, local test keys, local migrations and tests.
- **Prepared, not deployed:** separate Devnet program identity/configuration, attestor governance, transaction-domain checks, cost estimation and recovery plan in [PHANTOM_DEVNET.md](PHANTOM_DEVNET.md).
- **Read-only pending access:** production schema, RLS and migration-history comparison in [MIGRATION_READINESS.md](MIGRATION_READINESS.md).
- **Unverified:** real Phantom extension acceptance, mobile wallets, Devnet deployment, production data, production operations and recovery after appeal quorum failure.

No production security certification is claimed.
