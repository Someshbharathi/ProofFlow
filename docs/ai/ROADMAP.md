# Roadmap

## Notification retry and local developer tooling — 2027-01-01

The in-app notification menu now has a direct retry for list-load failures and distinct feedback for a failed read update. TypeScript, ESLint, all 83 application tests, and optimized build pass. Graphify 0.9.140 is verified in local-only code mode, and eleven vetted Addy Osmani skills are installed under `.agents/skills`. Ponytail 5.4.0 is installed with standalone-tested hooks; current-session activation requires trust in the normal Codex `/hooks` UI and a fresh thread. Next resume the scoped security/application review while GitHub and infrastructure gates remain unresolved.

## Dashboard workflow accessibility and recovery — 2026-12-31

Client and Freelancer overview workflow tabs now support keyboard navigation and ARIA tab/panel semantics; TypeScript, ESLint, 83/83 tests and optimized build pass. Browser regressions are authored but await restored isolated services. GitHub is blocked by failed Windows TCP 443 despite DNS resolution, and WSL requires the previously documented scoped access. A local Supabase status command emitted authentication keys, so treat them as compromised and do not use them; obtain a supported rotation path that preserves the existing stack volume before service/demo recovery. Continue independent application work while these infrastructure gates remain.

## Offline AI spending guard — 2026-12-29

The disabled synthetic pilot now has conservative ₹10 reservation and ₹8 notice gates with mock transport coverage. It needs a reviewed billing-conversion ceiling and posted-charge reconciliation before an approved paid run. Independent label and provider/privacy decisions remain external gates. Continue the local MVP and scoped security review while those are pending.

## Endpoint guard milestone — 2026-12-29

The local escrow handlers, attestor loader, browser wallet signer and legacy action panel now share the strict loopback HTTP endpoint helper. Focused browser acceptance passed 3/3 after all source edits; a full-suite 7/7 result predates this guard change. Application validation passed 81/81 plus typecheck, lint and build. Continue scoped security review and prepare the next unblocked local MVP acceptance. Timed browser cases and external-access gates remain open.

## Dashboard milestone — 2026-12-29

Cross-role fallback authorization, implemented-section navigation and accurate local-escrow/Devnet-wallet labeling are implemented. The isolated browser suite passes 7/7. Next independently executable priority is to unify legacy escrow API loopback checks with the strict shared endpoint guard, then continue scoped security review. Timed browser cases and the external-access gates below are still open.

## Recovery checkpoint — 2026-12-29

The pinned local Supabase stack is restored with 16 migrations and pgTAP 64/64. The old validator ledger's zero-byte snapshot is preserved; a new isolated upgradeable fixture on RPC 28011 passed the lifecycle harness and full browser suite 6/6. Application validation passes 80/80 plus typecheck, lint and build. Next executable work is cross-role and navigation acceptance, accurate local/Devnet wallet labels, and continued source-level security review. The timed-browser, Phantom, production read-only, Devnet and external-AI gates remain open.

## Current verified checkpoint — 2026-12-21

- Client and Freelancer dashboard totals and transaction history now come from finalized, participant-visible lifecycle receipts and finalized legacy transaction records; mock financial rows/values were removed. Admin project counts require a confirmed admin profile and do not expose participant-private payouts.
- Validation passes: TypeScript, ESLint, application tests 80/80 and optimized build; Rust workspace 19/19 (14 unit, 5 program); Anchor 29/29; lifecycle-local harness; and browser acceptance 6/6. Browser tests use synthetic accounts and a Playwright adapter, not Phantom.
- The fresh disposable Supabase stack is active at 56421/56422/28083; 16 migrations and pgTAP 64/64 remain latest verified from 2026-12-19. The current program was built and loaded into a new upgradeable local validator on RPC 28011; no existing ledger was reset. A new fixture startup must include upgradeable program data and council setup before lifecycle browser tests.
- Remaining critical path: add browser-level coverage for deadline-controlled arbitration, appeal, failed quorum, inactivity and governance recovery; keep any non-cooperation funds held. Complete independent security/dependency review, secure AI pilot prerequisites, real Phantom acceptance, authenticated production read-only reconciliation, and Devnet release preparation. Do not change financial authority or production deadlines to bypass these gates.
- Clock investigation: a separate disposable validator starts at the requested `--warp-slot 7776000`, but finalized block time stays at wall-clock time; its `warpSlot` JSON-RPC method is unavailable (`-32601`). Startup warp alone does not advance deadline windows. ProgramTest Clock fixtures remain the validated time-controlled route.

Historical checkpoints below are retained as records and do not supersede these results.

## Historical Phase 6 checkpoint — 2026-12-19

