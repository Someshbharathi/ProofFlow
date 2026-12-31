# End-to-end demonstration runbook

## Recovery hold — 2026-12-31

Do not run the browser demo against stack `5ced1e0f` until the local authentication keys have been rotated through a supported procedure that preserves its volume. A status command unexpectedly emitted those keys; their values are not recorded and must not be used. Once the supervisor supplies the approved rotation path, verify loopback API/Auth health, DB health and all 16 migrations, then resume only the paired `phase6-fresh-20261229-01` validator ledger without reset. Verify current program/council state and finalized reconciliation before launching the documented browser runner. No service or ledger mutation was performed during this recovery checkpoint.

## Local escrow endpoint requirement — 2026-12-29

The local escrow API routes, signer loader, browser wallet signer and legacy action panel require root-path `http://` loopback endpoints. Do not include userinfo, query strings or fragments. This matches the isolated browser runner's fail-closed endpoint check. After all source guard changes, the focused `tests/browser/escrow-acceptance.spec.ts` run passed 3/3 on stack `5ced1e0f` and fresh validator RPC 28011. The preceding full-suite 7/7 result belongs to the dashboard milestone before this guard change.

## Dashboard and role acceptance — 2026-12-29

The complete isolated browser command below passed 7/7 on stack `5ced1e0f` and fresh validator ledger `phase6-fresh-20261229-01` at loopback RPC 28011. The additional case checks anonymous and cross-role dashboard fallback redirects and links from each fallback to finalized transactions. The dashboard calls the signing route “Local escrow” when the configured RPC is loopback; the Devnet wallet balance is read-only and does not select the escrow network. Verify local endpoints and finalized validator progress before rerunning. Browser wallets in this command are the Playwright test adapter, not Phantom.

## Recovered local fixture — 2026-12-29

The pinned Supabase stack `5ced1e0f` was resumed with its preserved volume and inspector port 28083. All 16 migrations and pgTAP 64/64 passed. The old `phase6-acceptance-20261221-01` ledger has a zero-byte latest snapshot and must stay preserved. A separate recovery copy later failed validator discovery and is also preserved. Current acceptance uses fresh ledger `~/.cache/proofflow/phase6-fresh-20261229-01` at loopback RPC 28011 with the existing upgradeable SBF, local-only authority and initialized council. The lifecycle harness and full browser suite passed 6/6. Before repeating, verify RPC health, advancing finalized slots, program and council accounts, and the pinned Supabase endpoints. Resume this fresh ledger without `--reset`; if it cannot resume, prepare another isolated fixture and retain the existing ledgers.

The browser command remains `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\run-local-browser-acceptance.ps1 -AllBrowserAcceptance -ValidatorRpcUrl http://127.0.0.1:28011`. It loads disposable credentials only into its child process. The Playwright wallet adapter is not Phantom. Timed appeal/quorum/inactivity/governance paths remain contract-tested only.

## Current verified setup — 2026-12-21

The latest full local browser acceptance passed 6/6 with the isolated Supabase stack `5ced1e0f` (loopback API 56421, DB 56422, functions inspector 28083) and a new disposable validator ledger `~/.cache/proofflow/phase6-acceptance-20261221-01` on loopback RPC 28011. This validator loaded the current SBF as an upgradeable program and was initialized with the existing project-scoped local-only authority/attestor and council setup. `scripts/lifecycle-local.mjs` passed before browser acceptance. No prior ledger was reset; preserve the stalled 27997 ledger and the incomplete 28001 ledger too. Do not retrieve or reuse the compromised temporary phrase.

The exact acceptance command was `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\\scripts\\run-local-browser-acceptance.ps1 -AllBrowserAcceptance -ValidatorRpcUrl http://127.0.0.1:28011`. It passed recovery, same-origin wallet request, client/freelancer payment, refund and vault closure, dispute response, and the responsive receipt view. `zz-finalized-escrow-ui.spec.ts` intentionally runs after lifecycle fixtures so it pairs a recent database receipt with the validator that created it. The test-wallet adapter is not Phantom. Multi-day appeal/quorum/inactivity/governance browser acceptance remains open.

After adding direct receipt-page assertions, the targeted escrow browser spec passed 2/2; it checked the Client’s finalized 0.02 SOL deposit and 0.01 SOL release and the Freelancer’s finalized 0.01 SOL payment. This targeted run used synthetic accounts and the same local services.

Latest current-code checks: `npm.cmd run validate` passed typecheck, ESLint, 80/80 app tests and optimized build; locked Rust workspace passed 14 unit + 5 program tests; Anchor passed 29/29; lifecycle harness passed. Local Supabase migration history is 16; pgTAP 64/64 was last verified on 2026-12-19 and was not rerun because this checkpoint changed no DB code.

### Clock-test boundary

