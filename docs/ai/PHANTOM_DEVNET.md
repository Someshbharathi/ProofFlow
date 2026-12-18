# Phantom acceptance and Devnet release plan

**Status on 2026-12-18 — preparation only.** The supervisor renewed Computer Use permission specifically for isolated Phantom testing, but the current Computer Use host reports no available browser or native app, so no extension interaction was possible. No actual extension verification, Devnet RPC request, faucet, deployment or public transaction was performed. When the browser host is available, use only fresh disposable wallets and an isolated browser profile; never access recovery phrases, private keys or real funds. This plan separately gates a Devnet build/environment, release governance, deployment and test transactions. Never use production accounts, the production database, real funds, the local program keypair or any local attestor on a public cluster.

**Local validator compatibility:** Phantom's current supported Solana test networks are Devnet and Testnet, and Phantom says custom networks cannot be added. Therefore the real extension cannot directly use the local validator RPC. Keep the local end-to-end lifecycle on the existing Playwright adapter. Real Phantom acceptance can check Devnet connection, account switching and a wallet-ownership message signature with fresh disposable wallets; this does not validate a Devnet escrow transaction or deployment. See [Phantom test networks](https://help.phantom.com/articles/5997313271699) and [custom network support](https://help.phantom.com/articles/46595961428627).

## Real Phantom acceptance sheet

Record date, operator, isolated browser profile, OS, extension version, app commit and origin, approved network and genesis, program ID, scenario, expected result, observed result and sanitized evidence. Every item is **untested** until exercised with the real extension. No injected Playwright adapter. The operator controls all secret and extension prompts. Never record recovery phrases, private keys, cookies, bearer values or copied signed payloads.

