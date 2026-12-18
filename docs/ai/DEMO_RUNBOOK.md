# End-to-end demonstration runbook

## Phase 5 acceptance status

The local appeal state machine now allows one appeal during the seven-day award window and a unanimous three-arbiter resolution within 14 days. If the panel splits or a vote is unavailable, the demo action records `UNRESOLVED` and makes no transfer; the principal remains held pending a separate financial policy. Do not present this as recovered or settled funds. No administrator or AI override exists.

Migration `202612180001` is applied locally and pgTAP passes 59/59; application tests pass 65/65; Rust passes 10 unit and 2 program tests. The extended browser dispute/appeal/inactivity/governance journey is still pending. Do not run Authenticated browser acceptance against the local stack until disposable runtime credentials are rotated through a supported method. Existing ledgers and local database records must be preserved.

Updated: 2026-12-18 (Asia/Kolkata)

For extension and public test readiness see [Phantom and Devnet](PHANTOM_DEVNET.md). The current demonstration remains local. Never use the future deployment templates during the presentation.

## Phase 5 local verification — 2026-12-18

Sandboxed WSL calls return `E_ACCESSDENIED`; a narrowly scoped elevated call can inspect the already-running Ubuntu 24.04 distribution without system changes. The pinned `ProofFlowMvp` Supabase stack is healthy at API `127.0.0.1:56321` and DB `127.0.0.1:56322`. All 12 repository migrations through `202612170003` are applied locally; no migration was pending. pgTAP passes 56/56. Do not run the repository's default Supabase CLI target without the pinned stack ID: it targets config port 54322, which is not this stack.

The local Solana RPC at `127.0.0.1:8999` returns `getHealth=ok`. Keep WSL RPC and faucet endpoints private to the test host, do not forward them, and never substitute a public endpoint in local acceptance. All existing validator ledgers remain preserved. The updated Rust code passes the contract tests and the SBF build output was written to a fresh temporary path; no program was deployed in this verification.

Phase 5 adds a normal arbitration path after inactivity escalation and retains voting for legacy `REVIEW` accounts. Appeal review now has a bounded unanimous panel round; no-quorum outcomes remain held pending a financial policy. Do not demonstrate appeals as recovered where no quorum forms or use a production chain. See the [Phase 5 audit](PHASE5_SECURITY_AUDIT.md) and [blockers](BLOCKERS.md).

AI review and benchmark are offline only: 20 synthetic examples, 17 matched draft labels, three disagreements (2, 5, 7), zero provider requests and zero cost. Keep external AI disabled. This does not count as independent human label review.

## Phase 4 acceptance — 2026-12-18

The pinned local Supabase stack was restarted and verified: API health returned HTTP 200, DB TCP was available, and the local migration ledger showed all 12 repository migrations through `202612170003`. No migration was pending. The complete pgTAP suite passed 56/56.

The dedicated Phase 4 validator ran on loopback RPC 8999 and faucet 9999 using a new ext4 ledger at `~/.cache/proofflow/phase4-lifecycle-recovery-20261218`. The existing `phase4-lifecycle-02` and 8899 ledgers were preserved. The local upgrade-authority test key received a finalized 5 SOL airdrop from the new validator's faucet. `node --experimental-strip-types scripts/lifecycle-local.mjs` passed its governance, rejection, cancellation, refund, close and surplus checks.

