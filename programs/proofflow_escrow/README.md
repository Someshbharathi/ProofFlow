# ProofFlow Escrow Program — Phase 4C

This isolated Anchor workspace implements escrow initialization, Client deposits, and milestone release guarded by both the recorded Client wallet and a one-time ProofFlow backend attestation. It is not connected to the Next.js frontend or Supabase. No refunds, disputes, deployment, or transactions were executed for this phase. This is a development foundation, not a production-ready escrow system.

## Environment and versions

The inspected Windows environment has the required CLIs through WSL: Anchor 0.31.1, Solana/Agave CLI 2.1.0, and platform-tools Cargo/Rust 1.79.0. Host Cargo is newer and is not a substitute for SBF compilation. Anchor's current installation guide directs Windows developers to use WSL. [Anchor installation guide](https://www.anchor-lang.com/docs/installation) · [Anchor changelog](https://www.anchor-lang.com/docs/updates/changelog) · [0.31.1/Solana pairing](https://github.com/coral-xyz/anchor/blob/master/bench/BINARY_SIZE.md).

`Anchor.toml` defaults to Devnet and has no Mainnet configuration. The test command explicitly overrides the provider to a local validator. Do not submit Devnet transactions as part of local tests.

## Install, build and test

Install Rust, the Solana CLI, and Anchor CLI in WSL using the [official Anchor instructions](https://www.anchor-lang.com/docs/installation). Verify the installed versions match the pins in `Anchor.toml`.

From `programs/proofflow_escrow/`:

```sh
npm install
cargo fmt --all -- --check
mkdir -p target/deploy
solana-keygen new --no-bip39-passphrase --silent --outfile target/deploy/proofflow_escrow-keypair.json
anchor keys sync
anchor build
anchor test --provider.cluster localnet
```

The workspace pins the Solana 2.1 and compatible transitive dependency graph for the Agave 2.1 platform-tools Cargo 1.79 parser. The lockfile constrains `blake3` to 1.5.5, `proc-macro-crate` to 3.2.0, `indexmap` to 2.11.0, `unicode-segmentation` to 1.12.0, and `zeroize`/`zeroize_derive` to 1.8.1/1.4.2. These avoid dependency manifests requiring Cargo's Edition 2024 support. Keep `Cargo.lock` committed and use `--locked` for repeatable builds. Host `cargo check --workspace --tests --locked` checks Rust host compilation; `anchor build` is still required to validate SBF compilation.

The local program-address keypair is generated under ignored `target/deploy/` and is separate from a user wallet. Keep it out of Git and do not disclose its private material. Use a separate disposable local test wallet if Anchor needs a provider keypair. `anchor test --provider.cluster localnet` uses the local validator; it does not send Devnet transactions.

### Devnet deployment (not run)

Before any deployment, configure a dedicated user-controlled Devnet deployment signer outside the repository. Verify the configured RPC and program ID first:

```sh
solana config set --url devnet
solana config get
anchor build
anchor deploy --provider.cluster devnet
```

These are instructions only. No deployment, deposit, or transaction was performed. Never point a production signer at Mainnet. Initialize the program configuration while the upgrade authority still exists; after setting it up and auditing the program, consider multisig governance or revoking upgrade authority.

## Authorization choice

Three models were considered:

1. **Client wallet only:** simple and gives the Client direct on-chain control, but the program cannot tell whether Supabase recorded a milestone approval.
2. **Backend attestation only:** can gate a Supabase approval, but gives a backend key a direct release capability. This is rejected.
3. **Client plus backend attestation (implemented):** the Solana transaction must be signed by the escrow's Client, and the transaction must contain a valid Ed25519 precompile attestation from the configured ProofFlow release signer. The backend cannot submit or authorize a transfer without the Client's transaction signature. The Client cannot bypass the configured attestor on an escrow created with the canonical protocol configuration.

The trusted release signer is stored in the global `ProtocolConfig` PDA. `initialize_config` verifies its caller against the current upgrade authority in the program's Upgradeable ProgramData account. Escrow initialization requires both this config and a backend-signed attestation, preventing arbitrary initialization or PDA squatting. The initialization attestation binds the program, escrow PDA, project identifier hash, Client, Freelancer, total and milestone allocations, configured signer, one-time nonce, and short expiry slot.

Only the ProgramData upgrade authority may propose, cancel, or execute release-signer rotation. A proposal has a 150-slot delay and emits proposed, cancelled, and rotated events. Existing escrows use the global current key, so rotation does not strand them. The backend key has no withdrawal authority; each release still requires the recorded Client's transaction signature. Governance must first check that a candidate key is not the Client key for any active escrow; the program rejects that collision during release but cannot enumerate every escrow PDA. Keep upgrade authority in a multisig: upgraded code can change custody rules.

### Backend approval verification

The trusted server must independently verify all of the following before signing initialization or release attestations:

- The user has a confirmed Client profile and owns the project.
- The assigned Freelancer and wallet are the recorded project participants. At initialization, confirm the Client owns the project and the assignment is accepted. Verify both wallet associations independently; browser-provided project IDs, role labels, profile IDs, and wallet keys are not proof.
- A submission for this exact milestone is approved, and the review was recorded by that Client (`approved_by`/`reviewed_by` match the authenticated user).
- The Client Supabase identity has a verified wallet association. This association flow is not implemented yet; it must be established with a wallet-signed challenge and stored server-side. Until then, the endpoint must refuse to issue authorizations.
- The escrow PDA, project hash, recorded Client, Freelancer, milestone index/amount, funding state, and pending on-chain milestone all match the verified project records.
- The nonce has not previously been issued/consumed for that escrow and the expiry is short-lived.

Do not accept browser-supplied role, Client ID, Freelancer ID, amount, approval state, or wallet mapping as proof. Do not expose the attestation private key, Supabase service key, or any signing secret to the browser. The database's `approved` value alone is not an on-chain payment authorization.

### Signed message format

The backend signs the exact concatenation below (no JSON serialization, whitespace, or floating-point amounts):

| Field | Encoding |
| --- | --- |
| Domain/version | ASCII `PROOFFLOW::ESCROW::RELEASE_MILESTONE::V1` followed by one NUL byte |
| Program ID | 32 raw bytes |
| Escrow PDA | 32 raw bytes |
| Project identifier hash | 32 raw bytes |
| Milestone index | 1 byte, zero-based |
| Lamport amount | `u64`, 8-byte little-endian |
| Client public key | 32 raw bytes |
| Freelancer public key | 32 raw bytes |
| Configured release-authority public key | 32 raw bytes |
| Nonce | 32 cryptographically random bytes |
| Expiry slot | `u64`, 8-byte little-endian |

The transaction places a canonical, single-signature Ed25519 precompile instruction **before** `release_milestone`. The program reads the Instructions sysvar and requires the current instruction to be this program's top-level instruction (no CPI), then requires the precompile's public key and full message to match the escrow's configured signer and the instruction's exact accounts/arguments. The parser requires the canonical self-contained instruction indices and exact data length; Solana's runtime verifies the Ed25519 signature before the release instruction executes. The signature cannot be moved to another program, escrow, project, milestone, amount, Client, Freelancer, nonce, or expiry without invalidating the message. The runtime-specific offsets are checked against Solana's [Ed25519 instruction format](https://github.com/solana-labs/solana/blob/master/sdk/src/ed25519_instruction.rs).

The escrow stores each consumed nonce and rejects repeats. The authorization expires at a Solana slot and is limited to at most 150 slots after the current slot. A released milestone is terminal and cannot be paid a second time.

## Account, custody and release behavior

- The escrow PDA uses seeds `[b"escrow", project_id_hash]`, so an identifier maps to one address. The 32-byte project hash must be derived consistently from the canonical application project UUID.
- The program-owned escrow account stores Client and Freelancer keys, total/deposited/released lamports, up to 32 milestone allocations/statuses, the rent reserve, used nonces, creation time, and bump. The updated maximum allocation includes room for 32 replay nonces; `rent_reserve` is recalculated for the enlarged account. This account layout is not deployed yet and is not compatible with any earlier deployed Phase 4A account.
- Phase 4C changes both `ProtocolConfig` and `Escrow` account layouts. No in-place migration is included. If any earlier program/config/escrow was deployed manually, do not upgrade and use it until a versioned account migration or fresh program ID strategy is designed and tested.
- `deposit_escrow` remains restricted to the recorded Client and uses integer lamports. `release_milestone` additionally requires that Client to sign, the global backend attestation to match, the account/PDA and recorded Freelancer to match, the exact preallocated amount, a funded escrow, a pending milestone, a fresh nonce, and a nonexpired slot.
- Before transfer, the program checks `deposited_amount - released_amount` and actual account lamports against the greater of the initialization-time reserve and the current `Rent::minimum_balance(Escrow::SPACE)`. It transfers exactly the milestone allocation, updates nonce/release/status atomically, stores the current reserve, and emits `MilestoneReleased`. Unsolicited lamports do not increase tracked deposits and cannot be released as milestone funds.
- No Admin, Freelancer, backend, or AI signer can substitute for the recorded Client signature. The backend key only attests to the off-chain review; it cannot initiate or sign a payment transaction.

The initialization attestation does not make the backend's database assertions true by itself. The API and wallet-identity checks above remain mandatory before frontend integration. There is no upgrade-authority-based refund, dispute override, or arbitrary withdrawal path.

Initialization uses a separate `PROOFFLOW::ESCROW::INITIALIZE_V1\0` domain and fixed-width concatenation: program ID (32 bytes), escrow PDA (32), project hash (32), Client key (32), Freelancer key (32), total lamports (`u64` little-endian), milestone count (`u8`), each exact allocation (`u64` little-endian), configured release signer (32), random nonce (32), and expiry slot (`u64` little-endian). The program requires a canonical Ed25519 instruction before initialization and enforces the same 150-slot maximum lifetime. Project UUID-to-hash derivation must be server-side and stable.

## Independent audit notes and locked-fund cases

- An initialized escrow that is never funded has no close instruction, so its rent reserve remains locked. A partially funded escrow also cannot release milestones because release requires `Funded`, and there is no cancellation/refund instruction; deposited lamports can remain locked indefinitely.
- A fully funded milestone remains locked until both the recorded Client can sign and the backend can issue a valid attestation. Lost Client keys, unavailable backend signing keys, or an off-chain dispute can prevent release indefinitely.
- If the ProgramData upgrade authority is lost or revoked, signer rotation is impossible. If both the Client and backend keys are unavailable, current escrow funds have no recovery path and may remain locked.
- A Client can initialize an escrow with a valid but incorrect ordinary beneficiary public key. The program now rejects the escrow PDA and config PDA as beneficiaries, but it cannot prove that an arbitrary system wallet belongs to the assigned Freelancer. The server must verify the wallet association before escrow creation; transfers to a wrong address are not recoverable.
- Direct lamport transfers to an escrow PDA do not update `deposited_amount`. Such excess is never released as a milestone allocation and can remain after all milestones are complete.
- A program upgrade authority can publish code that changes the custody rules. Use audited multisig governance or revoke upgrade authority only after configuration, review, and recovery planning.

These are explicit limitations, not recovery paths. Do not add an Admin or backend-only withdrawal to address them; each recovery mechanism needs a separately reviewed authorization policy and adversarial tests.

## Refund and dispute policy design (not implemented)

- **Cancellation before any release:** a distinct `cancel_escrow` instruction should require Client and Freelancer signatures plus a backend attestation that the project is cancelled under its recorded policy. It may return only the tracked, unreleased deposited amount to the Client, then close the account and return rent reserve to the rent payer. A Client-only arbitrary refund is not included.
- **Unreleased funds after project completion:** completion means every milestone is released. A project marked complete off-chain cannot release residual funds. Any residual due to direct transfers is not part of `deposited_amount` and needs a separately constrained recovery policy.
- **Disputed milestones:** a future explicit `Disputed` state should freeze that milestone allocation. No timeout or admin role should release it automatically. Resolution should require Client and Freelancer agreement or an independent arbiter under a pre-agreed multisig policy.
- **Expired projects:** expiry should only make a project eligible for the cancellation/dispute process. Time alone must not transfer funds.
- **Admin dispute resolution:** Admin cannot withdraw escrow. If an arbiter is necessary, configure a named arbiter/multisig before funding and enforce its threshold only for the disputed amount. Any resolution instruction must preserve rent and account for prior releases.

These require separate instructions, state transitions, authorization review, and tests; none are present in this release. Cancellation must be limited to tracked unreleased deposits, require Client and Freelancer authorization plus a backend attestation of the agreed cancellation condition, preserve current rent, and close only after state checks. Disputes need a preconfigured independent multisig/arbiter and amount-limited resolution; Admin alone is never sufficient. Expiry alone must not transfer funds.

## Future frontend transaction flow (not implemented)

1. A Client opens an approved milestone in the authenticated dashboard. The server checks the Supabase approval, ownership, assignment, and verified wallet link.
2. The server returns only the attestation signature, canonical message fields, nonce, expiry slot, and configured release-authority public key. It never returns private key material.
3. The browser builds an Ed25519 precompile verification instruction followed by `release_milestone`, including the escrow/config/Client/Freelancer/Instructions-sysvar accounts and exact lamports. It shows the Client the Freelancer, milestone, and amount in SOL for display only.
4. Phantom asks the Client to review/sign the transaction. The app reports pending until Devnet confirms it, then reads the escrow account/event and stores the transaction signature as on-chain evidence. Supabase approval alone is never displayed as a payment.
5. Expired authorization or failed/replayed transactions require a fresh server verification and authorization. The frontend cannot call a release path without a Client wallet signature.

Proposed API contracts (not implemented): `POST /api/escrow/initialize-authorization` with the application project identifier, and `POST /api/escrow/release-authorization` with `{ escrowAddress, milestoneIndex }`. The server derives the canonical project hash, identities, assignment, amount, approval, nonce, and expiry from trusted session/database/on-chain state; it returns signed canonical message data and signature only after all checks pass.

## Test coverage and status

The TypeScript Anchor suite covers initialization (including invalid backend attestations), deposits, releases, authorization failures, replay/expiry, rent protection, rotation authorization/delay, and use of the new signer by an existing escrow. `solana-program-test` additionally tests current rent minimum enforcement and a malicious CPI caller, with balance invariance on failure. Run only against localnet; no Devnet transactions are needed.

Validation on the inspected environment: `cargo fmt --all` completed; `cargo check --workspace --tests --locked` passed; `cargo test --workspace --locked` passed 4 tests (2 unit tests and 2 validator-level tests). `npx tsc --noEmit` passed for the TypeScript suite. SBF compilation remains unverified: Cargo 1.79 initially rejected modern locked Edition 2024 crates, so the lockfile was constrained; the subsequent platform-tools reinstall/build attempt was blocked by an HTTP 504 fetching the Agave platform-tools release from GitHub. No SBF build, Anchor TypeScript runtime suite, Devnet transaction, or deployment should be claimed as successful from this validation.
