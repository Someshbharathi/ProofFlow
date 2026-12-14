# Architecture

## Web application

- Next.js App Router under `src/app`, shared UI under `src/components`, and domain/Supabase helpers under `src/lib`.
- Server-rendered dashboard layouts validate the Supabase session and profile role. SSR cookies are refreshed by middleware.
- Supabase Auth/Postgres stores profiles, projects, workflow records, milestones, submissions, and storage metadata according to the ordered SQL migrations.
- Phantom is accessed through its injected browser provider. The documented product path reads a public address and Devnet SOL balance; it does not imply funds are escrowed.
- Local dashboard/demo data remains illustrative where identified in README and UI.

## Database and chain

- Ordered tracked migrations: profiles/auth; projects/milestones; applications/invitations; milestone execution.
- Local untracked additions: wallet registration and verification migrations; escrow database foundation migration.
- `programs/proofflow_escrow` is a separate Anchor workspace for a Devnet-focused escrow foundation. Repository documentation states it is not wired to the app.
- Escrow tables and helper code are not evidence of live deployment. The escrow migration has not been verified as applied.

## Operational boundaries

- `.env.local` is ignored by Git. Never print its values. Public Supabase configuration may use a publishable or legacy anon key; server-only privileged access is implemented in `src/lib/supabase/admin.ts` in the uncommitted work.
- No `supabase/config.toml` or migration runner configuration was found. The existing runbook describes a controlled, gated application and explicitly disallows guessing migration history.
- Existing project/milestone validation triggers and RPC security/ACL settings must be captured and preserved during any approved migration.
