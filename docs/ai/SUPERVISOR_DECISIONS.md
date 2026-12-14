# Supervisor decisions required

No decision below is assumed approved. Current implementation remains limited to initialization, Client deposits, and Client-plus-backend-attested milestone release in the isolated Anchor program.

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

- **Recommended policy:** allow cancellation/refund only before any milestone release, require Client and Freelancer signatures, and refund only the remaining tracked deposited amount to the original Client wallet. Preserve completed releases and transaction history.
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
