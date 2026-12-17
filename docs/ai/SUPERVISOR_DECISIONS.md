# Supervisor decisions required

Phase 4 approves local tests only for mutual cancellation, exact remaining refunds, whole payments, independent 2-of-3 arbitration with seven-day response and appeal windows, 30-day inactivity challenges, vault closure and separate 2-of-3 signer governance. The Phase 3 list below is historical. No public deployment, unilateral recovery or production mutation is approved.

## Phase 3 consolidated decisions

Record approve, amend or defer per row. No item is assumed approved. Design approval leaves implementation, deployment and fund movement gated separately.

| Decision | Recommended scope | Limits and open risks |
| --- | --- | --- |
| AI pilot | One run of the 20 independently reviewed synthetic cases through OpenAI `gpt-6-luna`, $0.05 total maximum, standard processing, no tools or retries. | Approve the provider, region, data terms and budget together. Synthetic notes, requirements and fixed schema only. No private project traffic. [Controls and benchmark](AI_FEATURE_PLAN.md) |
| A · Principal | Mutual cancellation before or after partial completion, return remaining tracked deposits to the original Client only, whole milestones and immutable prior payouts. | Both signatures required. No partial award or clawback. |
| B · Cases | Either participant can hold one allocation. Independent preselected 2-of-3 panel, 7-day response and 7-day award challenge, one appeal to a replacement panel. | Approve panel appointments, conflicts, replacement and notice proof. Two colluders could misallocate a disputed amount. |
| B · Expiry and inactivity | Pause normal payments at expiry. After proven notice and 30 days allow escalation only. Separately decide whether a panel can void an abandoned unfunded item after notice. | No automatic transfer or substitute wallet. Missing quorum, a contested notice or a lost key may lock funds. |
| C · Rent | Any relayer may close fully resolved accounts. Record original payer and return exact tracked reserve. Keep a permanent registry tombstone. | No surplus sweep. Registry rent remains locked and dust may block closure. Approve rent sponsorship and versioning. |
| D · Governance | Separate 2-of-3 attestor governance, immediate quorum suspension and a proposed minimum 24-hour rotation delay with a 150-slot floor. Retain Client plus attestor releases. | Decide independent upgrade custody. Upgrade power can change the contract. No backend-only payout. |
| Wallet and network | Approve isolated real Phantom testing separately if desired. Keep Devnet deployment and public transactions deferred pending all release gates. | A separate app target, new program ID, database constraint, signer policy and approved test budget are prerequisites. |
| Production | Supply a scoped authenticated read-only metadata session when available. | No linked writes, history changes or migration execution. |

See [state transitions, invariants and tests](PHASE3_LIFECYCLE_SPEC.md) and [Phantom and Devnet release gates](PHANTOM_DEVNET.md). The detailed alternatives below remain available for review.

## Approval ballot for design only — 2026-12-17

Approve, amend or defer each group. The detailed matrix below lists alternatives, risks, complexity and contract, database and UI work. No choice here authorizes deployment, custody changes or real transactions.

| Group | Recommended rule | Financial power granted if implemented |
| --- | --- | --- |
| A · Cancellation | Both participants sign. Require no pending settlement or open dispute. | Before funding they can terminate without moving principal. After funding they can jointly cancel the remainder. |
| A · Refunds and partial work | Refund exactly deposited less released and previously refunded amounts to the original Client. Keep whole-milestone releases. | Joint consent returns only the remaining principal. No clawbacks, redirected funds or unilateral partial payouts. |
| B · Disputes | Either participant can freeze a disputed unpaid allocation. Preselect independent 2-of-3 arbiters before funding, with conflicts, notice and appeal rules. | Opening freezes only that allocation. Two arbiters together could award it to the recorded Freelancer or return it to the recorded Client. No third-party destination. |
| B · Expiry and inactivity | Expiry pauses ordinary actions and starts notice. After a proposed 30-day challenge window, permit mutual resolution or the same scoped dispute process. | Time and lost keys grant no transfer or replacement-wallet right. Without quorum or agreement, funds stay locked. |
| C · Closure and rent | Require all obligations finalized, no pending activity or disputes, and zero tracked principal. Record payer and reserve at initialization. Block closure on unexplained surplus. | Any caller may trigger eligible closure. Only the recorded payer receives the exact rent reserve. No authority to sweep unsolicited funds. |
| D · Signer governance | Client signature plus scoped attestation for release. Separate 2-of-3 governance for attestor rotation and revocation, isolated custody, delayed activation and emergency suspension. | Governors can change or suspend the attestor. Neither governors nor backend can pay alone. An outage pauses releases. |