- Temporary validator phrase is treated as compromised. Public loader inventory found zero active Buffer accounts on RPC 8999 and 27997; precise incident-account attribution is still open pending its public address. Ledgers/evidence remain preserved; no close or deletion was attempted.
- ProgramTest's fixture slot warp plus `Clock` sysvar control is the supported local method for deadline transitions. Existing tests cover arbitration, appeal, no-quorum hold, mutual settlement, inactivity and governance. Browser acceptance for those timed scenarios remains technically unverified; the prior `--warp-slot` RPC failure was not repeated.
- OpenAI prep is documented in [Phase 6 readiness](PHASE6_READINESS.md). GPT-6 Luna is currently listed at Standard short rates $0.10/M input and $0.50/M output. Two independent label reviews, secure process-only key injection and cost controls are still absent; no API request or spend occurred.
- Devnet preparation remains gated: separate cluster program identity/database, fresh disposable wallets, manifest and exact current fee/rent estimate required. No public request or deployment is approved.
- Production read-only reconciliation covers all 16 local migrations but awaits an authenticated read-only Dashboard SQL Editor session or connector. No production query or mutation occurred.
- Hackathon demonstration remains local, synthetic and clearly offline for AI. The complete runbook and limitations are maintained; real Phantom still requires an accessible browser.

## Phase 6 production reconciliation attempt — 2026-12-19

The authenticated SQL Editor was not exposed to an accessible session: the native Computer Use helper failed twice and the browser host reported unavailable. No production query ran. The historical PRE1–PRE9 snapshot remains partial and is not treated as a migration-by-migration result. A SELECT-only inventory pack and an evidence-labelled 16-migration plan now record the prior snapshot, risks, backup gates, recovery steps, and **NO-GO** recommendation. Resume the actual reconciliation when the authenticated read-only session or connector is reachable.

## Historical final local acceptance checkpoint - 2026-12-19 (superseded above)

Verified: isolated Supabase ports 56421/56422/28083; 16 migrations; pgTAP 64/64; application validation 75/75; Rust 14 unit + 5 program; Anchor 29/29; lifecycle harness; six Playwright tests across recovery, finalized payment, cancellation/refund/closure, dispute response and responsive layouts. Current-code browser tests use a new disposable validator ledger on loopback RPC 27997; RPC 8999 and its ledger remain unchanged. The old Supabase stack volume and records remain preserved and its credentials are not rotated.

Still open: browser acceptance for delayed arbitration/appeal/no-quorum, inactivity and governance recovery. These cases have controlled-clock ProgramTest coverage. The live validator RPC has no clock-warp method; a separate-ledger CLI `--warp-slot` restart did not become RPC-ready in over four minutes. Production deadlines remain unchanged. Phantom, authenticated production read-only comparison, Devnet deployment and external AI remain gated as recorded in [blockers](BLOCKERS.md).

## Verified current Phase 5 checkpoint — 2026-12-19

Fresh local infrastructure recovery is complete: reserved inspector port corrected from 18083 to 28083; API 56421 and DB 56422 are healthy; 16 migrations and pgTAP 64/64 pass. Receipt reconciliation is repaired with a forward-only migration. The seven-receipt lifecycle and dispute/response browser journeys pass on isolated local services. Application validation passes 75/75, Rust passes 14 unit + 3 program tests, and the lifecycle harness passes.

Next in priority: finish end-to-end dispute/appeal/no-quorum, inactivity, governance and mutual settlement acceptance; complete the scoped security review and regressions; then continue Phantom readiness, read-only production comparison, Devnet preparation and demo/documentation work. Phantom interaction requires an accessible browser. Production access requires an authenticated read-only session. No Devnet transaction or deployment is approved. External AI remains offline and financial authority stays with participants/authorized quorum only.

Historical roadmap entries below are planning/checkpoint records and are superseded where they conflict with this section.

## Phase 5 current gate

The supervisor-approved appeal design preserves the seven-day filing window, permits one appeal, requires all three arbiters to agree within 14 days, and moves failed quorum to `UNRESOLVED` without a transfer. The approved mutual settlement path now permits either recorded participant to offer/revise exact participant-only shares, with confirmation signed by the counterparty. It transfers only unresolved principal and keeps completed payouts intact. If the counterparty refuses, the hold remains. Direct arbiter votes now fail while governance is suspended.

Current validation: application tests 73/73, typecheck, lint, optimized build, and Rust workspace 16/16 (14 unit, 2 program) pass. SQL migration/pgTAP and browser acceptance have not run. The previous disposable stack is stopped with its data preserved, but its old runtime credentials were not rotated. The separate fresh stack did not start on either native or Podman; a credential-capable status check was rejected by automatic review. Real Phantom interaction still lacks an accessible browser, and production reconciliation still requires authenticated read-only access. Devnet remains preparation only.

Updated: 2026-12-18 (Asia/Kolkata)

## Phase 5 active work — 2026-12-18