Do not use validator `--warp-slot` as deadline evidence. On a separate throwaway ledger it started at slot 7,776,000, while finalized block time stayed at wall-clock time. The RPC `warpSlot` method is not implemented. Unix deadline cases remain covered only by ProgramTest's explicit `Clock` fixture; the browser cannot advance those deadlines in the current validator setup.

## Phase 6 operation notes — 2026-12-19

Use only the isolated ports above. The disposable generated Supabase project config must keep functions inspector on 28083 (port 18083 is reserved by native service backends). The original project root config is unchanged. Full instructions are under [local setup](#recreate-the-isolated-supabase-project-configuration).

Timed lifecycle cases are currently contract-level demonstrations only. Use their deterministic ProgramTest fixtures; do not present browser acceptance for delayed arbitration, appeal, failed quorum, inactivity, governance recovery or mutual settlement as completed. The old temporary validator phrase is compromised. The read-only inventory command is `node scripts/security/inspect-local-loader-accounts.mjs http://127.0.0.1:8999` (or the current isolated RPC); it requires loopback and outputs public buffer metadata only. Do not retrieve/reuse the phrase, close an account, or change any ledger during the demo. See [Phase 6 readiness](PHASE6_READINESS.md).

## Historical final local acceptance - 2026-12-19 (superseded by the 2026-12-21 setup above)

Use the fresh stack `5ced1e0f` at API 56421 and DB 56422 with functions inspector 28083. Its generated config was corrected from reserved port 18083 to available 28083; the repeatable project-scoped correction is below. All 16 migrations and pgTAP 64/64 pass. Do not use or alter the old stopped stack.

The then-current browser acceptance used disposable RPC 27997; it later stalled and is preserved, not reset. The 2026-12-21 replacement fixture is RPC 28011 as documented above. The RPC 8999 ledger is also preserved with its older deployed program. Tests use Playwright synthetic-wallet adapters, not Phantom.

All six browser tests pass: authenticated signature recovery after restart; client/freelancer project, funding and submission; deterministic offline checklist clearly marked advisory; separate Client milestone approval; finalized payment and receipt accounting; mutual cancellation, refund and exact-rent vault closure; dispute/response with principal held, participant refund denial and replay denial; responsive checks at 320/390/768 px. Delayed appeal/quorum, no-quorum, inactivity and governance browser acceptance remain open; controlled-clock ProgramTest fixtures cover contract transitions without changing production deadlines. Failed quorum plus participant refusal keeps principal held.

The fresh stack runtime settings are loaded only into the isolated runner process. The previous stopped stack's credentials were not rotated. Keep AI offline, do not enter personal wallet material, and do not use a public cluster or real funds. No production security certification is implied.

## Historical Phase 5 checkpoint — 2026-12-19

Fresh disposable Supabase stack `5ced1e0f` uses API `127.0.0.1:56421`, DB `127.0.0.1:56422`, and inspector port 28083. Startup root cause was the reserved inspector port 18083. API health and DB connectivity pass. All 16 migrations are applied and pgTAP passes 64/64. Do not use the old stopped stack as an active test target; its data is preserved and credentials are not rotated.

The seven-receipt lifecycle and dispute/response browser acceptances pass against the fresh stack and local validator RPC 8999. They use the Playwright test-wallet adapter, not Phantom. The dispute journey checks held principal, participant vote denial, replay rejection and receipt accounting. The receipt writer was fixed by forward-only migration `202612190002_supported_lifecycle_receipt_shape.sql`; exact JSON object equality remains enforced. Full app validation passes (typecheck, lint, 75/75 tests, optimized build); Rust passes 14 unit and 3 program tests; the lifecycle validator harness passes.

Dispute quorum, one-time 14-day appeal resolution, no-quorum hold, inactivity, governance suspension and mutual-settlement positive/negative cases have Rust state-machine coverage, but time-delayed browser acceptance for those flows is still pending. Keep unresolved principal held when quorum fails and either participant will not consent. Do not imply a full browser result or production security certification.

Historical runner note: the script parameter default remains RPC 8999 for the preserved legacy ledger. Current-code acceptance uses the 28011 fixture shown above. Runtime settings are process-scoped; old Supabase data and credentials remain preserved and unrotated. AI stays offline. See [current handoff](HANDOFF.md) and [blockers](BLOCKERS.md).

### Recreate the isolated Supabase project configuration

The repository’s standard `supabase/config.jsonc` uses inspector port 8083. The disposable stack project copy adds a 10000 port offset, which turns that into reserved port 18083. After generating the project-scoped copy, correct its source config before starting the stack:

```powershell
$configPath = 'supabase/.temp/phase5-fresh-20261219/project/supabase/config.jsonc'
$configText = [IO.File]::ReadAllText($configPath)
$corrected = [regex]::Replace($configText, '("inspector_port"\s*:\s*)18083', '${1}28083')
if ($corrected -eq $configText) { throw 'Expected generated inspector port 18083 was not found.' }
[IO.File]::WriteAllText($configPath, $corrected, [Text.UTF8Encoding]::new($false))
```

Confirm 28083 is free, inspect every configured public port to ensure none is in 10000–19999, run `supabase config validate` from the copied project, then start or resume only stack ID `5ced1e0f`. Verify API 56421 and DB 56422 on loopback. Keep the root config unchanged; the corrected value belongs to the isolated generated project copy.

Historical checkpoint; use the current local acceptance section above for verified stack, migration and browser results.

## Historical appeal and settlement status (superseded above)

The approved mutual settlement screen lets either recorded participant offer or replace exact Client/Freelancer lamport shares for an unresolved allocation. The counterparty must sign the matching confirmation transaction; the agreement constrains destination accounts to the original participant keys. Offers do not transfer funds. Confirmation preserves completed payouts, accounts only unresolved principal, and allows closure only after all allocations are financially resolved. Non-cooperation leaves the disputed principal held. Appeals still have the original seven-day filing window and one 14-day unanimous panel round.

Current Phase 5 source checks pass: application 73/73, typecheck, lint, optimized build, Rust 14 unit + 2 program tests. The new receipt migration is not applied, and the extended browser journey has not run. The original disposable Supabase stack is stopped with its volume preserved, but its old credentials were not rotated. Fresh config/CLI validation passes; Podman socket, resources, free ports and all 12 pinned image artifacts are verified. Full and DB-only stack startup still exit 1 before container creation, so the exact cause is unknown and the stack is unhealthy. Do not start authenticated browser acceptance until the cause is fixed, the fresh stack is healthy, and process-only runtime settings are verified. The existing validator and ledgers remain untouched. This is not production security certification.

The local appeal state machine allows one appeal during the seven-day award window and a unanimous three-arbiter resolution within 14 days. If quorum fails, the allocation becomes `UNRESOLVED` and no transfer occurs. The approved mutual participant settlement is implemented in source, but its DB and browser acceptance is pending; until verified, do not present an unresolved allocation as recovered or settled. If either participant refuses, the principal remains held. No administrator or AI override exists.

At the previous local checkpoint, migration `202612180001` was applied and pgTAP passed 59/59. Current application tests pass 73/73; Rust passes 14 unit and 2 program tests. The new migration is unapplied and the extended browser journey is still pending. The old stack is stopped with its volume preserved, but credentials were not rotated. All locked artifacts are present, but the fresh stack still exits before creating services; a sanitized CLI error category is needed to identify the remaining cause. Existing validator ledgers and database records remain preserved.

Updated: 2026-12-21 (Asia/Kolkata)

For extension and public test readiness see [Phantom and Devnet](PHANTOM_DEVNET.md). The current demonstration remains local. Never use the future deployment templates during the presentation.

## Phase 5 local verification — 2026-12-18

At the Phase 4 verification checkpoint, the pinned `ProofFlowMvp` Supabase stack was healthy at API `127.0.0.1:56321` and DB `127.0.0.1:56322`. The 12 migrations through `202612170003` were applied locally and pgTAP passed 56/56. Per the later credential-hygiene decision, this stack is now stopped with its database volume retained. Do not run the repository's default Supabase CLI target without an explicit stack ID: it targets config port 54322.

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

1. Resume only fresh Supabase stack ID `5ced1e0f` from the generated project copy at `supabase/.temp/phase5-fresh-20261219/project`. Confirm loopback API 56421, DB 56422 and inspector 28083. If the copy must be regenerated, apply the port correction instructions above before startup. Do not restart the old stopped stack (`c750752f`) or print runtime settings.
2. For the 2026-12-21 current-code browser acceptance, use ledger `~/.cache/proofflow/phase6-acceptance-20261221-01` on RPC 28011. It contains the current upgradeable program and configured council. If it is already running, reuse it; if stopped, resume this exact ledger without `--reset` and verify `getHealth`, `getSlot`, program account and council account before the app starts. It is separate from preserved RPC 8999, stalled 27997 and incomplete 28001 ledgers. Do not reset any ledger. Keep RPC, WebSocket and faucet bound to loopback inside WSL; never forward them.
3. Run the complete browser suite from PowerShell with `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\run-local-browser-acceptance.ps1 -AllBrowserAcceptance -ValidatorRpcUrl http://127.0.0.1:28011`. The runner reads the pinned fresh-stack settings into its child process with telemetry disabled, checks loopback endpoints, and starts Next on port 3111. Preserve production-targeted `.env.local`. Browser requests outside loopback are blocked.
4. Each run creates unique synthetic accounts, verifies wallet ownership, creates the sample project and assignment, initializes and funds escrow on the loopback validator, submits the sample deliverable, runs the deterministic checklist, records separate Client approval, releases an approved milestone and checks finalized receipt accounting.
5. Present deterministic evaluation as offline text matching, not an AI model. Present the wallet as a Playwright test adapter, not Phantom. Present signatures as local-validator evidence, not Devnet or Mainnet transactions.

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
