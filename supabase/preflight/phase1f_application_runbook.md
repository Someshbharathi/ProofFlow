# ProofFlow Phase 1F â€” Controlled application runbook

**Migration:** `supabase/migrations/202612040001_escrow_database_foundation.sql`

**Current decision:** **NO-GO until transaction handling is confirmed and the final preflight is clean.**
**Scope:** This document prepares a controlled application. It does not authorize or perform one.

## Review target and repository state

The migration is currently an untracked 47,742-byte file. Consequently, `git diff -- supabase/migrations/202612040001_escrow_database_foundation.sql` has no content: there is no tracked baseline to compare against. The review therefore inspected the complete current file. Its SHA-256 is:

`8A97BA10A83AE2E317411CC7B3D6278450D648CAC3DCBAB5E48ACDC99D84871F`

Recompute and compare this hash immediately before application. Stop if the file changed since this review. The repository README documents manual SQL Editor application for earlier migrations, but there is no `supabase/config.toml` or configured migration runner in the repository. Do not replay earlier migrations and do not create or seed a migration-history table for this operation. Supabase documents that direct remote SQL Editor changes bypass `supabase_migrations.schema_migrations` and can make later `db push` fail with sync errors. If this migration is applied manually, pause future CLI pushes until the project's actual migration-history practice is understood and reconciled through the supported migration workflow; never insert a guessed history row.

## Transaction support gate

Supabase's public SQL Editor documentation describes running queries and query history, but does not specify that a multi-statement script is executed in one backend session/transaction, that explicit `BEGIN`/`COMMIT` is honored as one unit, or how a timeout/lost response affects commit state. The migration docs describe the CLI migration workflow and warn that manual SQL Editor changes bypass migration history; they do not establish SQL Editor atomicity. Therefore SQL Editor transactional support for this exact operation is **UNVERIFIED**. Do not infer atomicity from PostgreSQL's own transaction semantics.

Before using the Editor, obtain confirmation from Supabase support or authoritative product documentation that a single submitted script containing explicit `BEGIN`, `SET LOCAL`, the entire migration body, and `COMMIT` runs on one connection without statement splitting, auto-commit between statements, retries, or a partial commit on a client timeout. Confirm the maximum query size and execution timeout too. If that confirmation is unavailable, **do not apply via SQL Editor**. Use a transaction-capable migration runner/`psql` invocation that applies only this one file in a single transaction; do not run `db push` against a project whose migration history has not been reconciled.

### Conditional SQL Editor procedure (only after the gate is satisfied)

1. Open the intended Supabase project's SQL Editor and verify the project identity in the Dashboard. Run the PRE section of [`phase1f_application_verification.sql`](phase1f_application_verification.sql). Save the results securely. Confirm the supplied baseline still holds: six core tables, one project, four maximum milestones, zero projects above 32, expected RPC signature/owner/security/search path/ACL, and no escrow objects or name collisions.
2. Confirm and record the backup/recovery checks below. Schedule a low-traffic window. Avoid active project/milestone edits and long-running transactions.
3. Open the exact migration file from the reviewed workspace. Recompute its SHA-256 and compare with the value above. In the SQL Editor, submit **one query/script** shaped as follows. Paste the complete, unchanged migration body between the wrapper statements; do not split it into separate runs, omit statements, or run prior migrations.

   ```sql
   BEGIN;
   SET LOCAL lock_timeout = '5s';
   -- Paste the complete contents of 202612040001_escrow_database_foundation.sql here.
   COMMIT;
   ```

   The five-second lock timeout is a fail-fast guard for acquisition of table locks; it is not a guarantee that the whole migration finishes in five seconds. If it is unsuitable for the operational window, have the database operator choose and record a different bounded value before starting. Do not add `CREATE INDEX CONCURRENTLY`: it cannot run inside this transaction and would change the reviewed migration procedure.
