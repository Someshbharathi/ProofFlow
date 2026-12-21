# Escrow lifecycle design (proposal)

## Current implementation correction — 2026-12-21

The proposal text below is historical design context. It no longer describes the entire current program: the isolated local Anchor program implements agreement acceptance, deposits, milestone release, cancellation/refund, disputes, inactivity escalation, arbitration, one appeal, failed-quorum hold, mutual participant settlement, signer governance and terminal vault closure. Current local browser acceptance verifies the standard milestone payment, cancellation/refund/closure and dispute-response paths; controlled-clock ProgramTest fixtures cover delayed arbitration, appeal, failed quorum, inactivity and governance constraints. The full browser suite passes 6/6, but those timed paths are not browser-accepted.

Financial constraints remain: only recorded participant signatures and configured quorum paths can authorize transfers; failed quorum and participant non-cooperation leave principal held; only finalized chain evidence with matching state reconciles; rent return is limited to the recorded reserve; administrators and AI cannot transfer or resolve funds. The current frontend dashboard reports finalized, participant-visible receipt-backed totals. See the current [status](PROJECT_STATUS.md), [architecture](ARCHITECTURE.md) and [demo runbook](DEMO_RUNBOOK.md) for implemented behavior and test boundaries.

The [Phase 3 implementation specification](PHASE3_LIFECYCLE_SPEC.md) is the current proposal. The earlier state sketches below are background. No new financial instructions have been authorized.

This is a design proposal, not implemented behavior. Existing Anchor code supports initialization, Client deposits, and milestone releases requiring both the recorded Client signature and a backend attestation. It has no cancellation, refund, dispute, or close instruction. Do not move funds under this proposal until the supervisor approves an authority model and the program has been implemented and adversarially tested.

## Proposed state model

Escrow states: `Initialized` (allocations fixed, no deposit), `PartiallyFunded`, `Funded`, `Disputed`, `PartiallyReleased`, `Completed`, `CancellationPending`, `Refunded`, `Cancelled`, `ExpiredUnfunded`. Transaction confirmation is separately represented as submitted/confirmed/finalized/failed; only finalized chain state changes accounting. Never equate a UI or Supabase status with settlement.

| Transition | Authorization and conditions | Amount and replay rules |
|---|---|---|
| Create → Initialized | Client signs; server verifies confirmed Client ownership, active assignment, both verified participant wallets, exact ordered milestone snapshot and project eligibility; configured initialization attestation | Sum of positive milestone lamports equals total; stable project hash/PDA; unique escrow per project; nonce and short slot expiry |
| Initialized/PartiallyFunded → PartiallyFunded/Funded | Recorded Client signs deposit; escrow PDA/config match; amount positive and remaining tracked allocation permits it | Add only finalized deposit to `deposited`; reject overfunding; unique chain signature/idempotency key |
| Funded → PartiallyReleased/Completed | Client transaction signature plus backend attestation of this exact approved milestone and recorded reviewer; milestone pending and fully funded | Exact preallocated milestone amount; one release per milestone; nonce unique and short-lived; checked arithmetic |
| Initialized → ExpiredUnfunded | Anyone may request after agreed expiry; no lamports tracked as deposits and no pending initialization | No participant funds to refund; close only after canonical chain state and outstanding transactions are reconciled |
| PartiallyFunded/Funded/PartiallyReleased → Disputed | Either participant signs a dispute for an unreleased allocation; evidence/reference is recorded without sensitive secrets | Freeze only disputed, unreleased amount; unique dispute ID; do not undo finalized transfers |
| Disputed → PartiallyReleased/Completed | Proposed independent arbiter policy; resolution binds escrow, milestone, amount, parties, decision, nonce, expiry; recipient remains the recorded Freelancer or Client under policy | At most the disputed allocation; one terminal resolution; no unilateral admin withdrawal |
| Initialized/PartiallyFunded/Funded → CancellationPending | Mutual Client and Freelancer signatures; no unresolved release/dispute; snapshot cancellation terms | Refund only `deposited - released - already_refunded`; preserve other milestones under explicit policy; no estimate-based refund |
| CancellationPending → Cancelled/Refunded | Both parties authorize exact refund plan or the preselected arbiter resolves a dispute; transaction is finalized | Refund destinations are recorded Client/participant wallets; unique signature, nonce and allocation; cannot refund released funds |
| Completed/Cancelled/Refunded/ExpiredUnfunded → Closed | No pending chain transactions, unresolved disputes, or tracked remaining deposits; rent payer signs or close policy directs rent | Close returns only rent reserve to recorded rent payer; no arbitrary sweep of unsolicited lamports |

`Expired` is an eligibility flag for a reviewed cancellation/dispute path, never an automatic transfer. Inactivity or backend outage freezes progress; it must not grant a substitute signer. Recovery requires reconciling finalized chain state and may require a fresh authorization, never replaying a consumed nonce.

## Invariants

- `released + refunded <= finalized deposits <= allocation`; each milestone's released/refunded amounts cannot exceed its funded allocation.
- All lamport math is integer and checked. Preserve rent-exempt reserve and never count unsolicited PDA transfers as tracked deposits.
- Finalized chain state is authoritative for custody. Supabase is an indexed record and workflow system, not an alternative source of balances.
- Every submission/review is bound to authenticated participant, project, milestone and immutable escrow snapshot. Client approval must be by the owning Client.
- Every transaction request has an idempotency key. Persist signature/state before retry; never create a second transfer because an HTTP response timed out.
- A pending transaction is not a failed transaction. Poll signature status and inspect escrow state before retrying or repairing.
- No administrator, backend signer, Freelancer, or AI process has unilateral arbitrary withdrawal authority.

## Authority alternatives requiring approval

1. **Mutual participant recovery:** Client and Freelancer both sign cancellation/refund; lowest platform trust, but funds may be stuck if either participant is inactive or loses keys.
2. **Preselected independent arbiter/multisig:** parties agree before funding; a threshold can resolve only the disputed allocation under explicit rules. Adds arbiter trust and governance, but avoids platform unilateral control.
3. **Time-delayed unilateral escape:** not recommended for current design; a timeout can be abused if based on unavailable backend or contested off-chain facts. Any future version needs an agreed objective condition, notice/challenge window, and limited amount.

Supervisor approval is required for dispute authority, cancellation/refund policy, rent payer/recipient and close conditions, expiry semantics, and handling of lost keys or unavailable arbiters. Until then, do not implement fund-moving recovery instructions.
