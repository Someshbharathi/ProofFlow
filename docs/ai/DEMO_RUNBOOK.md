# End-to-end demonstration runbook

Updated: 2026-12-16 (Asia/Kolkata)

## Verified limits

- Authentication, project/milestone workflows, deliverable submission/review, wallet ownership verification, and read-only Devnet balance paths have code in the repository. Provider configuration and production behavior still need an authenticated end-to-end run.
- Local Supabase migrations and pgTAP schema regression checks pass on the isolated WSL database. Production schema/history has not been reconciled and no live migration is authorized.
- Client project details include local-only transaction construction, wallet signing/submission and finalized chain/database reconciliation. The automated browser test previously completed that flow with synthetic users and test wallets. Repeat acceptance is pending because this workspace cannot currently reach its WSL-hosted disposable services.
- Main dashboard sample financial values are explicitly labeled demo/illustrative.

## Safe demo sequence

1. Start the web application against a disposable Supabase project or local stack with test-only accounts and no production credentials.
2. Show sign-in and role-specific dashboards; call out any remaining illustrative figures.
3. Create a project and milestones; state that the budget and milestone allocations are workflow data and are not funded escrow.
4. Use separate test Client and Freelancer accounts to exercise assignment, deliverable upload, review, revision, and approval states.
5. Connect only synthetic test wallets. Escrow controls require a loopback validator RPC; Phantom must explicitly approve each transaction, and only finalized plus reconciled state may be shown as complete. Current local validator transaction ingestion is blocked, so skip transaction submission until resolved.
6. Show the escrow status card's loading, pending, confirmed, finalized, failed, unavailable, and reconciliation warning presentations using mocked observations, clearly labeled as UI fixtures.
7. Show unsigned instruction construction and account decoding in local tests only. Do not claim successful settlement unless the transaction is finalized and the stored snapshot matches the validator.
8. Close with the production database baseline and Anchor deployment still marked unverified/blocked.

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
- These accounts are generated with random `.example.invalid` email addresses and high-entropy temporary passwords by `tests/browser/escrow-acceptance.spec.ts`. The test-only wallet adapter holds ephemeral keys in the Playwright process. It does not test the Phantom extension.

### Setup and repeat

1. Start only the named disposable `ProofFlowMvp` Supabase stack and the escrow local validator. Confirm the Supabase API, app and validator use loopback URLs. The acceptance runner refuses non-loopback Supabase/validator settings and blocks external browser requests.
2. Ensure the disposable stack has its generated runtime settings under ignored `supabase/.temp/flow-mvp/` and local-only attestor under `supabase/.temp/flow-mvp/keys/`. Do not read `.env.local` for this flow and do not copy generated keys into docs or shell history.
3. Run `scripts/run-local-browser-acceptance.ps1`. It loads disposable credentials into its process, starts Next on port 3111, runs the full Playwright suite and leaves screenshots under ignored `test-results/`.
4. The full test creates unique synthetic accounts, verifies wallet ownership, creates the sample project and assignment, initializes and funds an escrow on the loopback validator, submits the sample deliverable, runs the deterministic checklist, records Client review, releases the approved milestone, and checks finalized database transaction rows and accounting.
5. Present deterministic evaluation as local text matching, not an AI model. Present the wallet as a test adapter, not Phantom. Present signatures as local-validator evidence, not Devnet or Mainnet transactions.

### Reset and recovery

- A normal repeat creates new accounts and projects. Existing synthetic rows and validator history remain in the disposable stack. Test titles are distinct and timestamp-free random suffixes avoid collision.
- Do not reset only the database while retaining the validator ledger, or reset only the validator while retaining database escrow state. That creates inconsistent synthetic state.
- For a clean-room reset, stop and recreate the disposable `ProofFlowMvp` stack and its paired disposable validator using the local setup procedure that created them, then apply repository migrations only to that local stack. Verify the Supabase and validator endpoints are loopback before starting the app. This reset is scoped to the disposable stack and its local test ledger. Never apply these reset steps to a linked or production project.
- If the full payment journey completed but the UI session ended before reconciliation, reopen the same synthetic Client project, confirm the saved signature appears, and use **Retry reconciliation**. Do not initialize, deposit or release again while a transaction signature is awaiting reconciliation.
- `tests/browser/00-local-escrow-recovery.spec.ts` separately verifies recovery of an already-finalized, unfunded synthetic initialization when such an item exists.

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

## Remaining browser acceptance steps

Browser acceptance remains unverified. Do not resume interactive Computer Use without renewed permission. When browser testing is authorized, use disposable accounts and test wallets to:

1. Register and log in as Client; repeat as Freelancer.
2. Connect each assigned test wallet and sign its ownership challenge; verify the UI confirms the wallet identity.
3. As Client, create a project and milestone and assign the Freelancer; accept the assignment as Freelancer.
4. Initialize the local escrow and deposit the allocation from the Client wallet; confirm each wallet prompt and observe pending/finalized status.
5. Submit the deliverable as Freelancer; view the clearly advisory evaluation and approve as Client.
6. Release the approved milestone from the Client wallet; verify finalized status, refreshed escrow totals and matching workflow state in the UI.

The service harness covers these backend and chain operations, but does not count as this browser acceptance.

## Updated demo boundary — 2026-12-14

The client milestone review UI now offers a deterministic local requirement checklist through `/api/ai/evaluate-deliverable`. It compares written milestone requirements against the submitted note using an explicitly labeled local test heuristic; it does not inspect files, call an external provider, approve a submission, or authorize payment.

The isolated native Supabase stack is running, but the checked-in `.env.local` is not a local endpoint. Before browser E2E, populate Next's process environment from the disposable stack only without printing or persisting its generated keys. Current escrow helpers build unsigned init/deposit/release instructions and local attestation messages, but the app does not yet submit wallet transactions or reconcile final chain observations into the database. Do not present a complete escrow journey as implemented.

## Automated local browser acceptance — 2026-12-15

`@playwright/test` is exact-pinned at 1.66.0 and Chromium is installed in `node_modules/playwright-core/.local-browsers`. Start only the isolated local Supabase stack and loopback validator, then run `scripts/run-local-browser-acceptance.ps1`. It loads generated settings into process memory, checks loopback URLs, starts Next on port 3111, and invokes the browser tests. Filter a spec with `-PlaywrightArguments @('tests/browser/00-local-escrow-recovery.spec.ts')`, or filter by test name with `-PlaywrightArguments @('--grep', 'pattern')`.

The automated Client/Freelancer UI journey reached finalized 0.01 SOL settlement and database reconciliation. A read-only follow-up confirmed escrow lifecycle `completed`, milestone payment `released`, three finalized DB/validator transactions, and matching 10,000,000 lamport allocations/deposits/releases. The test runner stopped at an incorrect assertion that escrow release should complete the separate project workflow; the correct observed project status is `in_progress`. The assertion was corrected without repeating the settlement.

The recovery browser test reconciled one earlier finalized synthetic initialization without resubmitting it; it has zero deposits/releases. One separate local project was created before escrow init. Test screenshots and failure context are under ignored `test-results/`; traces are disabled to avoid authentication/session material. Synthetic local records remain in the disposable stack.

Wallet signing used a test-only Phantom-shaped adapter with ephemeral keys held in Playwright’s Node process. The test does not verify Phantom extension behavior; Devnet RPC was blocked and returned an explicit 503, not a fabricated balance.

The completed-payment UI now labels project amounts as planned allocations, presents the final chain state as matching reconciled database accounting, and retains the confirmed transaction signature across page reload until reconciliation.