4. Submit exactly once and retain the Editor's full success/error output and query identifier. A visible `COMMIT` success is required before treating the migration as applied. Run the POST section only after commit is confirmed.
5. If an error is reported before a confirmed commit, do not rerun. If the same session is available and the transaction is aborted, issue `ROLLBACK` in that same session. If the Editor closed, timed out, or the response was lost, the outcome is uncertain: do not assume rollback or success. Open a new session, run the PRE absence/object inventory and the RPC/constraint/trigger checks, and compare with the saved baseline. Any escrow object present, changed RPC, or mixed state is a stop condition. Do not rerun or manually drop objects; preserve outputs and have a DBA/Supabase support determine whether the transaction committed or prepare a reviewed recovery/repair plan.
6. A clean all-or-nothing rollback is supported only if the executor actually ran the explicit transaction as one PostgreSQL transaction. Confirm rollback by checking that all new escrow relations/functions/triggers/policies/indexes and the new milestone composite constraint are absent, and that the project RPC definition/owner/settings/ACL match the saved pre-application result. A SQL Editor error message alone is not rollback proof.

If a manual SQL Editor application commits, do not assume Supabase's CLI history was updated. Before any later `db push`, reconcile the actual schema and history through the documented migration workflow. Supabase's `migration repair` adjusts history only and does not apply SQL; it is not a substitute for verifying the committed schema.

## Pre-application query set

Run the `PRE-APPLICATION` section of [`phase1f_application_verification.sql`](phase1f_application_verification.sql). It is read-only and contains only `SELECT` statements. In addition to the supplied live evidence, verify immediately before the change:

- The correct database/project and an adequately privileged execution role are selected.
- PRE 2 and PRE 3 must return the exact project RPC and its ACL rows. The RPC must still have the seven-argument signature and UUID return, `postgres` owner, `SECURITY DEFINER`, empty `search_path`, and expected direct `authenticated` and `service_role` EXECUTE grants. An empty result is a failure to verify, not success. Save its exact definition and ACL output.
- PRE 8 must return one row per expected escrow table/function with `existing_object` NULL; any non-NULL object requires investigation. PRE 9 must return one row per expected name with all collision flags false. These expected-list queries should not be empty.
- There are no escrow relations/functions or migration-name collisions. The composite unique key `project_milestones_id_project_unique` does not already exist.
- RLS, existing policies, grants and triggers match the approved baseline; no new project/milestone traffic or schema deployment is in progress.
- Counts remain within the supplied baseline. If a project now exceeds 32 milestones, stop and review eligibility/compatibility before application.
- The project migration-history relation is only inspected for existence. If absent, leave it absent. If present, do not write to it; use the established project's actual migration-management convention.

The SQL Editor's current user query is deliberately a read-only inspection. Do not run a statement that queries migration history rows unless section PRE 1 confirms the table exists and its schema/ownership is understood.

## Post-application verification

After and only after confirmed commit, run the `POST-APPLICATION` section of [`phase1f_application_verification.sql`](phase1f_application_verification.sql). Review all columns, constraints, indexes, triggers, policies, function definitions/owners/security/search paths/ACLs, and effective service-role privileges against the migration. Confirm:

