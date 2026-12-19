# Supabase migration readiness

## Phase 6 production read-only reconciliation — 2026-12-19

The current disposable stack has all 16 ordered repository migrations through `202612190002_supported_lifecycle_receipt_shape.sql` applied locally and pgTAP passes 64/64. The production comparison was not run because the Windows Computer Use helper failed twice with `native pipe is unavailable`, and the independent browser host inventory reported `The browser access host is unavailable`. No production SQL was executed in this continuation. Do not treat the historical PRE1-PRE9 snapshot below as a current or complete reconciliation.

Required supervisor step: make the intended production Dashboard SQL Editor accessible to the browser host or attach an approved read-only database connector. Do not send credentials in chat. The [Phase 6 SELECT-only inventory](../../supabase/preflight/phase6_production_read_only_inventory.sql) covers catalog, object grants and role memberships, RLS, Storage and aggregate compatibility checks. The [production migration plan](PRODUCTION_MIGRATION_PLAN.md) records the historical evidence, 16-migration order, risks and NO-GO disposition. Classify absent migration history and hidden metadata as unknown; do not create, repair or apply it. Production writes remain unauthorized.

## Phase 5 read-only production gate — 2026-12-18

The disposable local stack is pinned by ID `c750752f…`; its `supabase migration list` shows all 13 repository versions, through `202612180001`, applied locally. `supabase test db` passes 59/59. The latest migration adds only local lifecycle receipt support for the `finalizeNoQuorum` operation and `unresolved` phase. This local evidence does not establish production migration history or authorize production changes.

The exact repository order now ends with `202612180001_bounded_appeal_lifecycle.sql`. Production inspection is blocked because no authenticated read-only SQL Editor session or connector is attached. Required supervisor step: open the intended production Supabase project's Dashboard SQL Editor in an authenticated browser session and make that read-only session available to this workspace, or supply a read-only schema snapshot through an approved secure channel. Do not paste credentials into chat. No production query or write was made in this phase.

Updated: 2026-12-14 (Asia/Kolkata)

## Phase 5 local state — 2026-12-18

The pinned disposable `ProofFlowMvp` stack is healthy at its documented loopback API and DB endpoints. Read-only inspection confirms all 13 repository migrations, `202611070001` through `202612180001`, are applied locally. The full local pgTAP suite passes 59/59. This only proves local state. No authenticated production SQL tool/session is attached, and no production query or write was attempted during this continuation. Production history, schema, RLS and migration risks remain unclassified until authenticated read-only access is available.

The ordered repository set for the eventual read-only comparison is:

1. `202611070001_profiles_auth.sql`
2. `202611080001_projects_and_milestones.sql`
3. `202611080002_applications_invitations.sql`
4. `202611080003_milestone_execution.sql`
5. `202612020001_wallet_registration.sql`
6. `202612020002_wallet_verification_functions.sql`
7. `202612040001_escrow_database_foundation.sql`
8. `202612140001_finalized_escrow_reconciliation.sql`
9. `202612140002_fix_reconciliation_least.sql`
10. `202612170001_evaluation_history.sql`
11. `202612170002_local_lifecycle.sql`
12. `202612170003_qualify_lifecycle_status.sql`
13. `202612180001_bounded_appeal_lifecycle.sql`
14. `202612180002_mutual_settlement_reconciliation.sql`
15. `202612190001_fix_lifecycle_receipt_status_ambiguity.sql`
16. `202612190002_supported_lifecycle_receipt_shape.sql`

The production plan must classify applicability and risk for each file, especially local lifecycle indexing, before any proposed deployment order is approved. Local history is not evidence that any production migration ran.

## Phase 3 read-only inventory — 2026-12-17

Run the single SELECT in `supabase/preflight/phase3_catalog_inventory.sql` through a verified read-only session. For the disposable reference use `supabase db query --stack c750752f --read-only --file supabase/preflight/phase3_catalog_inventory.sql -o json` in WSL with native stacks enabled. The reference returned 556 fingerprints after ten migrations. A local count does not imply production parity.

With authenticated access, verify the intended project, PostgreSQL major, session search path and metadata visibility first. Compare by kind and object name, then fingerprint. Report missing, extra and changed objects. Review differing definitions and ACLs privately, including default privileges, role inheritance, extension objects, owner, ordering differences and effective grants. Check the private storage bucket and policies, Auth trigger, functions, RLS, constraints and index validity. Classify hidden metadata as unknown. Separately inspect the history relation only if present and readable. Compare final effects against each file in order, including replaced functions and the LEAST correction. Account for non-schema effects and ambiguous partial matches. The new tenth file adds the private history table, two indexes, policy, constraints, grants and writer RPC. It has only been applied locally.