1. Start the fresh disposable Supabase stack with a credential-safe diagnostic path, apply migration 14, and run pgTAP plus authenticated browser acceptance for dispute, arbitration, appeal, no quorum, mutual settlement, inactivity, replay, authorization and closure.
2. Run validator acceptance against the updated local contract. Keep existing validator ledgers preserved and record failed-quorum noncooperation as a held-principal limitation.
3. Continue the P0 Devnet readiness pack and authenticated production read-only reconciliation. Do not send public transactions or mutate production history/schema.
4. Keep external AI disabled while obtaining independent review of the three synthetic label disagreements and the private key; retain the ₹10 cumulative cap and ₹8 notice threshold.
5. Complete hackathon feature, README, architecture, install/deploy, demo and judge-question materials after the P0 security and acceptance gates.

Validated Phase 5 interim change: inactivity escalation now enters the ordinary dispute vote path after a seven-day response window, and legacy `REVIEW` holds can still be voted. Evidence and limits are in [the Phase 5 audit](PHASE5_SECURITY_AUDIT.md). Application (63), Rust contract (10), pgTAP (56), typecheck and lint passed; the updated SBF artifact was built offline to a separate temp directory. No public deployment occurred.

Phase 4 local integration is verified: lifecycle controls, finalized receipt indexing, 56 pgTAP assertions, the full local browser lifecycle, and offline Rust tests pass. Next work is read-only production schema/history reconciliation and separate real-Phantom readiness. Production migration, public deployment, live-fund and external AI gates remain closed.

## Phase 4 local track

Contract and validator checks passed. Integrate finalized receipts and dashboards, verify recovery, then evaluate extension readiness. Retain the public deployment and production migration gates.

## Design gates

The lifecycle and Devnet specifications are prepared for [supervisor review](SUPERVISOR_DECISIONS.md). Implement no new cancellation, refund, arbitration, rent or recovery authority without explicit approval. The local adapter remains the verified demo path.

## Phase 3 progress

- Completed local evaluation metadata storage, reviewer RLS, synthetic-only transport and offline benchmark, recovery by public signature, a transient dispute draft and notification accessibility. PostgreSQL regression passed 49/49 and browser acceptance passed 4/4. The isolated SDK 3 typecheck failed, so the SDK is unchanged.
- Pending approval are the external synthetic pilot, lifecycle implementation, real Phantom acceptance and public testing. The production object comparison requires a verified read-only session.

## Complete and verified locally

1. **Local escrow service MVP:** disposable authenticated Client/Freelancer flow, wallet ownership challenges, assignment, escrow initialization, deposit, milestone submission/advisory evaluation/approval, release, finalized reconciliation, replay/idempotency and authorization failures passed in the local end-to-end harness. The transactions used only a loopback validator and synthetic accounts.
2. **Escrow decoder and API corrections:** Anchor ProtocolConfig discriminator and allocated zero padding are handled; numeric milestone values are read as text to preserve exact amounts; wallet challenge expiry retains clock-skew headroom; reconciliation uses PostgreSQL's unqualified `LEAST` expression with a follow-up corrective migration for databases that already applied the original version.
3. **Local database:** nine migrations reconstruct in the isolated Supabase stack; pgTAP passes 38/38; the intentional failed-migration rollback test confirms failed DDL and history are rolled back. This is local-only evidence.
4. **Application and contract validation:** typecheck, ESLint, 40 application tests, production build, Rust tests (4/4) and Anchor integration tests (29/29) pass. One pre-existing SQL lint warning remains.
5. **Local transaction evidence:** the tested run recorded 10,000,000 lamports allocated/deposited/released and a completed escrow. See `DEMO_RUNBOOK.md` for the signatures and the later limitation on RPC transaction-history retrieval.

## Phase 2 local acceptance — 2026-12-17

- All four browser tests pass, including synthetic interruption recovery, responsive layout, origin handling and complete settlement. The runbook preserves the receipts. Real Phantom requires separate approval.
- The mock-only provider contract, strict validation and proposed benchmark are ready for review. Retain the local checklist. Monitor the four moderate transitive audit findings.

## Blocked or awaiting a supervisor decision

1. **Production schema/history reconciliation:** live history relation is absent and no authenticated read-only connection is currently available. The existing PRE1-PRE9 snapshot is not a full migration-by-migration comparison. No history baseline can be proposed as applied without more evidence.
2. **Production migration execution:** NO-GO. Prepare the reviewed read-only baseline and backup/rollback gate first, then request separate approval for any production history or schema mutation.
3. **Financial lifecycle authority:** refunds, mutual cancellation, disputes/resolution, expiry, inactive participant recovery, account closure, rent and production signer governance remain proposals in `SUPERVISOR_DECISIONS.md`. No fund-moving authority was added.
4. The offline AI adapter runs with mocks only. The proposed pilot requires separate approval.

Keep local test settlement clearly separated from production, public-chain deployment and actual payment. Do not weaken RLS or signer requirements to clear a blocked item.