For A–D, bind each action to the escrow, version, participants, amount, destination, expiry and nonce. Reconcile only verified finalized transitions. Keep arbitration and signer governance independent. The proposed thresholds and challenge period require explicit review.

The [synthetic AI pilot](AI_PROVIDER_COMPARISON.md) is a separate spending and data decision. Production schema inspection is read-only and separate from migration authorization.

## Background and detailed options

1. **Dispute authority:** mutual Client/Freelancer agreement only, or a named independent arbiter/multisig? Define threshold, appointment/removal, conflicts, and whether arbiter can act only on a disputed allocation.
2. **Cancellation/refunds:** when can either party initiate; must cancellation be mutual; exact tracked-deposit refund allocation; how handle already released milestones and partial funding?
3. **Expiry and inactive participants:** choose notice periods and objective conditions. Time alone should not transfer funds. Define process if a participant loses keys or never responds.
4. **Rent and account closure:** record rent payer, destination on close, conditions to close, and treatment of unsolicited lamports. Decide how already deployed account-layout versions would be handled.
5. **Backend signer governance:** confirm client-plus-attestor model, custody of signer key, multisig/rotation governance and emergency response. No backend-only payment authority is proposed.
6. **Data and settlement authority:** approve finalized chain state as custody/accounting authority and Supabase as workflow/index, including reconciliation operator/audit controls.
7. **Legacy migration baseline:** The future mechanism is decided: official Supabase CLI. The live project has no `supabase_migrations.schema_migrations` relation, and available evidence cannot identify the prior execution mechanism or prove file-by-file application. Review and approve a concrete, read-only schema reconciliation and legacy baseline plan before any live history mutation. This does not authorize an escrow migration.
8. **Local migration test runtime - completed:** The supervisor authorized isolated local testing. Rootless Podman and required packages are installed in Ubuntu 24.04 WSL; this enabled local migration reconstruction and rollback tests only. No Windows-wide Docker installation or live Supabase operation occurred.


Until decisions 1-6 are resolved, do not implement new refund/cancellation/dispute/close fund-moving instructions. Decision 7 is needed to clear the migration-history procedure blocker, not to authorize a history change, migration, or deployment. Decision 8 is complete and authorizes local testing only.

## Consolidated proposal for supervisor review

Every recommendation below is a proposal only. None grants the program, backend or either participant authority to move funds until separately approved and implemented.

### 1. Refunds and mutual cancellation

- **Recommended policy:** require Client and Freelancer signatures even after partial completion, and refund only the remaining tracked deposited amount to the original Client wallet. Preserve completed releases and transaction history.
- **Alternatives:** Client-only cancellation before work starts; a dispute/arbiter-triggered refund; no on-chain refund in the MVP.
- **Security implications:** mutual consent prevents unilateral recovery but can strand funds when one party disappears. Amount and destination must come from immutable escrow state; never trust an API-provided refund amount or wallet.
- **Complexity:** high: new instruction/state transitions, partial funding, replay protection, reconciliation and tests.
- **Hackathon MVP relevance:** low; defer and demonstrate only the currently approved deposit/release path.

### 2. Dispute initiation

- **Recommended policy:** permit either recorded participant to open a dispute only for an unreleased milestone, freezing release of that allocation while preserving already finalized releases.
- **Alternatives:** require both participants to open; allow opening only after a submission/review deadline; omit disputes for MVP.
- **Security implications:** define who can dispute, one dispute per milestone, expiry and nonce rules. Opening a dispute must not transfer or destroy funds.
- **Complexity:** medium for a freeze/record state, high once resolution and recovery are included.
- **Hackathon MVP relevance:** medium as a workflow display, low for on-chain resolution; present as out of scope until policy is approved.

### 3. Dispute resolution authority