Production has no new evidence. Retain the earlier unverified baseline and require separate approval for any history or schema change.

## Decision and current gate

The supervisor approved the official Supabase CLI as ProofFlow's authoritative migration mechanism going forward. The project now has exact dev dependency `supabase@3.6.0` and the official local config `supabase/config.jsonc`. PostgreSQL major version 17 matches the verified production server 17.11. Migrations are enabled; seed loading is disabled because the repository has no seed script.

This does not authorize production migration execution, migration repair, modification of migration history, deployment, or data changes. The escrow migration remains **NO-GO**. Never run `supabase db pull --remote` in migration mode against production: CLI help states that migration-mode pull writes a migration file and records it in the selected database's migration history. Use `--declarative` for a remote schema read if approved, because CLI help says that mode does not update remote migration history; stage its generated local files in a separate temporary worktree/directory so it cannot overwrite repository work.

## Repository migration order

Lexical timestamp order, treated as intended order only:

1. `202611070001_profiles_auth.sql`
2. `202611080001_projects_and_milestones.sql`
3. `202611080002_applications_invitations.sql`
4. `202611080003_milestone_execution.sql`
5. `202612020001_wallet_registration.sql`
6. `202612020002_wallet_verification_functions.sql`
7. `202612040001_escrow_database_foundation.sql`

None of the files contains explicit `BEGIN`, `COMMIT`, or `ROLLBACK` statements. The last file is the pending escrow foundation. It creates four escrow relations, trigger functions/policies, adds project-milestone constraints/triggers, and replaces the project-creation RPC; it is not safely repeatable after partial execution because many objects use plain `CREATE`.

## Verified deployed state and unknown history

Read-only PRE1-PRE9 ran in the authenticated Supabase SQL Editor for the intended ProofFlow production project; PRE6 was freshly rerun during this task. The observed current database is PostgreSQL 17.11, role `postgres`. `to_regclass('supabase_migrations.schema_migrations')` returned `NULL`. The existing project creation RPC, constraints/indexes, six enabled user triggers, project/milestone validation triggers, RLS policies/grants, one-project/four-milestone baseline, no-over-limit count, and no expected escrow object/name collisions are recorded in `BLOCKERS.md` and `HANDOFF.md`.

PRE6 confirmed RLS on all six tables inspected: `profiles`, `projects`, `project_milestones`, `project_memberships`, `user_wallets`, and `wallet_verification_challenges`. Twelve policies cover the first five. Authenticated table grants are read-only SELECT on the first five; the challenge table has no policy or authenticated grant and has `postgres`/`service_role` privileges.

The live database contains expected base and wallet relations and does not contain the escrow relations/functions checked by PRE8. This is evidence of deployed schema state, not proof that each corresponding migration file was fully executed. A missing migration-history relation cannot show whether prior SQL came from the Dashboard, another migration tool, manual SQL, or a partial sequence. No catalog-only query can attribute the execution mechanism. Do not infer applied file status or repair/seed the missing history table.

### Status by file

| Migration(s) | Evidence | Classification |
| --- | --- | --- |
| profiles/auth, projects/milestones, applications/invitations, milestone execution | Core relations, project creation RPC, validation triggers, constraints/policies were observed; not every object/column/function from each file was compared | Expected schema present; exact file status unverified |
| wallet registration | `user_wallets` and `wallet_verification_challenges`, their RLS/grants were observed; all columns and the companion functions were not exhaustively compared | Partial schema evidence; complete file status unverified |
| wallet verification functions | Function definitions and ACLs have not been reconciled against the live SQL source | Unverified |
| escrow foundation | PRE8 found expected relations/functions absent; PRE9 found its named collision targets absent | Not present as a whole in inspected scope; investigate for out-of-scope partial effects during full schema diff |

## CLI transaction and rollback behavior

The installed official CLI is 3.6.0, invoked with `npx supabase`. Official Supabase documentation states that ordinary migration files run as one transaction; `-- pg-delta: transaction=false` opts a file out and means earlier statements in a failed file can persist. The CLI help confirms `db reset` and `migration up` target local by default and require the explicit `--remote` flag to select a hosted database. Do not use that flag in local validation.