- **POST 1-7 and POST 10-12a:** Every expected-object or permission result must be `PASS`. The expected lists cover the four escrow tables, all 45 declared columns and types/nullability, declared/generated constraints, indexes, triggers, trigger functions/dependencies, four RLS flags, RPC properties, and service-role/browser/PUBLIC privileges. Any `FAIL`, missing row, SQL error, or expected-object result set with zero rows is a stop condition. Never infer success from an empty result.
- **POST 8 policy configuration:** It must return exactly four rows, one per expected escrow table. Every `policy_configuration_result` must be `PASS`, proving exact policy existence, command `SELECT`, `PERMISSIVE`, roles exactly `{authenticated}`, and no `WITH CHECK`. The expression fragment check is only a screening aid: `expression_structure_result` and `overall_result` can be `REVIEW REQUIRED` or `FAIL`, never expression PASS. Manually compare `actual_using_expression` with `expected_logic` and the migration expression. Confirm Client access binds `client_id` to `auth.uid()` and a confirmed Client profile; Freelancer access binds `freelancer_id` to `auth.uid()`, a confirmed Freelancer profile, and the matching project/client/membership. Membership status is intentionally not restricted, preserving historical access. Milestone and transaction policies authorize through the parent escrow. The allocation policy checks its `escrow_id` parent directly; also verify the displayed validated composite FK links allocation `(transaction_id, escrow_id)` to its transaction and the transaction to the same escrow. Do not claim expression verification from fragments alone.
- **POST 8a policy isolation:** It must return exactly four rows. `no_unexpected_write_policy_result` and `no_extra_permissive_policy_result` must both be `PASS` on every row. Any extra `INSERT`, `UPDATE`, `DELETE`, or `ALL` policy, or additional permissive `SELECT`/`ALL` policy, is a failure because it can grant writes or broaden reads. An extra restrictive read policy is reported as `WARNING`; it cannot broaden access but must be reviewed for unintended denial of participant reads. Policy names do not substitute for expression review.
- **POST 10 RPC:** All nine rows must be `PASS`: exact seven-argument signature, UUID return, `postgres` owner, `SECURITY DEFINER`, empty `search_path`, direct `authenticated` and `service_role` EXECUTE, and no `PUBLIC` or `anon` EXECUTE. If the exact routine is missing, the signature row is `FAIL`; other same-name overloads shown in `same_name_signatures` do not satisfy it.
- **POST 11 helper functions:** Each expected helper must pass SECURITY DEFINER, zero arguments, trigger return type, empty search path, and no EXECUTE for non-owner roles. The owner is displayed but is not pinned to `postgres` by this query; compare it with the approved executor/ownership policy.
- **POST 12 and POST 12a privileges:** POST 12 checks exact service_role table/column operations. POST 12a requires authenticated to have SELECT only and anon/PUBLIC to have no escrow table/column privileges. Any FAIL blocks approval.
- **POST 13 accounting diagnostics:** It must contain exactly six `SUMMARY` rows covering initialization mapping, transaction allocation/reconciliation, pending reservations, per-milestone counters/status, escrow counters/bounds, and lifecycle derivation. Each applicable summary must say `PASS` with `discrepancies = 0`. Any discrepancy row or nonzero count is FAIL. `WARNING` means no observations for that category, so that behavior remains unverified.
- A missing table may cause dependent accounting queries to error instead of returning a summary. Treat that as FAIL/STOP, not as an empty successful accounting result.
- The pre-existing migration history relation query returning NULL is a warning/information, not a schema failure; do not create it. Reconcile migration history before any later CLI `db push`.
- RLS must be enabled on all four escrow tables. Treat every `REVIEW REQUIRED` expression row as pending human verification, not PASS. Any missing/zero-row expected result is a query/run failure and stop condition.
- The project creation RPC must retain its exact signature, UUID result, original `postgres` owner, `SECURITY DEFINER`, empty `search_path`, and intended authenticated/service-role EXECUTE grants.
- `NOTIFY pgrst, 'reload schema'` must have been part of the committed script. Allow the API schema cache to reload and inspect application logs before enabling escrow traffic.

An empty detail query is not evidence of correctness by itself. POST 8 and POST 8a use explicit expected-table lists and must each return four rows. If any query returns no rows unexpectedly, check that the full statement was selected and run, prerequisites exist, and the inspection role has catalog visibility; do not interpret no rows as success. If SQL errors because a referenced relation is missing, treat it as FAIL/STOP. POST 13 always returns its summary rows even with no escrows; an empty `DISCREPANCY` portion is not proof of exercised behavior. Record every `WARNING` as not observed/unverified and schedule an integration test.

The file's trigger names determine same-kind trigger order alphabetically. On `project_milestones`, the order is `project_milestones_enforce_32`, `project_milestones_guard_escrow`, then the pre-existing `project_milestones_validate`. This matches the migration comment that the milestone-limit trigger runs before the escrow guard. The trigger inventory query verifies deployed names and order.

## Backup and recovery