- **Recommended policy:** require a named independent multisig/arbiter process and explicit approval thresholds. Limit any eventual decision to the disputed, unreleased allocation; retain Client and Freelancer consent for all other funds.
- **Alternatives:** mutual agreement only; a single appointed arbiter; platform/backend unilateral decision.
- **Security implications:** mutual-only can permanently lock funds if either party is unavailable. A single arbiter or backend signer creates concentrated custody and abuse risk. Multisig reduces single-key risk but adds governance and collusion risks.
- **Complexity:** very high: authority appointment/rotation, evidence process, audit records, timeout and failure recovery.
- **Hackathon MVP relevance:** very low; do not build fund movement before authority, appeals and key governance are approved.

### 4. Expiry and inactive participants

- **Recommended policy:** expiry should freeze new workflow actions and trigger notices only; time alone never transfers funds. Recovery should use a separately approved participant/arbiter path.
- **Alternatives:** extendable deadlines; mutual extension; no automatic escrow expiry.
- **Security implications:** chain time/slot checks need a clear clock source and grace period. Automatic return after a deadline can punish an active participant during outages or delayed review.
- **Complexity:** medium for notices and state, high for safe recovery across partial funding/release.
- **Hackathon MVP relevance:** low; deadlines may be displayed but should not move funds.

### 5. Account closure

- **Recommended policy:** permit closure only after every allocation is released or otherwise resolved and the remaining balance equals the recorded rent reserve; require the defined authority/participant signatures and preserve an immutable event record off account.
- **Alternatives:** never close escrow accounts; close after zero balance without an extra signature; allow closure with remaining rent returned to payer.
- **Security implications:** closure must not bypass accounting or erase evidence. Define rent payer and destination; reject unsolicited-balance withdrawal unless policy explicitly includes it.
- **Complexity:** medium/high due rent changes, account versions and archival/reconciliation.
- **Hackathon MVP relevance:** low; keep accounts open for the demonstration.

### 6. Rent recovery and unsolicited lamports

- **Recommended policy:** record the original rent payer and reserve at initialization; recover only the exact reserve on a fully resolved close. Treat unsolicited lamports as locked until an explicit policy says otherwise.
- **Alternatives:** return all remaining lamports to the Client; split rent; leave rent permanently locked; return rent to the transaction fee payer.
- **Security implications:** never infer the rent payer from the last signer. A mutable rent minimum can exceed the original reserve; closure must preserve the current runtime minimum until final transfer.
- **Complexity:** medium; the program already tracks the current reserve for release safety, but close semantics and account versioning are absent.
- **Hackathon MVP relevance:** low; no close instruction is needed for the MVP.

### 7. Backend signer governance

- **Recommended policy:** preserve the existing Client-plus-attestor model, with the attestor limited to signing short-lived, domain-separated milestone authorizations that require Client transaction signature. Use audited secret custody, a delayed rotation process, multisig approval for production rotation and documented emergency revocation.
- **Alternatives:** single operator key; external HSM/KMS signer; multisig attestor; client-only release signatures.
- **Security implications:** backend compromise must not create backend-only payment authority. Define key access, rotation, monitoring, incident response and signer unavailability behavior.
- **Complexity:** high for production custody/rotation; moderate for a local-only test signer.
- **Hackathon MVP relevance:** essential to accurately describe the current trust model, but production deployment/governance remains unverified and unauthorized.

### 8. Settlement and data authority

- **Recommended policy:** finalized verified Solana state is settlement authority; Supabase is workflow/index data. Reconciliation is idempotent, append-only for finalized transaction records, and alerts on disagreement rather than correcting chain facts.
- **Alternatives:** database-ledger authority; optimistic confirmation; a third-party indexer as authority.
- **Security implications:** a database mismatch must never be treated as payment. Finalized transaction bytes, signer, accounts, allocations and current escrow state must all be checked.
- **Complexity:** medium/high and already partially implemented; add durable transaction evidence and operational monitoring before production.
- **Hackathon MVP relevance:** essential for an honest demo; browser acceptance is still outstanding.

### 9. Legacy migration baseline

