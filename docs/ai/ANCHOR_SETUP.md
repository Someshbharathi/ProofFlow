# Anchor development setup

## Verified project pins

- `Anchor.toml` pins Anchor CLI 0.31.1 and Solana CLI 2.1.0 and selects Devnet as its configured provider.
- `programs/proofflow_escrow/programs/proofflow_escrow/Cargo.toml` pins `anchor-lang = 0.31.1` and Solana 2.1.0 test crates. The workspace lockfile is intended to keep Agave platform-tools compatible with Rust/Cargo 1.79.
- The Anchor tests are configured to use localnet; never run them against Devnet.

## Current host state

Ubuntu 24.04 under WSL 2 is available with rustc/Cargo 1.100.0, Anchor CLI 0.31.1, and Solana CLI 2.1.0. Windows Node 22.14.0 and npm 10.9.2 run the TypeScript suite; WSL itself has no Node runtime. No installation or administrator change was needed. PostgreSQL client tools are absent. The pinned project builds successfully despite the newer host Rust, using the configured Solana platform toolchain.

Phase 5 rechecked the active tool environment: sandboxed WSL commands return `E_ACCESSDENIED`, while narrowly scoped elevated read-only invocations work. Ubuntu 24.04 and `WslService` were already running; no WSL/service configuration changed. The installed `/home/somesh/.local/share/solana/install/active_release/bin/cargo-build-sbf` is Solana 2.1.0 with platform-tools v1.43. Anchor CLI selection requested missing platform-tools v1.59, so the updated program was built offline with the installed v1.43 toolchain into `/tmp/proofflow-phase5-security-audit-20261218`. This verifies SBF compilation without replacing the existing ignored deployment artifact or deploying to a validator.

The 2026-12-18 locked Rust workspace run passed 8 unit tests and 2 program tests. Anchor macro `unexpected_cfgs` warnings remain. The native local Supabase stack and browser runner use Windows Node and the pinned stack ID; default Supabase CLI config ports target a different stack and must not be used for migration operations.

## Supported setup path

Project docs recommend WSL for Windows. WSL is currently available, so no system setup is blocked. Use official Anchor installation guidance and pin compatible Rust, Solana/Agave, platform-tools and Anchor versions if rebuilding the environment. Do not run remote shell install scripts without inspecting and verifying their source.

From the program workspace, use the reviewed README sequence with locked dependencies: `npm install`, `cargo fmt --all -- --check`, `cargo check --workspace --tests --locked`, then `anchor build` and `anchor test --provider.cluster localnet`. Anchor build is necessary to verify SBF output; host Cargo checks alone are not enough. Generate any program keypair only under ignored `target/deploy/`, never print or commit private key material.

Verified: `cargo fmt --all -- --check`, `cargo check --workspace --tests --locked`, `cargo test --workspace --locked` (four Rust tests passed), and `anchor build` succeeded in WSL. Host compilation emits Anchor macro `unexpected_cfgs` warnings; keep them visible and assess during upgrades. The repository command `npm run test:anchor` passed all 29 TypeScript integration tests against a disposable local validator. The failure reproduced during earlier manual runs was validator setup: the program keypair had incorrectly been reused as upgrade authority, causing a signer/program account alias; the corrected setup also needed to fund the provider fee payer. Use a distinct test authority from the executable program ID and ensure the provider wallet is funded on localnet. No public-cluster deployment or transaction occurred.

`npm run test:anchor` runs Mocha only; it does not start a validator. Prefer `anchor test --provider.cluster localnet`, which orchestrates the local test flow. When starting a validator manually, load the program as upgradeable with a separate disposable authority, set the same authority as `ANCHOR_WALLET`, and pre-fund that local wallet. Never use the program's own keypair as its upgrade authority or point the test provider at Devnet/Mainnet.
