# Phase 6 readiness and open gates

Updated 2026-12-19. This document records preparation and local-only evidence. It does not authorize production writes, Devnet transactions, deployment, or AI requests.

## Temporary validator credential incident

Treat the temporary validator buffer recovery phrase emitted during the earlier local deployment attempt as compromised. It must not be reused, copied, or included in incident evidence. No real funds, production credential, or production signer were involved. The phrase was not deliberately entered or reused during this Phase 6 work.

Read-only loader metadata scans against loopback RPC 8999 and 27997 found zero active upgradeable-loader Buffer accounts at the time of inspection. This is evidence that no live buffer account was present on either ledger; it does not identify the account created by the earlier command or prove that the phrase was not also used for a different key. The key's association and any possible match to an active program authority therefore remain unconfirmed. No buffer was closed, ledger was changed, or account was deleted. The old validator and ledgers remain preserved.

To finish attribution, provide only the public buffer/account address printed by the earlier sanitized deployment output. Do not provide or retrieve the phrase. Then compare that address to a fresh read-only loader inventory and the active program's recorded authority. If the account is absent, retain that fact and preserve the old ledger as evidence. If present, stop validator use for that account and prepare a retirement transaction using a fresh, separate local authority only where protocol authority permits. Review the exact target, destination and balance before any close; obtain separate approval before submitting a destructive transaction. Do not try to close an account using the compromised phrase. Future validator deployments must use freshly generated disposable keys, unique ledgers, and output suppression for private key material.

## Deadline testing

Rust `ProgramTest` is the supported deterministic local method. `tests/program_test.rs` advances its fixture slot with `ProgramTestContext::warp_to_slot`, then changes the test bank's `Clock.unix_timestamp` using `set_sysvar`. Tests cover a delayed arbitration award, one-time seven-day appeal with a bounded resolution round, failed-quorum unresolved hold, participant-only mutual settlement, inactivity challenge/response, and governance suspension/recovery. These are test-bank fixtures; no production deadline or program check is changed.

Browser acceptance remains incomplete for those time-dependent cases. The validator RPC has no browser-facing clock control. A prior separate-ledger `--warp-slot` restart failed to become RPC-ready for more than four minutes; the ledger was preserved and the process stopped. Do not repeat that launch without new evidence. Use ProgramTest results as contract-level coverage and report the browser limitation plainly. Do not fake elapsed time in the application or loosen on-chain deadlines.

| Scenario | Current evidence | Browser acceptance |
| --- | --- | --- |
| Delayed arbitration and award | Controlled-clock ProgramTest | Pending |
| Appeal filing and unanimous resolution | Controlled-clock ProgramTest; one appeal, original seven-day window and bounded resolution | Pending |
| Failed appeal quorum | ProgramTest leaves principal unresolved and unmoved | Pending |
| Mutual settlement | ProgramTest checks both participant signatures, exact allocation, destination and conservation | Pending |
| Inactivity challenge and response | Controlled-clock ProgramTest | Pending |
| Governance suspension and recovery | ProgramTest checks independent governance quorum and blocked arbiter authority while suspended | Pending |

## OpenAI evaluation readiness

The current documentation points to model `gpt-6-luna`. OpenAI's current model documentation lists it and documents support for Chat Completions, Responses, and structured outputs. Standard short-context prices are $0.10 per million uncached input tokens and $0.50 per million output tokens; above 272,000 input tokens in a request, the listed Long rates are $0.20/$0.75 per million for the full request. Recheck official model and pricing pages immediately before any approved run. These rates are not a billing guarantee. Sources: [model card](https://developers.openai.com/api/docs/models/gpt-6-luna), [pricing](https://developers.openai.com/api/docs/pricing), [structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs).

The frozen benchmark contains 20 synthetic cases. Current labels are drafts; offline matching was 17/20, with disagreements on cases 2, 5 and 7. Before any request, two reviewers must independently label requirement coverage and evidence spans, then adjudicate every difference and freeze the reviewed version/hash. Keep reviewer names, dates and case IDs; do not include private project data. The model output remains advisory and requires a human reviewer. Schema-valid output still needs business-rule, refusal, incomplete-response, injection and evidence-grounding checks.

The pilot remains disabled until those reviews, private key configuration, provider/data-use review and spend controls are ready. Load the private key from an approved secret manager directly into the isolated benchmark process environment. Do not use `setx`, a `.env` file, script argument, browser storage, terminal echo, log or repository file. Inject `OPENAI_API_KEY`, `PROOFFLOW_AI_PROVIDER=openai`, and the pinned reviewed model only for the one process; remove its environment and terminate it after the run. Never transmit user deliverables or identifying project data.

