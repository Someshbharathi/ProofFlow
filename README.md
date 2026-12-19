# ProofFlow

ProofFlow is a local-first milestone workflow and escrow MVP for Solana. It includes Client, Freelancer and Admin dashboards; project assignment; private milestone deliverables and review; verified wallet ownership; a local Anchor escrow lifecycle; finalized receipt reconciliation; and an advisory deterministic deliverable checklist. See the [architecture overview](docs/ai/ARCHITECTURE.md), [local demo runbook](docs/ai/DEMO_RUNBOOK.md), [hackathon presentation guide](docs/HACKATHON_GUIDE.md), and [Phase 5 security audit](docs/ai/PHASE5_SECURITY_AUDIT.md).

## Verified status

- The fresh disposable Supabase stack (`5ced1e0f`) is healthy on loopback API 56421, DB 56422 and functions inspector 28083. Its 16 repository migrations are applied and pgTAP passes 64/64. The stopped old stack and its data remain preserved; its credentials were not rotated.
- `npm.cmd run validate` passes typecheck, ESLint, 75/75 application tests and optimized build. Rust passes 14 unit and 5 program tests; Anchor integration passes 29/29; the lifecycle harness passes.
- Six browser tests pass across recovery, funded milestone approval/payment, finalized reconciliation, cancellation/refund, exact-rent closure, dispute response, replay protection and responsive layouts. They use synthetic users, Playwright test-wallet adapters and current program code on disposable loopback validator RPC 27997. This is not Phantom extension acceptance.
- Delayed appeal/quorum, no-quorum, inactivity and governance-recovery browser scenarios remain unverified. Controlled-clock ProgramTest fixtures cover those transitions; a separate-ledger validator `--warp-slot` restart was not RPC-ready after four minutes and was stopped with its ledger preserved. No deadline bypass was added. This is not production security certification.
- Mutual settlement requires both recorded participants to sign the exact allocation and participant destinations. If either refuses, unresolved principal remains held. No administrator or AI transfer authority exists.
- External AI remains offline. The deterministic checklist is advisory and cannot approve work or authorize payment. Public Devnet deployment, public transactions and production database mutations were not performed.
- Real Phantom extension behavior and authenticated read-only production schema reconciliation remain pending. The production-targeted `.env.local` is preserved; do not start local acceptance from it. Use the isolated runner and instructions in [DEMO_RUNBOOK.md](docs/ai/DEMO_RUNBOOK.md).

The current user-facing demo is local-only. Illustrative dashboard balances and earnings are not chain accounting; only finalized, verified receipts count as escrow settlement.