1. In the Supabase Dashboard, open **Database â†’ Backups** (and **Point in Time** if enabled). Verify the project plan, backup type, most recent completed backup/recovery point, timestamp, retention window, and that the selected restore point predates this migration. Supabase documents automatic daily backups for Pro, Team and Enterprise projects; the documented retention differs by plan. Free projects do not receive automatic daily backups. PITR is a paid add-on and its actual enabled state and recovery window must be checked in this project.
2. A listed backup is not proof of a successful restore. Where operationally possible, validate restoration to a **new isolated project** and inspect the restored schema/data before relying on it. Do not click in-place Restore as a preflight: restoration can make the production project inaccessible and replace later data. PITR restoration to the existing project replaces state after the chosen time. Plan downtime and data-loss consequences explicitly.
3. For extra protection, have the database operator create a secure logical backup using the approved Supabase CLI/`pg_dump` process and store it under the organization's backup controls. Do not put database passwords, access tokens, connection strings, service-role keys, or `.env.local` values in this repository or generated scripts. Verify backup completion and access controls before application.
4. Save the exact PRE result for `create_project_with_milestones`: definition, owner, security bit, `proconfig`, and ACL. This is the source needed to restore the old function behavior/grants if a committed replacement must be reversed. Do not rely on memory or the repository copy alone.
5. Prefer a confirmed transaction rollback if the migration failed before commit. If it committed and must be reversed, do not restore the whole production database or execute an improvised inverse script. Escrow rows may be irreversible accounting evidence. Preserve logs/results, stop escrow writes, and prepare a reviewed recovery plan. Any restoration from backup must account for all legitimate writes since its restore point. A function-only recovery should use the captured function and ACL and be separately reviewed.

## Locking, blocking and recommended window

The migration adds a composite `UNIQUE (id, project_id)` constraint to the existing `project_milestones` table with ordinary `ALTER TABLE ... ADD CONSTRAINT`, not `CONCURRENTLY`. PostgreSQL's `ALTER TABLE` normally takes `ACCESS EXCLUSIVE` unless a subcommand documents otherwise. That lock conflicts with reads and writes and is held until the encompassing transaction ends. The table is small (about 64 KiB; supplied live evidence), so the uniqueness scan/index build should be modest, but this does **not** predict lock acquisition wait or guarantee a short outage. A long transaction holding or waiting for the table can block application traffic. The new milestone triggers also acquire parent project row locks during future writes; the replacement project RPC applies the 32-milestone cap to new projects.

Run only in a staffed, low-traffic maintenance window, with project creation and milestone editing quiet and no long transactions. Keep a rollback-capable operator watching lock/query status. The bounded `lock_timeout` wrapper should fail fast rather than queue behind a conflicting lock. If it fires, stop, inspect, and establish rollback; do not simply retry. Since SQL Editor transaction and statement timeout behavior is unverified, confirm the editor limits first or use a verified transaction-capable executor. PostgreSQL integration testing remains unverified, so do not enable escrow operations based only on successful DDL/catalog checks.

## Remaining gates / recommendation

- Supabase SQL Editor single-session explicit-transaction behavior and timeout/lost-response outcome: **UNVERIFIED**.
- PostgreSQL execution of this exact migration, database trigger behavior, accounting, permissions under real roles, and concurrency: **UNVERIFIED**.
- Backup availability and successful restore capability for this specific project: **must be checked by the project operator**; no live database access was used for this preparation.
- Migration-history status is not asserted here. Do not create a history table or replay earlier migrations.

**Recommendation: NO-GO for execution at this time.** The package is ready for operator review. Change to a controlled-application GO only after the transaction executor, preflight, backup/recovery path, migration hash, and staffed window are confirmed. This is not approval to apply the migration.

## Evidence links

- Supabase [SQL Editor overview](https://supabase.com/features/sql-editor) documents the editor as an interface for executing SQL, but does not establish the transaction guarantees required here.
- Supabase [Deploy database migrations](https://supabase.com/docs/guides/deployment/database-migrations) describes CLI migration tracking and notes that direct SQL Editor changes bypass that history.
- Supabase [Database Backups](https://supabase.com/docs/guides/platform/backups) describes plan-based daily backups, PITR and restore behavior.
- PostgreSQL [`ALTER TABLE`](https://www.postgresql.org/docs/current/sql-altertable.html) documents table locking behavior; the target migration uses ordinary `ADD CONSTRAINT ... UNIQUE`.