Run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\run-local-browser-acceptance.ps1` for the Phase 4 browser test. It creates synthetic Client/Freelancer accounts, assigns a two-milestone project, opens and accepts terms, funds both allocations, releases an approved milestone, mutually cancels the remaining allocation, refunds the Client, and closes the vault with the exact rent return. It validates seven finalized immutable receipts, role authorization, stale replay rejection and idempotent close replay. The passing run recorded 20,000,000 lamports deposited, 10,000,000 released, 10,000,000 refunded and the full reserved rent returned. A pending public transaction signature is preserved and retried until finalized reconciliation. The Playwright test wallet adapter is not the Phantom extension.

Regression evidence: pgTAP 56/56; application validation 60/60 plus typecheck, lint and optimized build; offline Rust tests 10/10; lifecycle validator checks passed; Phase 4 browser acceptance passed. No external AI, public cluster, production service, live funds or deployment was used.

## Phase 4 validator checks

Use a dedicated disposable validator on 127.0.0.1 port 8999 with the rebuilt upgradeable program, isolated funded test upgrade authority and test attestor. Run `node --experimental-strip-types scripts/lifecycle-local.mjs` only on this fixture. It creates local panel keys if absent, submits synthetic transactions and exercises a proposal and cancellation of signer rotation. It advances the council epoch and leaves sample disputes and surplus in place. Never run during a wallet demo. Keep the original 8899 ledger separate.

## Phase 3 presentation — local synthetic accounts

Use the isolated setup below with migration `202612170001` present. The four-test run verifies the following presentation. Show sanitized local captures if the stack is unavailable. Do not open an interactive wallet without approval.

1. **Problem, 20 seconds.** Show the ceramics client’s brief and a single accessible launch-page milestone. Distinguish budget, approval and paid amounts.
2. **Funding, 30 seconds.** Show both synthetic participants, verified wallet ownership and finalized deposit. A separate recovery example pastes the previous public signature into **Recover a previous transaction** in a new session. Reconciliation does not sign a replacement payment.
3. **Review, 40 seconds.** Show the submitted note, the local text checklist and the last five private checks after reload. The separate dispute note is a page-only draft. Clear it. The in-app bell lists workflow events. No dispute is filed and no funds freeze.
4. **Payment, 25 seconds.** Show the blocked release before review, Client approval, the separate wallet signature and the receipt. Phase 3 finalized slots were 195953, 195990 and 196053. The Freelancer gained 10,000,000 test lamports. The project workflow remains independent of settlement.
5. **Limits, 15 seconds.** Identify Playwright signing, the local validator and deterministic matching. `npm.cmd run benchmark:ai` runs the offline checklist with synthetic notes. Real AI results, extension acceptance and public deployment remain unverified.

## Verified limits

- Authentication, project/milestone workflows, deliverable submission/review, wallet ownership verification, and read-only Devnet balance paths have code in the repository. Provider configuration and production behavior still need an authenticated end-to-end run.
- Local Supabase migrations and pgTAP schema regression checks pass on the isolated WSL database. Production schema/history has not been reconciled and no live migration is authorized.
- Client project details include local-only transaction construction, wallet signing/submission and finalized chain/database reconciliation. The full Chromium suite passed with ephemeral signing keys. Real Phantom remains unverified.
- Main dashboard sample financial values are explicitly labeled demo/illustrative.

## Safe demo sequence

1. Start the web application against a disposable Supabase project or local stack with test-only accounts and no production credentials.
2. Show sign-in and role-specific dashboards; call out any remaining illustrative figures.
3. Create a project and milestones; state that the budget and milestone allocations are workflow data and are not funded escrow.
4. Use separate test Client and Freelancer accounts to exercise assignment, deliverable upload, review, revision, and approval states.
5. Show wallet verification with the test adapter, initialization, reload, finalized reconciliation and deposit.
6. Demonstrate the deterministic checklist, separate Client approval, release and final receipts. State the production and real wallet limits.

## Demonstration evidence to collect

- Browser screenshots or recording with test identities only.
- Test command results and local database migration-history output.
- The exact mock fixture label wherever chain state is simulated.
- Any UI error state or unsupported provider configuration encountered.

Never use production user records, production migration credentials, a production wallet, or live settlement for this demonstration without separate approval.

## Reproducible hackathon demonstration

### Sample project

- Client account label: `Local Client <random suffix>`
- Freelancer account label: `Local Freelancer <random suffix>`
- Project: **Accessible product launch page for a local ceramics studio**
- Brief: build a clear hero, product highlights, mobile layout, keyboard navigation, and a contact section.
- Milestone: **Accessible responsive launch page**, allocated 0.01 SOL in the local acceptance flow.
- Sample submission: a responsive mobile page with keyboard navigation, visible focus states, product highlights, and a contact section.
- These accounts are generated with random `.example.invalid` email addresses and high-entropy temporary passwords by `tests/browser/browser-project.ts`. The test-only wallet adapter holds ephemeral keys in the Playwright process. It does not test the Phantom extension.

### Setup and repeat

1. In Ubuntu-24.04 WSL, identify the original native stack by ID prefix `c750752f`. If stopped, use `SUPABASE_EXPERIMENTAL_STACK_ENABLED=1 supabase stack restart --stack c750752f`. Starting by name on another branch can select a different volume. Check API port 56321 and DB port 56322 on 127.0.0.1. Keep the runtime environment private.
2. If stopped, resume the existing ledger in WSL with `solana-test-validator --ledger ~/.cache/proofflow/validator-ext4-20261214 --bind-address 127.0.0.1 --rpc-port 8899 --faucet-port 9900`. Never reset the ledger. Keep WSL NAT isolated. RPC, WebSocket and faucet sockets still bind wildcard addresses inside WSL. Do not forward these ports. Use only loopback RPC. Require a finalized synthetic airdrop before relying on transaction processing.
3. For Phase 4 acceptance, run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\run-local-browser-acceptance.ps1` in a child process. It defaults to the lifecycle acceptance spec, reads pinned stack settings into memory with CLI telemetry disabled, checks the loopback endpoint, and starts Next on port 3111. Preserve `.env.local`. Browser network requests outside loopback are blocked, including Devnet.
4. The full test creates unique synthetic accounts, verifies wallet ownership, creates the sample project and assignment, initializes and funds an escrow on the loopback validator, submits the sample deliverable, runs the deterministic checklist, records Client review, releases the approved milestone, and checks finalized database transaction rows and accounting.
5. Present deterministic evaluation as local text matching, not an AI model. Present the wallet as a test adapter, not Phantom. Present signatures as local-validator evidence, not Devnet or Mainnet transactions.