- **Recommended policy:** obtain a complete read-only schema snapshot and reconcile every repository migration object-by-object. Then review a baseline plan; initialize/repair official CLI history only after separate approval and a tested rollback/backup procedure.
- **Alternatives:** replay all migrations (unsafe with existing objects); infer status from filenames; manually create history rows without a full comparison.
- **Security implications:** a false baseline can hide missing protections or cause `db push` to duplicate/break production objects. Never label an absent history relation as proof of unapplied migrations.
- **Complexity:** high; authenticated read-only access and object/function/policy comparison are required first.
- **Hackathon MVP relevance:** low for the local demo, critical before any production escrow migration.

### 10. AI provider and data handling

- **Recommended policy:** keep the current local advisory checklist as non-authoritative; before external provider use, approve submitted fields, retention, region, vendor, user notice and deletion behavior. Do not transmit uploaded deliverables by default.
- **Alternatives:** no AI integration; opt-in provider processing of a limited rubric; self-hosted model.
- **Security implications:** deliverables may contain private data. AI output must not approve work or authorize payment; provider credentials and prompts require server-side controls and audit boundaries.
- **Complexity:** medium for a constrained provider call, high for compliant storage/retention and product controls.
- **Hackathon MVP relevance:** low; deterministic local advisory behavior is sufficient for the current demo.

## Consolidated lifecycle approval request

The following table expands the lifecycle choices into concrete implementation consequences. Every recommendation remains unapproved. No fund-moving code is authorized by this proposal.

