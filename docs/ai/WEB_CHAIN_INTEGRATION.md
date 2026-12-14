# Web-to-chain integration architecture (proposal)

The current Next.js/Supabase and Anchor components are not integrated for escrow transactions. This design does not authorize or implement fund-moving endpoints.

## Trust boundaries and flow

1. **UI:** authenticated Client views an in-progress project and milestone snapshot. It displays the saved amount and recorded parties, clearly labels pending/finalized status, and asks Phantom to sign only a transaction whose accounts and amounts are shown.
2. **Server authorization:** Next.js verifies the Supabase session with `getUser`, confirmed Client role, project ownership, active membership, both wallet registrations, exact milestone allocation, and approved submission/reviewer. Never accept browser-supplied role, participant IDs, wallet mapping, approval, or amount as authority.
3. **Authorization service:** server creates one-time nonce/expiry and, if required by the on-chain protocol, signs the canonical domain-separated attestation with a protected server key. Private key remains outside browser and repository. A database idempotency record reserves the authorization before responding.
4. **Transaction construction/signing:** return only public instruction fields and attestation. Browser constructs the pinned program instruction/precompile, verifies displayed destination/amount against server response, then asks Phantom to sign and submit. Client wallet signature is mandatory under current release design.
5. **Confirmation/reconciliation:** server/browser tracks signature through confirmed/finalized/failed states. Only finalized status changes accounting. Persist signature and request key before confirmation polling. Read the escrow PDA and reconcile indexed Supabase rows against finalized chain state.

## Failure and retry behavior

- **Duplicate HTTP request:** same idempotency key returns existing request/authorization state; unique constraints prevent duplicate transaction records.
- **Wallet rejection:** mark authorization abandoned/expired, not chain failure; no database accounting update.
- **RPC timeout after submit:** treat as unknown/pending. Query signature status and escrow state before resubmission; resend only the same signed transaction while valid or request a fresh authorization after proving the prior one cannot execute.
- **On-chain failure:** preserve the signature and failure evidence; don't consume accounting as finalized. New attempt needs a new idempotency attempt/nonce after current state is read.
- **Database failure after finalization:** chain remains authoritative. A reconciliation worker or operator re-reads the finalized transaction/PDA and repairs the index idempotently with audit evidence; never send a compensating transfer just to match the database.
- **Indexer/database says funded but chain disagrees:** freeze further authorizations and reconcile from finalized chain; do not rely on cached Supabase totals.
- **Backend unavailable:** no fresh attestation is issued. Already signed transaction may still land until expiry; the client checks chain state and nonce. No backend/admin bypass.
- **Participant inactive/dispute:** freeze disputed unreleased amount under an approved policy. Inactivity alone must not release or refund funds.

## Required controls

Use canonical UUID-to-32-byte project hashing, pinned program ID/PDA derivation, domain-separated fixed-width signed messages, short slot expiry, one-time nonce, exact amount/beneficiary checks, confirmed wallet ownership, and reviewed program ID/IDL versions. Restrict and audit server signing keys, rotate under the approved governance policy, and never log signatures containing sensitive authentication material or secrets.

The current database escrow migration is an accounting/index foundation, not an authorization endpoint. Live PRE6, migration gates, and authority decisions must pass before integration. No endpoints or transactions were added by this document.