Phase 6 readiness, compromised temporary validator-key handling, controlled-clock test limits, current AI prerequisites, Devnet gates and production read-only access steps are recorded in [the Phase 6 readiness guide](docs/ai/PHASE6_READINESS.md). The local Supabase setup uses functions inspector port 28083 because 18083 is reserved; see the [demo runbook](docs/ai/DEMO_RUNBOOK.md#recreate-the-isolated-supabase-project-configuration). Timed dispute and appeal browser acceptance remains pending; external AI and public Devnet operations remain disabled.

The production reconciliation is still **NO-GO** pending accessible authenticated read-only SQL inspection. See the [16-migration evidence and recovery plan](docs/ai/PRODUCTION_MIGRATION_PLAN.md) and [SELECT-only inventory](supabase/preflight/phase6_production_read_only_inventory.sql). No production query or change was made in the current access attempt.

## Stack

- Next.js App Router with TypeScript and the `src/` directory
- Tailwind CSS 4 with a small set of global design tokens
- Lucide React icons
- Phantom injected Solana provider (public-key connection; no wallet SDK dependencies)
- Read-only Solana JSON-RPC calls to Devnet (`getGenesisHash`, `getBalance`)
- Supabase Auth via `@supabase/supabase-js` and `@supabase/ssr`
- ESLint

## Local setup

Use Node.js 20.9 or newer and npm.

```bash
npm install
```

To enable authentication for standalone development, use a dedicated disposable Supabase project and its public URL/publishable key. Keep any server-only secret outside client bundles and browser code. The shared repository `.env.local` is production-targeted: preserve it and do not use it for local acceptance. For the verified local environment, use the isolated runner in [DEMO_RUNBOOK.md](docs/ai/DEMO_RUNBOOK.md); it injects the fresh disposable runtime settings into its child process.

```bash
npm run dev  # only with an explicitly configured disposable development environment
```

Open [http://localhost:3000](http://localhost:3000). The role dashboards are at `/client/dashboard`, `/freelancer/dashboard`, and `/admin/dashboard`. The original `/dashboard` preview is also retained.

## Project structure

```text
src/
  app/                 App Router pages and global styles
  components/          Shared site UI and role-agnostic dashboard layout
  lib/                 Role-specific demo data, auth and Supabase utilities
supabase/migrations/   Auth profiles and role-protected project/milestone schema
programs/proofflow_escrow/  Isolated Anchor program, tests, and Devnet-focused docs
```

The client, freelancer, and admin overview routes use the same `DashboardLayout` and section components. Overview statistics in `src/lib/dashboard-data.ts` are illustrative, not wallet or chain balances. Project and milestone workflow is stored in Supabase. Escrow settlement is a separate local-validator flow; it requires a participant signature and finalized receipt. The dashboard wallet display reads public address and Devnet balance only. Local `.env*` files are ignored by Git.

## Supabase setup

This section is for a disposable local stack only. The verified local stack already has all 16 repository migrations applied; pgTAP passes 64/64. Do not replay them there. Do not apply these files or create migration history on a production/linked project. Production schema and migration history remain unverified and require authenticated read-only reconciliation before any proposed write. For the verified setup, use the pinned stack instructions in [DEMO_RUNBOOK.md](docs/ai/DEMO_RUNBOOK.md).

1. Resume the pinned disposable local stack using [DEMO_RUNBOOK.md](docs/ai/DEMO_RUNBOOK.md). Verify loopback API/DB endpoints before starting the app.
2. The existing fresh local database already has all 16 ordered migrations through `202612190002`; there are no pending local migrations. Do not replay them.
3. Do not link a production project or apply any repository migration to production. Production schema and history reconciliation are pending authenticated read-only access and separate approval.
4. Optional external Google OAuth/provider settings are not part of the verified demo. Keep service-role and Supabase secret keys server-side and out of source, browser bundles, logs and chat.
5. Preserve `.env.local`; it targets production and must not be used for local acceptance. Do not start the app against that file. The isolated browser runner reads fresh disposable runtime settings into its child process only. The previous stopped stack's credentials remain unrotated in its preserved data.
Public signup supports Client and Freelancer only. The profile trigger ignores any other requested role; Admin promotion is an operator-only action in Supabase SQL after verifying the user's auth ID, for example: `update public.profiles set role = 'admin', role_confirmed = true where id = '<verified-auth-user-uuid>';`. Never expose that operation through a public client endpoint. Authenticated users can read only their own profile and update only their own full name/avatar fields. Dashboard role layouts verify the Supabase user and profile on the server; middleware refreshes SSR cookies. OAuth callback role values are allow-listed to Client/Freelancer, and existing confirmed roles are preserved.

Google OAuth and live account/session tests require the external Supabase and Google provider setup above. This repository does not contain credentials and does not claim those provider settings are configured.

### Project discovery phase

After applying all three migrations and signing in with confirmed Client and Freelancer accounts, a Freelancer can apply to an open project, and a Client can accept/reject applications or send/cancel invitations. The first successful acceptance wins: the database locks the project, accepts the selected application or invitation, rejects all other pending applications, cancels other pending invitations, creates the single active membership, and moves the project to `in_progress` atomically. Freelancers can accept/decline invitations and withdraw pending applications. Only assigned Freelancers can read in-progress projects and their milestones. Public profile policies remain private; Client workflow RPCs return only Freelancer display name and avatar for a project the Client owns. Notifications are in-app only. Earnings, escrow, payments, and transaction figures remain demo data; no SOL transfer or escrow operation is part of this phase.

Wallet and read-only balance state are shared from `src/components/wallet/wallet-provider.tsx`. Phantom must be installed in the browser (or use Phantom's in-app browser on mobile). Only the public key is read from Phantom. ProofFlow calls the fixed `https://api.devnet.solana.com` endpoint and checks its genesis hash before requesting that address's SOL balance. Phantom's documented injected provider does not expose its selected Solana cluster, so the app cannot verify that setting; the UI warns users to confirm Devnet in Phantom. A Devnet RPC balance is not proof of Phantom's selected cluster. No private key, recovery phrase, signature, or transaction is requested. Devnet SOL is test-only and has no real monetary value.

### Milestone execution phase

After applying migration `202611080003_milestone_execution.sql`, an assigned Freelancer can start a pending milestone, submit a completion note with optional supported files or an external link, and create a new submission version after a Client requests revisions. The owning Client can approve or request revisions with required feedback. Approved milestones are terminal and count toward project progress. Deliverables are stored in a private bucket and opened through short-lived signed URLs protected by Storage RLS. Only PDF, JPEG/PNG/GIF/WebP images, and ZIP files up to 20 MB each are accepted (maximum 10 files per submission). These actions record work/review status only; they do not deposit, release, or transfer SOL. Dashboard milestone records and review queues are live Supabase data; unrelated transaction and earnings figures remain explicitly illustrative.

### Test Phantom and read-only Devnet balance

1. Install or unlock Phantom from [phantom.com](https://phantom.com/). On mobile, open the local app through Phantom's in-app browser.
2. In Phantom, select/enable Solana Devnet for development. ProofFlow cannot read Phantom's selected cluster; its warning remains visible by design.
3. Start ProofFlow with `npm run dev` and open `http://localhost:3000/client/dashboard`, `/freelancer/dashboard`, or `/admin/dashboard`.
4. Select **Connect wallet** in the dashboard topbar, then approve the public-key connection request in Phantom.
5. Confirm the shortened address appears in the topbar. Open its wallet dialog to view the Devnet SOL balance, Devnet RPC verification state, and **Refresh** action. The network menu also reports the ProofFlow RPC state.
6. Switch Phantom accounts to check the address and balance refresh, or disconnect from the wallet dialog (or Phantom). To check rejection handling, disconnect and reject the next Phantom connection prompt.

If the address has no Devnet SOL, the balance may correctly read `0 SOL`. To see a nonzero test balance, use Solana's Devnet faucet outside ProofFlow. Demo SOL figures elsewhere on the dashboards remain mock data and are not wallet balances. The public Devnet RPC is rate-limited and intended for development only.

## Available commands

```bash
npm run dev
npm run lint
npm run test
npm run validate
npm run build
```

The Anchor workspace contains a local v2 lifecycle program and a legacy escrow path. The local browser harness connects synthetic Supabase users and a Playwright test-wallet adapter to a disposable validator for agreement open/accept, funding, approved release, cancellation/refund, dispute response, finalized reconciliation and close. Appeal, failed-quorum, inactivity and governance recovery have controlled-clock contract tests but remain open for browser acceptance. If appeal quorum fails and either participant refuses mutual settlement, principal remains held. The app deliberately fails closed outside its configured local lifecycle endpoint. Dashboard balance display remains read-only Devnet data and is not evidence of escrow settlement. Real Phantom and Devnet deployment have not been verified.