| Decision | Recommended policy | Alternatives | Security implications | Complexity | Smart contract changes | Database changes | Frontend changes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Unfunded escrow cancellation | Client and Freelancer both sign cancellation. Allow only before any deposit, with no pending transaction or dispute. Keep the project record and audit events. | Client cancels before assignment; either party cancels; leave initialized accounts open until an approved expiry path. | Mutual consent prevents unilateral state changes. Require exact PDA, parties, nonce and current finalized state. | Medium | Add mutual-sign cancellation and terminal state. Decide whether and how the rent reserve is handled. | Add cancellation request/event and finalized transaction reconciliation. Do not delete project or escrow history. | Show request/consent/terminal states and a clear no-deposit condition. |
| Funded escrow mutual cancellation | Require both participant signatures. Refund only the tracked remaining deposit to the original Client wallet, after accounting for prior releases. | No funded cancellation; arbiter path for a disputed escrow; allow cancel only on fully funded escrow. | Prevent destination substitution, arithmetic overflow, replay and concurrent release/refund. Freeze allocations while pending. | High | Add mutual cancellation/refund transition over exact `deposited - released - refunded` value. | Add refund totals and append-only finalized refund rows; update reconciliation RPC and constraints. | Show remaining refundable amount from verified chain state, both signatures and pending finality. |
| Refund eligibility | Refund only unreleased, tracked deposits. Never reverse completed releases. Preserve milestone allocations and original payment recipient identities. | Refund an entire escrow only when nothing has been released; allow independent refund by milestone; no refund instruction in MVP. | Do not trust caller-supplied amounts. Reconcile exact finalized transfers and prevent double refund. | High | Add refund instruction and per-allocation refunded accounting. | Add refund event type and allocation refund counters with database invariants. | Present per-milestone funded, released, refunded and remaining states with clear receipt evidence. |
| Partial milestone completion | Keep current exact-allocation release rule in MVP. If partial release is later approved, require both parties to bind amount and evidence to a milestone version. | Split milestones into smaller milestones; permit percentage releases; keep all-or-nothing. | Partial release creates rounding, race and cumulative-cap risks. An approval must not imply payment. | High | Add signed partial amount, cumulative released cap and replay-protected sequence. | Track partial released amounts and append-only events. Reconcile exact cumulative chain state. | Display partial paid vs remaining amount and require explicit human Client review. |
| Dispute initiation | Either participant may open a dispute for one unreleased allocation. Freeze only that allocation; preserve released funds. | Mutual dispute opening; deadline-triggered dispute window; omit disputes in MVP. | Require participant identity, unique dispute ID and evidence reference limits. Opening must not move funds or authorize a resolver. | Medium | Add dispute record/freeze state without transfer authority. | Add dispute lifecycle and event tables with participant-scoped RLS. Store references, not private evidence by default. | Add dispute reason and status workflow; explain that opening does not transfer or refund funds. |
| Dispute resolution authority | Named independent multisig/arbiter with threshold, appointment, removal, conflicts and appeal rules. Restrict authority to the disputed unreleased allocation. | Mutual agreement only; single named arbiter; platform/backend decision; no resolution authority in MVP. | Arbiter concentration/collusion and key loss must be addressed. Backend signer cannot have unrestricted withdrawal authority. | Very high | Add versioned resolver authority, threshold checks and allocation-limited resolution instructions. | Store resolver set/version, decision references and immutable finalized resolution events. | Disclose resolver identity and threshold, collect evidence with notice/retention controls, show appeal/finality. |
| Escrow expiration | Expiry blocks new workflow actions and triggers notice only. Time alone never transfers funds. | Extendable deadlines; mutual extension; no escrow expiry; timeout refund after a challenge window. | Clock skew and outages can make unilateral timeout actions unfair. Expiry must not substitute an authorized signature. | Medium for notices; high for any recovery | Add expiry metadata only if needed. Any transfer path needs a separate authority instruction and review. | Record deadline, notices and extensions; do not mark an escrow financially refunded from time alone. | Show deadlines, notice windows and frozen state without implying funds moved. |
| Inactive participant recovery | No automatic key substitution. Permit only a separately approved mutual or independent-arbiter recovery path after notice and proof-of-control rules. | Wait indefinitely; preapproved guardian/multisig; time-delayed participant escape. | Account recovery can transfer custody. Protect against account takeover, stale identity and compromised recovery contacts. | Very high | Add recovery authority and narrowly scoped actions only after governance approval. | Add recovery request, evidence references, reviewer actions and audit events with strict RLS. | Add notice, challenge period and support status. Never expose recovery as guaranteed or automatic. |
| Account closure | Close only after all allocations are released, refunded or otherwise resolved; no pending transactions/disputes; return only the recorded rent reserve under approved destination rules. | Never close; zero-balance closure; return rent to Client; preserve account forever. | Closure must not erase settlement evidence or sweep unsolicited lamports. Account versions and current rent minima matter. | High | Add close instruction with exact state, signatures and rent destination; define unsolicited lamport handling. | Preserve immutable escrow/transaction history after account closure and mark closed from finalized chain evidence. | Show terminal summary and rent destination before close; retain receipts. |
| Rent recovery | Record original payer and reserved rent at initialization. Recover exact reserve only on approved, fully resolved closure. Leave unsolicited lamports locked unless policy specifies them. | Return rent to Client; split among participants; leave rent locked; return all balance to payer. | Never infer payer from last signer or treat unsolicited balance as tracked deposit. Preserve runtime rent minimum. | Medium/high | Persist payer/reserve in a versioned account layout and implement bounded close transfer. | Record rent payer/reserve and finalized rent-return event. | Display rent as separate from escrow allocation and show exact destination. |
| Backend signer rotation and governance | Keep Client signature plus short-lived domain-separated attestation. Use audited production custody, monitored access, delayed rotation, multisig approval and emergency revocation. | Single operator key; HSM/KMS-controlled key; multisig signer; client-only release signatures. | Attestor must not gain backend-only spending authority. Rotation, revocation, key compromise and signer outage procedures are critical. | High | Prefer stable program trust config with versioned signer rotation authority and no unilateral signer fund movement. | Store signer-set version and authorization audit metadata, never private keys or attestations as reusable bearer tokens. | Explain signer outage and rotation transparently; provide no admin withdrawal control. |

### Suggested grouped supervisor decisions

1. **Lifecycle and disputes:** decide unfunded cancellation, funded mutual cancellation, refund eligibility, partial completion, dispute initiation and resolution authority, expiry, inactive-participant recovery and account closure together. These rules interact and must share one state machine.
2. **Rent and account versioning:** decide original rent payer, reserve, destination, unsolicited lamports and account-close behavior together before changing the Anchor account layout.
3. **Production signer governance:** approve the production custody, rotation, revocation, incident and outage model. This does not authorize deployment or fund movement.

The current implementation remains restricted to the already-tested initialization, Client deposit and Client-plus-attestor release path. Existing account closure, dispute, cancellation and recovery proposals do not grant code authority.