For the one permitted synthetic run, use the existing no-retry/one-ticket pilot, strict JSON schema, bounded input/output, fixed HTTPS origin, output validation, and deterministic offline fallback. The disabled pilot now reserves cost for every attempt against both $0.05 and ₹10 using an approval-bound upper INR conversion rate, not a value from the process environment. It sends a one-time notice at ₹8 and blocks later transport if that notice fails. Mock tests cover both limits. Before enabling it, verify the actual card/billing conversion stays within the approved ceiling and arrange posted-INR reconciliation. Track actual input/output token usage, applicable price tier, provider-reported cost, and posted INR cost per attempt. Pending or unknown charges consume their full reservation; no automatic recharge or budget extension. Use the [benchmark review and run report template](AI_BENCHMARK_RUN_REPORT_TEMPLATE.md), containing synthetic case IDs, version/hash, reviewed labels, token totals, cost and errors only. No API calls have been made in Phase 6; cumulative API spend remains unchanged.

## Devnet and Phantom preparation

Devnet remains a future, separately approved release. The local validator is not a Phantom custom network; Phantom acceptance can verify a disposable wallet connection and ownership-message signature on Devnet, but cannot substitute that for local validator acceptance. Wait for an accessible browser and request Computer Use permission immediately before extension interaction. Use two fresh disposable wallet profiles, no personal wallet, recovery phrase, private key, or real funds.

Before requesting any deployment approval, prepare a frozen release manifest containing commit, program ID/keypair public key, ELF and IDL hashes, toolchain versions, independently verified Devnet genesis hash, upgrade authority, separate fee payer, attestor public key, config PDA, synthetic identities, database target, and rollback plan. Create a cluster-specific program identity and isolated database; Devnet is not currently enabled by changing an RPC URL. Verify domain separation, recipient constraints, replay protection, finalized reconciliation, allowlisted endpoint/genesis, and signer roles before any wallet prompt.

Wallet roles: independent deploy fee payer; separately controlled upgrade authority; isolated attestor signer; disposable Client and Freelancer Phantom wallets; and a config payer if distinct. Keep private signers in approved wallet custody, never command-line keypair material or browser code. The current documentation estimates a 7.5 test-SOL deployment liquidity planning cap from local rent data; this is not a Devnet quote or funding authorization. Obtain current Devnet rent/fee estimates from finalized preflight for the exact artifact, add explicit escrow rent and transaction fees, and request the exact total before asking for any public transaction approval.

After separate approval for the exact program, artifact hash, operation, destination and SOL cap, deploy once, independently verify finalized transaction, program owner/executable flag, ProgramData address and authority, code bytes, config/attestor, and expected balances. Link only verified public signatures on the Devnet Explorer. Preserve the prior signed artifact, manifest, transaction IDs and a tested signer recovery plan. An ambiguous send means stop and reconcile finalized state; never automatically resubmit. No deployment or Devnet request was made in this phase. Follow the detailed [Phantom and Devnet plan](PHANTOM_DEVNET.md).

## Production schema comparison

The local ordered repository contains 16 migrations, from `202611070001_profiles_auth.sql` through `202612190002_supported_lifecycle_receipt_shape.sql`. The disposable local stack has all 16 applied and pgTAP passes 64/64; this is not evidence of production history. A prior production catalog snapshot is partial and predates the latest lifecycle migrations. No authenticated production query was performed in this Phase 6 work.

Required supervisor step: open the intended production Supabase project in an authenticated Dashboard session and expose its SQL Editor as an accessible read-only browser session, or attach an approved read-only database connector. Do not paste credentials in chat. Run only the prepared catalog SELECTs. Compare every migration's expected relations, columns, constraints, indexes, functions/security/search path/owner/grants, RLS flags/policies, triggers and migration history; report each as present, absent, different, or unknown. Missing history stays unknown; do not create or repair it. No production query is available until the authenticated session is attached, and no mutation is authorized.

## Demo readiness

The existing [hackathon guide](../HACKATHON_GUIDE.md) and [demo runbook](DEMO_RUNBOOK.md) remain the reproducible local presentation path. Use the fresh stack `5ced1e0f` on loopback API/DB ports 56421/56422 and inspector 28083. Keep the old stopped stack, data and unrotated credentials preserved. Use RPC 27997, isolated test wallets and synthetic records. The six passing browser tests do not include the clock-dependent scenarios above. Clearly label the deterministic offline checklist; do not present it as a live model result. Dashboard earnings and balances remain illustrative unless supported by finalized verified receipts.

Remaining live demo gates are real Phantom interaction in an accessible browser, production read-only schema access, independently reviewed AI labels/private key/spend controls, and separate Devnet approval. See [README](../../README.md), [runbook](DEMO_RUNBOOK.md), [blockers](BLOCKERS.md), and [handoff](HANDOFF.md).
