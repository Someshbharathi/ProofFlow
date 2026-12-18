# ProofFlow architecture

Updated: 2026-12-18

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

The current integrated acceptance path is strictly local and uses a Playwright test wallet adapter. It is not a Phantom extension or Devnet escrow deployment. Appeal review is bounded to one 14-day unanimous panel round after the seven-day filing window. If unanimous quorum fails, the allocation becomes `UNRESOLVED` and principal stays locked until a separately approved recovery policy is implemented; no automatic payout or administrator override exists. See [Phase 5 audit](PHASE5_SECURITY_AUDIT.md).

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
