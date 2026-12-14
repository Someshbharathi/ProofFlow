# End-to-end demonstration runbook

Updated: 2026-12-14 (Asia/Kolkata)

## Verified limits

- Authentication, project/milestone workflows, deliverable submission/review, wallet ownership verification, and read-only Devnet balance paths have code in the repository. Provider configuration and production behavior still need an authenticated end-to-end run.
- Local Supabase migrations and pgTAP schema regression checks pass on the isolated WSL database. Production schema/history has not been reconciled and no live migration is authorized.
- Client project details now include local-only escrow transaction construction, wallet signing/submission, and finalized chain/database reconciliation. The current validator run did not ingest test transactions, so the flow is not end-to-end verified and must not be demonstrated as a successful settlement.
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

## Updated demo boundary — 2026-12-14

The client milestone review UI now offers a deterministic local requirement checklist through `/api/ai/evaluate-deliverable`. It compares written milestone requirements against the submitted note using an explicitly labeled local test heuristic; it does not inspect files, call an external provider, approve a submission, or authorize payment.

The isolated native Supabase stack is running, but the checked-in `.env.local` is not a local endpoint. Before browser E2E, populate Next's process environment from the disposable stack only without printing or persisting its generated keys. Current escrow helpers build unsigned init/deposit/release instructions and local attestation messages, but the app does not yet submit wallet transactions or reconcile final chain observations into the database. Do not present a complete escrow journey as implemented.