No transaction test has been executed yet. Documentation and help do not replace a local verification. Required test in an isolated disposable Supabase stack: execute a synthetic migration containing a successful DDL statement followed by an intentional error through the same CLI runner; verify both that DDL is absent afterward and that the failed version has no migration-history row. Keep this synthetic file outside the repository migration directory and remove the disposable stack only after the evidence is captured.

References: [official Supabase CLI install and local setup](https://supabase.com/docs/guides/local-development/cli/getting-started), [local development workflow and transaction directives](https://supabase.com/docs/guides/local-development/cli-workflows), [official CLI command reference](https://supabase.com/docs/reference/cli/introduction).

## Exact execution plan

### Gate 1: provision an isolated runtime

Windows currently has no Docker or Podman command. WSL Ubuntu 24.04 is available when execution is escalated, but it has no Docker/Podman, PostgreSQL server/client, Cargo, or other Supabase local runtime. The WSL distro runs systemd and supports rootless user namespaces. Ubuntu's configured repositories offer Podman 4.9.3 and `slirp4netns`; passwordless sudo is unavailable. Installing a rootless Podman API service in this WSL distro is the least-broad viable route and requires supervisor approval for a sudo package installation. This avoids a system-wide Windows installation. Docker Desktop is the documented recommended option on Windows, and supports per-user WSL2 installation without administrator privileges; however current Docker documentation says Windows must remain within Microsoft's servicing timeline. This host is Windows 10 Pro 22H2, so its current servicing eligibility must be confirmed before using Docker Desktop. Do not install either runtime until the needed permission/system compatibility is clear.

### Gate 2: test all migrations from a blank local project

After a compatible local container runtime is approved and running:

1. Confirm `npx supabase status` describes only the local project and its local ports. Confirm there is no remote project link in local Supabase state. Do not print environment values that could contain credentials.
2. Run `npx supabase start` from this repository. It starts local services; it does not apply to the linked project.
3. Run `npx supabase db reset --no-seed` only while the CLI target is local. This destructive reset is allowed only for the disposable local stack; never add `--remote`.
4. Verify all seven files apply in order. Record the exact first failure, if any. Do not edit migrations to accommodate an unexpected conflict without examining the cause.
5. Capture local PRE2-PRE6 equivalents before the escrow migration, then apply only `202612040001_escrow_database_foundation.sql` locally through the CLI. Compare project/milestone validation trigger definitions/enabled states, project-creation RPC owner/security/search_path/ACL, all existing core RLS policies/grants, constraints/indexes, and application tests before and after.
6. Verify PRE8/PRE9 escrow objects exist locally after the test and repeat application behavior / relevant database tests. Preserve existing project and milestone validation behavior; do not loosen assertions or policies.
7. Run the isolated intentional-failure rollback test above. Record both rollback and history results. Stop only the local stack after collecting evidence.

Do not use a production URL, a remote flag, production credentials, or linked-project state for any of these local steps. Inspect the target of every command immediately before execution.

### Gate 3: read-only production reconciliation

The authenticated Dashboard SQL Editor is currently available and PRE1-PRE9 have already run. The official CLI has not been linked to production and has no CLI login token or DB URL in the current process environment. For richer comparison, use CLI `db pull --declarative --remote=<project-ref>` only after confirming its exact behavior/version and keeping the generated schema output in an isolated temporary project. Do not use migration-mode `db pull`, `db push`, `migration up`, `migration repair`, `db reset --remote`, or any command that updates production history/schema. If CLI access requires a password or token, pause for the supervisor's secure authentication step; never place credentials in repository files, command-line arguments, chat, or logs.

Compare the resulting live declarative snapshot with a clean local build from the repository migrations. Classify each migration as applied, missing, partial, or conflicting by object-level comparison (relations, columns, constraints, indexes, policies, grants, functions, and triggers). Capture exact non-secret evidence in the review report. The Dashboard catalog alone cannot establish how earlier migrations were applied.

### Gate 4: production baseline and future execution

Because the history relation is absent, a future normal `db push` might treat every repository migration as pending. Do not run it until a separately reviewed baseline plan is prepared and approved. Any live migration-history initialization/repair is a live database mutation and requires its own explicit supervisor approval. The current CLI-system decision does not authorize it. No live escrow migration may be applied until the local test gates, RLS/security review, final production PRE1-PRE9, and a specific migration approval all pass.

## Commands actually run for this decision

- `npm.cmd install --save-dev supabase` (scoped network permission): succeeded; official package added. npm reported 13 advisories.
- `npx.cmd supabase --version` (scoped permission for standard user config directory): `3.6.0`.
- `npx.cmd supabase init`: succeeded without `--force`; created local `config.jsonc`, `.gitignore`, `.temp`, and README. The generated config was adjusted to disable its default reference to a missing seed file.
- Read-only WSL and executable availability checks: ordinary sandbox call returned `WSL_E_ACCESSDENIED`; escalated `wsl --version` returned WSL 3.0.5.0 and the existing Ubuntu-24.04 distribution. No Docker/Podman/Postgres/Rust/Anchor commands were found in the distro.
- CLI help inspected for `init`, `db reset`, `migration up`, `migration list`, and `db pull`. No migration/list/pull/reset/start/link command was run.
- Authenticated Dashboard SQL Editor ran PRE6. A second attempt to replace the existing editor query suffered an input-focus mismatch and returned a syntax error; no additional query succeeded in that attempt. The known PRE1-PRE9 evidence from the prior complete run remains the history/table baseline.
- `npm.cmd audit --json` completed with scoped network permission. No package upgrades or automatic audit fixes were applied.

## Execution update - 2026-12-14

This section supersedes earlier statements above that the local runtime was absent or local migration tests had not run.

### Local environment and CLI

- Host is Windows 10 Pro 22H2 (build 19045), whose normal servicing ended 2025-10-14. Docker Desktop was not selected. The existing Ubuntu 24.04 WSL2 distribution supports systemd and rootless user namespaces.
- Installed Ubuntu repository packages in WSL: Podman 4.9.3, `slirp4netns`, `uidmap`, `fuse-overlayfs`, and runtime dependencies. Rootless Podman API socket is active for `somesh`. Installation did not change Windows-wide configuration.
- Official Supabase CLI 3.6.0 is installed in WSL at `/home/somesh/.local/bin/supabase`; the exact project npm dependency and Windows CLI are also present. Config validation under both binaries reports valid/complete with no remotes and PostgreSQL major version 17.
- The intended isolated database is a single healthy `supabase_db_ProofFlow` container on local port 54322 and one `supabase_db_ProofFlow` volume. The separate rollback probe container/volume was removed after evidence capture.

### Local migration and rollback evidence

- `supabase db reset --no-seed` against the unlinked local stack succeeded from a blank database. PostgreSQL 17.12 records exactly seven repository versions, in filename order through `202612040001` escrow foundation.
- `supabase test db` ran `supabase/tests/database/migration_regression.sql`: 1 file, 31 assertions, PASS. Assertions include migration count/version, table and RLS presence, policy/grant expectations, RPC owner/security/search path/ACL, existing/new trigger presence, and key validated constraints/indexes.
- `supabase db lint --local --level warning` exited successfully and reported one warning: unused variable `milestone_title` in `public.start_project_milestone`; no lint errors were reported.
- Isolated rollback probe used a synthetic migration outside the repository migration directory. It created a table, then deliberately raised division-by-zero through `supabase migration up`. The command failed as intended. Subsequent catalog checks showed the table absent, migration history empty, and failed version absent. The test-only database and volume were then removed.
- Local catalog inspection confirmed the project creation RPC is owned by `postgres`, SECURITY DEFINER with empty search path, and grants EXECUTE to `authenticated` and `service_role`; all inspected local target relations have RLS enabled. The local pgTAP suite retains these checks for regression detection.

### Production reconciliation and baseline

- Production remains read-only. No Supabase project link, remote CLI command, history repair, migration application, data write, or deployment occurred.
- Prior PRE1-PRE9 evidence remains the only live snapshot: PostgreSQL 17.11; absent `supabase_migrations.schema_migrations`; one project/four milestones; core policies and project RPC/triggers; expected escrow objects absent. This is not a complete object-by-object comparison of each migration.
- The connected browser host reported unavailable during recovery, and no Supabase SQL connector is configured. Production reconciliation and the proposed legacy history baseline therefore remain blocked pending an authenticated read-only Dashboard session or an approved read-only schema snapshot. Do not infer that local migration ledger state applies to production.

### Dependency advisory status

- A compatible exact root override pins `postcss@8.5.35`, within the existing Next 15 and Tailwind PostCSS ranges. Latest registry audit after the change reports four moderate, zero high/critical advisories, all through Solana web3.js 1.x -> jayson -> stream-json/uuid. npm offers only the major web3.js 3.x upgrade; no forced or major change was made.

## Escrow finalization and conditional production plan — 2026-12-15

This section supersedes prior references to an eight-migration local stack or incomplete local transaction testing. The current repository has nine migrations, in lexical order:

1. `202611070001_profiles_auth.sql`
2. `202611080001_projects_and_milestones.sql`
3. `202611080002_applications_invitations.sql`
4. `202611080003_milestone_execution.sql`
5. `202612020001_wallet_registration.sql`
6. `202612020002_wallet_verification_functions.sql`
7. `202612040001_escrow_database_foundation.sql`
8. `202612140001_finalized_escrow_reconciliation.sql`
9. `202612140002_fix_reconciliation_least.sql`

The isolated `ProofFlowMvp` PostgreSQL 17.12 stack has all nine versions. `supabase test db` passes 38/38 assertions. The synthetic failed-migration rollback test previously confirmed both the DDL and failed history row roll back. No production migration or history record has been written.

### Verified corrective migration

The reconciliation function originally qualified PostgreSQL's special `LEAST` expression as `pg_catalog.least`, which PostgreSQL does not expose as a callable catalog function. Migration `202612140001` now uses the unqualified expression. Migration `202612140002` narrowly inspects the existing function definition and replaces that old expression if present, supporting a database where the earlier timestamp has already been recorded. Local migration-by-migration reconstruction and pgTAP verify the corrected function. These migrations are not classified as applied on production.

### Exact conditional production execution sequence

**Current disposition: NO-GO.** The production history relation is absent and the PRE1-PRE9 evidence is not a complete migration-by-migration object comparison. Do not link the production project, run `db push`, run migration repair, or create its history relation now.

After a complete authenticated read-only schema comparison and a separately approved baseline/migration operation:

1. Freeze the candidate commit and verify its nine migration files, tests and reviewed diff. Obtain a recoverable production backup/snapshot and verify restore access before any schema write.
2. Identify the exact production project reference through the authenticated supervisor-controlled session. Use a securely provisioned CLI authentication context; never put a token/password in the repository, shell history, command arguments or logs.
3. Capture `supabase migration list --remote=<verified-project-ref>` and the object-level schema baseline. A missing history relation is expected to block/alter this step; stop if the CLI proposes to initialize history or cannot list it without writing.
4. Present the proposed baseline and its object-by-object evidence for separate supervisor approval. If approved, perform only that separately approved history operation. Re-run migration list and verify the exact history set before previewing any SQL.
5. Run `supabase db push --dry-run --remote=<verified-project-ref>`. Review every pending migration and any role/seed operations. The dry-run must show only the explicitly approved migration set; otherwise stop.
6. With separate approval for those exact migrations, run `supabase db push --remote=<verified-project-ref>` once, with one operator. Capture the CLI result and post-migration read-only checks for relations, columns, constraints, indexes, policies/grants, function owner/security/search path/ACL, and triggers. Do not use `--yes` to bypass review.
7. If any migration fails, stop the queue and preserve logs. The local test proves ordinary migration transaction rollback for a synthetic failure, but production recovery still follows the production CLI result and database state. Do not mark failed/applied versions by assumption. Reconcile the live schema and history read-only, then use a separately reviewed forward-fix or approved restore plan.
8. If an applied migration has a defect, prefer a reviewed forward corrective migration after backup and explicit approval. `migration repair --status reverted` only changes history and does not undo SQL; never treat it as rollback. Restore a backup only under a separate approved incident/recovery plan, accounting for writes since the snapshot.

Supabase documents `migration list` as comparing local filenames with `supabase_migrations.schema_migrations`, `db push --dry-run` as previewing without applying, and `migration repair` as history-only. These behaviors do not resolve this project's absent-history ambiguity: [migration list CLI reference](https://supabase.com/docs/reference/cli/supabase-migration-list), [local versus hosted targeting](https://supabase.com/docs/guides/local-development/local-and-hosted-projects), [database migration deployment](https://supabase.com/docs/guides/deployment/database-migrations).

### Current remote classification

The inspected production snapshot still shows expected core and wallet objects, no expected escrow relations/functions, and no `supabase_migrations.schema_migrations` relation. It does not establish which of the first six files ran completely. The escrow foundation and its follow-up functions are absent from the inspected scope; this is object evidence, not migration-history evidence. No baseline row should be created until the full object diff is reviewed.