- [ ] Verify the official extension and a fresh test-only account in each of two separate profiles. Remove conflicting wallet extensions. Validate the site origin and visible extension identity. Check locked, missing extension and rejected connection states. Reject should leave the account disconnected.
- [ ] Under browser-only authorization keep services loopback and block all remote RPC. If the extension needs public connectivity, stop and record the limitation. Use disposable Client and Freelancer logins. Confirm connect, explicit account selection, account change, disconnect and reconnect. No signing until requested. Wallet address must match the assigned role. Switching accounts clears stale verification.
- [ ] Inspect the human-readable login challenge for expected origin, account, nonce and expiry. Reject once. Sign a fresh message and verify the correct user owns the wallet. Test replay, expiry and wrong account rejection. Check that message signing cannot trigger a transfer.
- [ ] Confirm [Phantom Testnet Mode](https://help.phantom.com/articles/5997313271699) and explicitly choose Solana Devnet for the isolated Devnet profile. Verify network independently by RPC. Phantom's banner, balance and connected key do not prove the app's RPC. Do not try to add a local custom RPC; it is not supported. Never disable wallet safety warnings or switch networks silently.
- [ ] Inspect fee payer, network, program, transaction instructions, amount, rent, fees and recipient against the independent manifest. Reject a signature and confirm no submission. Test a changed account and expired blockhash. Require a new reviewed message if terms expire. Reject any unexpected instruction, unknown destination, simulation failure or opaque warning.
- [ ] Execute the authorized demo below. Confirm Client approval and a separate release signature. Try the Freelancer role and a second release. Exercise reload after confirmation, closed-tab recovery by public signature, RPC failure and delayed finality. Verify no duplicate transfer. Check keyboard focus and touch layouts. A physical mobile wallet test needs its own device pass.
- [ ] Retain only sanitized screenshots, public transaction identifiers, slots, verified deltas, DB totals and failures. Disconnect test sites. A failed or skipped item remains open.

## Gate 1 · resolve release dependencies

Current `signAndSubmitLocalTransaction`, escrow API routes and runner deliberately reject non-loopback RPC. The existing program ID is shared by the local and Devnet stanzas of `Anchor.toml`, Rust `declare_id!`, TypeScript and a database check constraint. **Changing an environment URL cannot enable a Devnet demo.** Do not edit a historical migration or relax local checks.

For a future reviewed release, create a separate Devnet program identity and isolated database. Build a cluster-specific target with matching Rust ID, Anchor configuration, generated IDL, TS program constant, PDA derivation, decoders, signature domains and a forward-only database migration pinning that network and program. Keep the original local target and service harness unchanged. Add Devnet-specific authorization and reconciliation adapters that fail closed on any mismatched app, RPC, database, program, genesis or attestor. Bind authorizations to cluster domain and program. Verify cross-cluster replay rejection. Require an approved non-production origin and explicit session authorization. None of those Devnet changes exists today.

Freeze a manifest with Git commit, build tools, program public key, upgrade authority, separate deployment fee payer, attestor public key, config PDA, synthetic account identifiers, hashes for ELF/IDL and an approved Devnet genesis hash independently verified against two trusted endpoints. Never derive the expected value solely from the endpoint being checked. Rehearse the exact artifact in isolation first. Current tools are Anchor 0.31.1 and Solana CLI 2.1.0. Verify the target cluster still supports the build and loader. A toolchain upgrade needs a new rehearsal.

## Gate 2 · credentials, funding and configuration

The following names are proposed for a future isolated Devnet release. They grant no access in the current app.

| Setting | Source and validation |
| --- | --- |
| `PROOFFLOW_DEVNET_RPC_URL`, `NEXT_PUBLIC_PROOFFLOW_DEVNET_RPC_URL` | Allowlisted HTTPS Devnet endpoints returning the manifest genesis. Public URL contains no key. Use `https://api.devnet.solana.com` only for permitted low-volume tests. Disable redirects and network fallback. |
| `PROOFFLOW_DEVNET_PROGRAM_ID`, `NEXT_PUBLIC_PROOFFLOW_DEVNET_PROGRAM_ID`, `PROOFFLOW_DEVNET_GENESIS_HASH` | Exact manifest values checked at startup and before signature, submission and reconciliation. |
| `PROOFFLOW_DEVNET_ATTESTOR_PUBLIC_KEY`, `PROOFFLOW_DEVNET_SIGNER_REF` | Separate server-side signer handle and pinned verification key. No raw private material in source, frontend, commands or logs. |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | Dedicated synthetic stack with verified migrations and RLS. Only the narrow server writer receives the privileged credential. No production connection or user data. |

Use a new Devnet-only deploy identity, independent upgrade signer and fee payer, isolated attestor and two dedicated Phantom wallets. Prefer a supported hardware or managed signer. Both current config initialization and rotation verify the actual upgrade authority, so a multisig PDA needs an approved, tested governance invocation path. A CLI signer cannot impersonate a PDA. Stop if custody and signer capabilities are unresolved.

After explicit funding permission obtain test SOL from the [Solana faucet](https://faucet.solana.com) for the deployment payer, config payer and test Client. Never purchase or bridge assets. Estimate program, ProgramData and temporary buffer rent from actual deployment sizes, config and escrow rent with `getMinimumBalanceForRentExemption`, and each fee with `getFeeForMessage`. Require a reviewed cap and headroom before sending. The upgrade authority pays for config in the current instruction. The Client covers escrow rent, fees and 0.01 test SOL. Ensure the Freelancer has an active dedicated account. Confirm finalized balances for all parties and record a pre-release balance.

## Gate 3 · reviewed deployment sequence

These are operator templates only. Use a fresh isolated checkout after Gate 1. Variables represent verified public addresses or signer handles supplied by the approved custody process. No persistent CLI default changes. Never omit the explicit cluster. Complete any build, toolchain or funding gap before the deploy line.

Before any deploy approval, use `node scripts/devnet/preflight.mjs` with these five non-secret values in the process environment: `PROOFFLOW_DEVNET_RPC_URL`, `PROOFFLOW_DEVNET_GENESIS_HASH`, `PROOFFLOW_DEVNET_PROGRAM_ID`, `PROOFFLOW_DEVNET_FEE_PAYER_PUBLIC_KEY`, and `PROOFFLOW_DEVNET_ELF_PATH`. The script accepts only official HTTPS Devnet RPC, requires a separate program ID and exact manifest genesis, checks the target is absent at finality, hashes the artifact, estimates current rents/fees and prints a sanitized report. It never loads a private key, signs, or submits a transaction. Its unit tests run offline. Do not treat the local rent estimate as the Devnet result.

```sh
cd programs/proofflow_escrow
cargo test --workspace --locked
anchor build
sha256sum target/deploy/proofflow_escrow.so target/idl/proofflow_escrow.json
solana genesis-hash --url "$DEVNET_RPC"
solana balance "$DEPLOY_PAYER_PUBKEY" --url "$DEVNET_RPC"
solana balance "$UPGRADE_AUTHORITY_PUBKEY" --url "$DEVNET_RPC"
solana program show "$DEVNET_PROGRAM_ID" --url "$DEVNET_RPC"
```

Compare each output with the manifest. For a first deployment require a confirmed absent target account via finalized `getAccountInfo` on both RPCs. Distinguish null from network failures. Any existing program requires a separate upgrade decision. Check program keypair public key, loader type, config address and program/IDL digest. Do not run a default Anchor deploy or the local test suite on Devnet. With specific approval of this exact binary and public key only, the direct-signer deployment template is

```sh
solana program deploy target/deploy/proofflow_escrow.so \
  --url "$DEVNET_RPC" --program-id "$PROGRAM_SIGNER" \
  --fee-payer "$DEPLOY_PAYER" --upgrade-authority "$UPGRADE_AUTHORITY"
solana program show "$DEVNET_PROGRAM_ID" --url "$DEVNET_RPC"
solana program dump "$DEVNET_PROGRAM_ID" "$FRESH_VERIFICATION_PATH" --url "$DEVNET_RPC"
```

Use the approved governance transaction instead of the direct-signer template where needed. Verify transaction finality independently. Check executable flag, upgradeable loader owner, ProgramData PDA, expected deployment slot, upgrade authority and code bytes. Compare the original ELF byte-for-byte against the dumped prefix and allow only verified zero padding in allocated trailing space. Halt on discrepancy. See [Solana deployment documentation](https://solana.com/developers/docs/programs/deploying) and [cluster reference](https://solana.com/developers/docs/references/clusters).

### Configure the attestor

1. Derive `config = findProgramAddressSync([utf8("config")], programId)` and `programData = findProgramAddressSync([programId.toBuffer()], BPF_LOADER_UPGRADEABLE_PROGRAM_ID)`. Check finalized owner and absence of config. Unexpected existing config is a stop condition.
2. With a reviewed IDL client construct `initializeConfig(attestorPublicKey)`. Supply `upgradeAuthority` as writable signing payer, `config`, `program`, `programData` and `systemProgram`. Validate the attestor is nonzero and distinct from participants and upgrade authority. Simulate, independently decode, sign with the approved upgrade authority and submit once.
3. At finality decode the program-owned `ProtocolConfig`. Verify discriminator, bump, initializer, trusted release authority, zero pending authority and rotation slot. Verify a non-transactional test signature against its public key. The signer must reject arbitrary messages and limit actions to validated project initialization and approved milestone release. Preserve the 150-slot maximum authorization window and unique nonce checks. No AI decision input.
4. Existing rotation is propose, wait at least 150 slots and execute with the upgrade authority, or cancel before execution. It is not an immediate revocation mechanism. Do not transfer or revoke upgrade authority without a separate reviewed recovery plan.

## Gate 4 · demo and incident handling

Create one synthetic project, invite and join, verify both wallets and freeze a single 10,000,000-lamport allocation. Derive its PDA using the escrow seed and SHA-256 of 16 UUID bytes. Initialize with Client and attestation, deposit the exact allocation, submit work, show the labelled checklist, require Client review and separately sign release. At each step compare finalized signatures, transaction instructions, program owner, expected PDA, config, immutable wallets, allocation, nonce, account counters and matching DB receipt. Final acceptance requires exactly one release and a 10,000,000-lamport Freelancer increase with Client paying fees. Capture no private content. Keep app deployment disabled outside the approved demo.

## Phase 5 deployment observability and cost worksheet

The updated offline SBF build is 499,208 bytes. The pinned local validator quotes approximately **3.48 test SOL** rent-exempt for a 500,000-byte account. A Devnet-sized buffer and ProgramData account therefore need a peak liquidity estimate near **7.0 test SOL** together, plus the program account, config account, transaction fees and any Client demo funding. Buffer rent is normally recoverable after a successful deployment; ProgramData rent remains reserved. Use **7.5 test SOL** as a planning cap for the deployment payer pending an exact Devnet `getMinimumBalanceForRentExemption`/`getFeeForMessage` preflight against the final artifact and account lengths. This is a local-rent estimate, not a quote or authorization to request/send funds. Do not purchase or bridge SOL.

After a separately approved public transaction, link only verified public signatures with the Devnet cluster parameter, for example `https://explorer.solana.com/tx/<SIGNATURE>?cluster=devnet`; program/account links use `https://explorer.solana.com/address/<PUBKEY>?cluster=devnet`. An explorer page is supplementary evidence. Independently verify finalized RPC transaction, genesis, account owner, ProgramData authority, program bytes, account state and recipient deltas. Never include secret material in explorer URLs or evidence.

- **Ambiguous send or RPC outage.** Stop new actions. Retain public signatures and check independent finalized history, account state and transaction instructions. Reconcile idempotently. Never automatically re-sign an uncertain transfer.
- **Failed deploy.** Inspect program and buffer state read-only, preserve hashes and control of the buffer authority. Resume only with the same verified artifact and separate authorization. Never auto-close a program or buffer.
- **Bad upgrade.** Disable the affected deployment and attestor issuance. Preserve events, balances and database state. If account layouts are compatible, independently review and re-deploy the prior signed artifact to the same ID via the approved upgrade authority, then repeat verification. Otherwise require a forward-compatible repair. A first deployment has no earlier binary to restore.
- **Compromised signer or wrong cluster.** Stop signing immediately, isolate keys, inventory outstanding authorizations until expiry and coordinate separately approved rotation. Backend shutdown cannot invalidate a leaked key or stop direct on-chain instructions. Network mismatch means quarantine and separate reconciliation. Never switch to Mainnet.
- **Database failure, lost key or reset.** Keep the UI unverified and replay only proven finalized evidence into a compatible isolated index. A database rollback cannot reverse a transfer. Devnet resets may destroy history. Missing evidence, inaccessible upgrade authority, unavailable attestor or missing refund instructions can strand test balances. Retire the demo with explicit incident notes and preserve the original local environment.