### Reset and recovery

- A normal repeat creates new accounts and projects. Existing synthetic rows and validator history remain in the disposable stack. Test titles are distinct and timestamp-free random suffixes avoid collision.
- Do not reset only the database while retaining the validator ledger, or reset only the validator while retaining database escrow state. That creates inconsistent synthetic state.
- For a clean-room reset, stop and recreate the disposable `ProofFlowMvp` stack and its paired disposable validator using the local setup procedure that created them, then apply repository migrations only to that local stack. Verify the Supabase and validator endpoints are loopback before starting the app. This reset is scoped to the disposable stack and its local test ledger. Never apply these reset steps to a linked or production project.
- If the full payment journey completed but the UI session ended before reconciliation, reopen the same synthetic Client project, confirm the saved signature appears, and use **Retry reconciliation**. Do not initialize, deposit or release again while a transaction signature is awaiting reconciliation.
- `tests/browser/00-local-escrow-recovery.spec.ts` interrupts reconciliation, closes both browser contexts and restores the public signature in a fresh synthetic session. It verifies a single finalized initialization and zero deposited or released lamports. This simulates recovery with a known signature. Closing a tab can lose session storage.

### Demo script and contingency plan

1. Introduce the Client and Freelancer as synthetic local accounts and show their different workflow views.
2. Create the ceramics-studio project, assign the Freelancer, and accept the invitation.
3. Verify both test wallet identities. Explain that the challenge proves key control for the supplied address and does not prove a production wallet or cluster.
4. Initialize and fund the local escrow. Show the pending/confirmed card and explain that only finalized chain state plus matching database reconciliation counts as settlement.
5. Submit the deliverable, run the deterministic requirement checklist, and explain that a human Client decides whether to approve.
6. Approve the milestone, sign the release with the Client test wallet, then show the finalized escrow totals and the separate project workflow status.
7. Close by stating that refund/dispute/recovery instructions, production migration reconciliation, real Phantom acceptance and public-chain deployment are outside this demonstration.

- **Internet outage:** the browser acceptance runner blocks non-local requests, including Devnet balance lookup. Continue only if local Supabase and validator are already healthy. Use captured screenshots as labeled prior local evidence if local dependencies are unavailable. Never imply an external service or AI was tested.
- **RPC failure:** stop before a second transaction. Preserve the returned signature and use status/reconciliation checks. If finality cannot be established, label the transaction pending and do not claim payment completed.
- **AI provider failure:** no external provider is configured. The local deterministic checklist remains available and clearly labeled. If the evaluator itself fails, continue the human review path without claiming AI output.

## Verified service-level settlement — 2026-12-14

The following run used disposable local Auth users, test-only wallets, the isolated `ProofFlowMvp` Supabase stack, and a loopback Solana validator. It is service-level evidence; the browser/Phantom journey was not exercised.

| Evidence | Captured result |
| --- | --- |
| Database lifecycle | `completed` |
| Allocated / deposited / released | 10,000,000 / 10,000,000 / 10,000,000 lamports (0.01 SOL) |
| Final on-chain escrow | Program-owned; status `complete`; deposited and released amounts both 10,000,000 lamports; milestone `released` |
| Database milestone | Funded 10,000,000 lamports; released 10,000,000 lamports |
| Freelancer balance | 100,000,000 lamports before release; 110,000,000 after, a 10,000,000-lamport increase |
| Client final balance | 78,873,800 lamports |
| Finality | The integration run received finalized confirmations and the API reconciled each transaction; all three DB transaction rows show `finalized` and a finalization timestamp |

Recorded local-only signatures:

- Initialization: `5QxxwtHJrvvLnxzuZpXC8o3FH42CwrFgad9oo3T866pWTeA8vA9wNyQmREeWcUUsqQnvmi1Axf7BeBPCE9nCbi3k`
- Deposit: `32jWWERrqYk3b6Z7gQbAeUqTBQmLmfXYGRL4MFHCkABGgpKAvHvrdKNDSs45F98vTyFYwpydNNds3Xo1WqgqpcJG`
- Release: `41XNWqAsXPp5CL2jF8c8Z6ngR8qGhtmGVjP5f94io3SRm7t2PkXn9M4dSWBEGk5kG2MpopstWsBqJuXwkfNRa4g3`

Negative results observed in the harness: wrong-key wallet signatures rejected; incorrect escrow PDA initialization rejected without creating the expected escrow account; duplicate initialization, zero and excess funding rejected; Freelancer release authorization rejected; Client-only initialization rejected for the Freelancer; replayed release rejected without changing the settled Freelancer balance. Reconciliation retry returned the same transaction record. The deterministic deliverable check remained advisory and did not approve or authorize payment.

A subsequent read-only report reconfirmed the database totals and matching completed escrow account, but the local validator RPC no longer returned transaction detail for these signatures. Keep the signatures as captured test-run evidence, not as currently retrievable chain history. No live network, production database, or real funds were used.

## Reproducible local service test

Tracked runner: `scripts/local-escrow-e2e.mjs`, invoked with `npm run test:escrow:e2e:local`. It refuses non-loopback HTTP URLs and requires process-only values for the local Supabase publishable key, local service-role key, and local validator funder key. It does not read `.env.local` or log credential values.

Run only against a disposable local Supabase stack and validator:

1. Start the local stack and validator, then start the web app on `127.0.0.1:3100` with Supabase and Solana settings from that local stack. Verify the application, Supabase, and validator URLs are all loopback before starting.
2. In the test process, set `LOCAL_APP_URL`, `LOCAL_SUPABASE_URL`, `LOCAL_SUPABASE_PUBLISHABLE_KEY`, `LOCAL_SUPABASE_SECRET_KEY`, `LOCAL_SOLANA_RPC_URL`, and `LOCAL_VALIDATOR_FUNDER_SECRET_BASE64`. Keep secret values in environment memory; do not print them or save them to a tracked file.
3. Run `npm run test:escrow:e2e:local` from the repository root. The test creates synthetic Auth users, a project/milestone and disposable validator wallets. Test rows remain in the disposable stack; recreate/reset only that local stack before a clean repeat.
4. The runner checks wallet signatures, ownership/role restrictions, PDA validation, finalized init/deposit/release reconciliation, idempotency, accounting, and replay protection. It does not exercise the browser or prove production behavior.

## Browser receipt — 2026-12-17 IST

All four tests passed in 4.0 minutes with no skips. The Client and Freelancer used an ephemeral Playwright wallet adapter. The checklist ran locally. No Phantom extension, external model or public network was tested.

| Action | Finalized slot | DB timestamp (UTC) | Public local transaction signature |
| --- | ---: | --- | --- |
| initialization | 173245 | 19:47:35 on 2026-12-16 | `4mp7CHtM9uLtvmZd7CfJQjeJJz1H7ecX4diUkRNJCHHuSw78hMZCb7xFBoWYpF6sk3waYFiPinuX9Hrf55zeEwU` |
| deposit | 173286 | 19:47:52 on 2026-12-16 | `9JDkyB8XujJT7a9v6mbyU1cnGSpwHtS5TctrwrtLh7L4G6ULx5NUqb1kCaoLn2aXk6mTNroBj1snoq9WdHwmxRX` |
| release | 173371 | 19:48:28 on 2026-12-16 | `5Ms4DaMPSBcYYj1EVnmSzqjTiEjMoMCeHAcDzFKUce8nfhW5yMvGbq5iVfQcBc9FXog5kHioPLVZzh8NenU7P5uz` |

The derived program-owned account matched both wallets, had status `complete` and one released milestone. Allocation, deposit and release each matched the database at 10,000,000 lamports. The Freelancer gained 10,000,000 lamports. Escrow was `completed` while project workflow stayed `in_progress`. All three distinct signatures were finalized without errors at capture. Older history can be pruned.

Release requests before approval, from the Freelancer after approval, and after settlement returned 409, 403 and 409. The completed-payment view fit Chromium widths of 320, 390 and 768 CSS pixels. See `finalized-escrow.png`, `finalized-escrow-mobile.png`, `recovered-local-initialization.png` and `local-receipt-*.json` in ignored `test-results/`. Keep browser reports and session context private.
