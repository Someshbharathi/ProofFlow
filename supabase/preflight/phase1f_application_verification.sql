-- ProofFlow Phase 1F: escrow migration verification queries
-- READ ONLY: every executable statement in this file is a SELECT query (some
-- use WITH clauses to build read-only diagnostic result sets).
-- Run the PRE section before application, then POST only after a confirmed
-- successful commit. If execution outcome is uncertain, run PRE diagnostics
-- and the catalog inventory; do not rerun the migration.

-- ============================================================================
-- PRE-APPLICATION
-- ============================================================================

-- PRE 1. Migration history relation availability. Do not create it here.
select current_database() as database_name,
       current_user as executing_role,
       current_setting('server_version') as postgres_version;

select to_regclass('supabase_migrations.schema_migrations') as migration_history_relation;

-- PRE 2. Capture exact existing project RPC definition, owner, security mode,
-- search_path, and ACL. Save the result privately before any replacement.
select p.oid::regprocedure as function_signature,
       pg_catalog.pg_get_function_result(p.oid) as return_type,
       owner_role.rolname as owner,
       p.prosecdef as security_definer,
       p.proconfig as function_settings,
       p.proacl as raw_acl,
       pg_catalog.pg_get_functiondef(p.oid) as definition
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  join pg_catalog.pg_roles owner_role on owner_role.oid = p.proowner
 where n.nspname = 'public'
   and p.proname = 'create_project_with_milestones'
   and p.oid = pg_catalog.to_regprocedure(
     'public.create_project_with_milestones(text,text,numeric,date,text[],text,jsonb)'
   );

-- PRE 3. Expanded project RPC ACL, including default ACL semantics when proacl
-- is NULL. Compare with the approved live evidence: authenticated and
-- service_role have EXECUTE; owner is postgres.
select p.oid::regprocedure as function_signature,
       case when acl.grantee = 0 then 'PUBLIC' else grantee.rolname end as grantee,
       acl.privilege_type,
       acl.is_grantable,
       grantor.rolname as grantor
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  cross join lateral pg_catalog.aclexplode(
    coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))
  ) acl
  left join pg_catalog.pg_roles grantee on grantee.oid = acl.grantee
  left join pg_catalog.pg_roles grantor on grantor.oid = acl.grantor
 where n.nspname = 'public'
   and p.oid = pg_catalog.to_regprocedure(
     'public.create_project_with_milestones(text,text,numeric,date,text[],text,jsonb)'
)
 order by grantee, acl.privilege_type;

-- PRE 4. Existing project and milestone constraints/indexes for the tables
-- touched by this migration.
select c.relname as table_name,
       con.conname as constraint_name,
       con.contype as constraint_type,
       pg_catalog.pg_get_constraintdef(con.oid, true) as definition,
       con.convalidated as validated
  from pg_catalog.pg_constraint con
  join pg_catalog.pg_class c on c.oid = con.conrelid
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public'
   and c.relname in ('projects', 'project_milestones', 'project_memberships', 'user_wallets')
 order by c.relname, con.conname;

select schemaname, tablename, indexname, indexdef
  from pg_catalog.pg_indexes
 where schemaname = 'public'
   and tablename in ('projects', 'project_milestones', 'project_memberships', 'user_wallets')
 order by tablename, indexname;

-- PRE 5. Existing trigger ordering and function details on project/milestone
-- relations. PostgreSQL fires same-kind triggers alphabetically by trigger name.
select c.relname as table_name,
       t.tgname as trigger_name,
       pg_catalog.pg_get_triggerdef(t.oid, true) as trigger_definition,
       t.tgenabled as enabled_state,
       p.oid::regprocedure as trigger_function,
       p.prosecdef as function_security_definer,
       p.proconfig as function_settings,
       pg_catalog.pg_get_functiondef(p.oid) as function_definition
  from pg_catalog.pg_trigger t
  join pg_catalog.pg_class c on c.oid = t.tgrelid
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  join pg_catalog.pg_proc p on p.oid = t.tgfoid
 where n.nspname = 'public'
   and not t.tgisinternal
   and c.relname in ('projects', 'project_milestones', 'project_memberships', 'user_wallets')
 order by c.relname, t.tgname;

-- PRE 6. Existing RLS policy and grants inventory for affected core tables.
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
  from pg_catalog.pg_policies
 where schemaname = 'public'
   and tablename in ('profiles', 'projects', 'project_milestones',
                     'project_memberships', 'user_wallets',
                     'wallet_verification_challenges')
 order by tablename, policyname;

select table_schema, table_name, grantee, privilege_type, is_grantable
  from information_schema.role_table_grants
 where table_schema = 'public'
   and table_name in ('profiles', 'projects', 'project_milestones',
                      'project_memberships', 'user_wallets',
                      'wallet_verification_challenges')
 order by table_name, grantee, privilege_type;

-- PRE 7. Counts and milestone ceiling. Expected live baseline supplied for
-- this review: 1 project, maximum 4 milestones, zero projects above 32.
select count(*) as project_count from public.projects;

select p.id as project_id,
       count(m.id) as milestone_count
  from public.projects p
  left join public.project_milestones m on m.project_id = p.id
 group by p.id
 order by p.id;

select count(*) as projects_over_32_milestones
  from (
    select p.id
      from public.projects p
      join public.project_milestones m on m.project_id = p.id
     group by p.id
    having count(m.id) > 32
  ) over_limit;

-- PRE 8. All escrow objects expected absent. Any present object is a STOP:
-- investigate possible partial application before taking further action.
with expected(object_kind, object_name) as (
  values
    ('relation', 'project_escrows'),
    ('relation', 'project_escrow_milestones'),
    ('relation', 'project_escrow_transactions'),
    ('relation', 'project_escrow_transaction_allocations'),
    ('function', 'validate_project_escrow_identity'),
    ('function', 'guard_project_escrow_transaction'),
    ('function', 'guard_project_escrow_transaction_allocation'),
    ('function', 'apply_finalized_project_escrow_transaction'),
    ('function', 'enforce_new_project_milestone_limit'),
    ('function', 'guard_escrowed_project_milestone')
)
select e.object_kind,
       e.object_name,
       case e.object_kind
         when 'relation' then pg_catalog.to_regclass('public.' || e.object_name)::text
         when 'function' then (
           select string_agg(p.oid::regprocedure::text, ', ' order by p.oid::regprocedure::text)
             from pg_catalog.pg_proc p
             join pg_catalog.pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = e.object_name
         )
       end as existing_object
  from expected e
 order by e.object_kind, e.object_name;

-- PRE 9. Named migration constraint/trigger/index/policy collisions.
with expected(object_name) as (
  values
    ('project_milestones_id_project_unique'),
    ('project_escrows_validate_identity'),
    ('project_escrow_transactions_one_initialization_idx'),
    ('project_escrow_transactions_guard_state'),
    ('project_escrow_transaction_allocations_guard'),
    ('project_escrow_transactions_apply_finalized'),
    ('project_escrows_set_updated_at'),
    ('project_escrow_milestones_set_updated_at'),
    ('project_escrow_transactions_set_updated_at'),
    ('Escrow participants read their escrow'),
    ('Escrow participants read escrow milestones'),
    ('Escrow participants read escrow transactions'),
    ('Escrow participants read transaction allocations'),
    ('project_milestones_enforce_32'),
    ('project_milestones_guard_escrow')
)
select e.object_name,
       exists (select 1 from pg_catalog.pg_constraint c where c.conname = e.object_name) as constraint_exists,
       exists (select 1 from pg_catalog.pg_trigger t where t.tgname = e.object_name) as trigger_exists,
       exists (select 1 from pg_catalog.pg_class c where c.relname = e.object_name and c.relkind = 'i') as index_exists,
       exists (select 1 from pg_catalog.pg_policy p where p.polname = e.object_name) as policy_exists
  from expected e
 order by e.object_name;

-- ============================================================================
-- POST-APPLICATION (run only after the executor confirmed COMMIT)
-- ============================================================================

-- Every expected-object query below starts from an expected-object list and
-- returns one PASS/FAIL row per object. A zero-row result is never proof of
-- success. Run these before the discrepancy summaries.

-- POST 1. Four expected escrow relations.
with expected(table_name) as (
  values ('project_escrows'), ('project_escrow_milestones'),
         ('project_escrow_transactions'), ('project_escrow_transaction_allocations')
)
select e.table_name,
       case when c.oid is not null and c.relkind in ('r', 'p') then 'PASS' else 'FAIL' end as result,
       case when c.oid is null then 'missing relation'
            else pg_catalog.format('%I.%I (relkind=%s)', n.nspname, c.relname, c.relkind) end as actual
  from expected e
  left join pg_catalog.pg_namespace n on n.nspname = 'public'
  left join pg_catalog.pg_class c on c.relnamespace = n.oid and c.relname = e.table_name
 order by e.table_name;

-- POST 2. Expected columns, PostgreSQL types and NOT NULL properties, derived
-- directly from the four CREATE TABLE statements in the migration.
with expected(table_name, column_name, data_type, is_not_null) as (
  values
    ('project_escrows','id','uuid',true),
    ('project_escrows','project_id','uuid',true),
    ('project_escrows','client_id','uuid',true),
    ('project_escrows','freelancer_id','uuid',true),
    ('project_escrows','client_wallet_address','text',true),
    ('project_escrows','freelancer_wallet_address','text',true),
    ('project_escrows','network','text',true),
    ('project_escrows','program_id','text',true),
    ('project_escrows','escrow_address','text',true),
    ('project_escrows','lifecycle_status','text',true),
    ('project_escrows','total_allocated_lamports','numeric',true),
    ('project_escrows','total_deposited_lamports','numeric',true),
    ('project_escrows','total_released_lamports','numeric',true),
    ('project_escrows','total_refunded_lamports','numeric',true),
    ('project_escrows','created_at','timestamp with time zone',true),
    ('project_escrows','updated_at','timestamp with time zone',true),
    ('project_escrow_milestones','id','uuid',true),
    ('project_escrow_milestones','escrow_id','uuid',true),
    ('project_escrow_milestones','project_id','uuid',true),
    ('project_escrow_milestones','milestone_id','uuid',true),
    ('project_escrow_milestones','onchain_index','smallint',true),
    ('project_escrow_milestones','allocated_lamports','numeric',true),
    ('project_escrow_milestones','funded_lamports','numeric',true),
    ('project_escrow_milestones','released_lamports','numeric',true),
    ('project_escrow_milestones','refunded_lamports','numeric',true),
    ('project_escrow_milestones','payment_status','text',true),
    ('project_escrow_milestones','created_at','timestamp with time zone',true),
    ('project_escrow_milestones','updated_at','timestamp with time zone',true),
    ('project_escrow_transactions','id','uuid',true),
    ('project_escrow_transactions','escrow_id','uuid',true),
    ('project_escrow_transactions','project_id','uuid',true),
    ('project_escrow_transactions','transaction_signature','text',true),
    ('project_escrow_transactions','transaction_type','text',true),
    ('project_escrow_transactions','amount_lamports','numeric',true),
    ('project_escrow_transactions','milestone_index','smallint',false),
    ('project_escrow_transactions','confirmation_status','text',true),
    ('project_escrow_transactions','idempotency_key','text',true),
    ('project_escrow_transactions','finalized_at','timestamp with time zone',false),
    ('project_escrow_transactions','created_at','timestamp with time zone',true),
    ('project_escrow_transactions','updated_at','timestamp with time zone',true),
    ('project_escrow_transaction_allocations','transaction_id','uuid',true),
    ('project_escrow_transaction_allocations','escrow_id','uuid',true),
    ('project_escrow_transaction_allocations','escrow_milestone_id','uuid',true),
    ('project_escrow_transaction_allocations','amount_lamports','numeric',true),
    ('project_escrow_transaction_allocations','created_at','timestamp with time zone',true)
)
select e.table_name,
       e.column_name,
       case when c.oid is not null
                  and a.attname is not null
                  and pg_catalog.format_type(a.atttypid, a.atttypmod) = e.data_type
                  and a.attnotnull = e.is_not_null
            then 'PASS' else 'FAIL' end as result,
       e.data_type as expected_type,
       e.is_not_null as expected_not_null,
       case when c.oid is null then 'table missing'
            when a.attname is null then 'column missing'
            else pg_catalog.format('%s, not_null=%s',
                                   pg_catalog.format_type(a.atttypid, a.atttypmod), a.attnotnull) end as actual
  from expected e
  left join pg_catalog.pg_namespace n on n.nspname = 'public'
  left join pg_catalog.pg_class c on c.relnamespace = n.oid and c.relname = e.table_name
  left join pg_catalog.pg_attribute a on a.attrelid = c.oid
       and a.attname = e.column_name and a.attnum > 0 and not a.attisdropped
 order by e.table_name, e.column_name;

-- POST 3. Every constraint declared or generated by the migration. convalidated
-- must be true. Definitions are returned for manual semantic review.
with expected_names(table_name, constraint_name) as (
  values
    ('project_milestones','project_milestones_id_project_unique'),
    ('project_escrows','project_escrows_pkey'),
    ('project_escrows','project_escrows_project_id_key'),
    ('project_escrows','project_escrows_project_id_fkey'),
    ('project_escrows','project_escrows_client_id_fkey'),
    ('project_escrows','project_escrows_freelancer_id_fkey'),
    ('project_escrows','project_escrows_client_wallet_address_check'),
    ('project_escrows','project_escrows_freelancer_wallet_address_check'),
    ('project_escrows','project_escrows_network_check'),
    ('project_escrows','project_escrows_program_id_check'),
    ('project_escrows','project_escrows_escrow_address_check'),
    ('project_escrows','project_escrows_lifecycle_status_check'),
    ('project_escrows','project_escrows_total_allocated_lamports_check'),
    ('project_escrows','project_escrows_total_deposited_lamports_check'),
    ('project_escrows','project_escrows_total_released_lamports_check'),
    ('project_escrows','project_escrows_total_refunded_lamports_check'),
    ('project_escrows','project_escrows_distinct_participants'),
    ('project_escrows','project_escrows_wallets_distinct'),
    ('project_escrows','project_escrows_address_unique'),
    ('project_escrows','project_escrows_id_project_unique'),
    ('project_escrows','project_escrows_accounting_bounds'),
    ('project_escrow_milestones','project_escrow_milestones_pkey'),
    ('project_escrow_milestones','project_escrow_milestones_onchain_index_check'),
    ('project_escrow_milestones','project_escrow_milestones_allocated_lamports_check'),
    ('project_escrow_milestones','project_escrow_milestones_funded_lamports_check'),
    ('project_escrow_milestones','project_escrow_milestones_released_lamports_check'),
    ('project_escrow_milestones','project_escrow_milestones_refunded_lamports_check'),
    ('project_escrow_milestones','project_escrow_milestones_payment_status_check'),
    ('project_escrow_milestones','project_escrow_milestones_escrow_project_fk'),
    ('project_escrow_milestones','project_escrow_milestones_source_project_fk'),
    ('project_escrow_milestones','project_escrow_milestones_one_per_source'),
    ('project_escrow_milestones','project_escrow_milestones_index_unique'),
    ('project_escrow_milestones','project_escrow_milestones_id_escrow_unique'),
    ('project_escrow_milestones','project_escrow_milestones_accounting_bounds'),
    ('project_escrow_transactions','project_escrow_transactions_pkey'),
    ('project_escrow_transactions','project_escrow_transactions_escrow_id_fkey'),
    ('project_escrow_transactions','project_escrow_transactions_project_id_fkey'),
    ('project_escrow_transactions','project_escrow_transactions_transaction_signature_check'),
    ('project_escrow_transactions','project_escrow_transactions_transaction_type_check'),
    ('project_escrow_transactions','project_escrow_transactions_amount_lamports_check'),
    ('project_escrow_transactions','project_escrow_transactions_milestone_index_check'),
    ('project_escrow_transactions','project_escrow_transactions_confirmation_status_check'),
    ('project_escrow_transactions','project_escrow_transactions_idempotency_key_check'),
    ('project_escrow_transactions','project_escrow_transactions_escrow_project_fk'),
    ('project_escrow_transactions','project_escrow_transactions_id_escrow_unique'),
    ('project_escrow_transactions','project_escrow_transactions_signature_unique'),
    ('project_escrow_transactions','project_escrow_transactions_idempotency_unique'),
    ('project_escrow_transactions','project_escrow_transactions_finalized_at_check'),
    ('project_escrow_transactions','project_escrow_transactions_milestone_type_check'),
    ('project_escrow_transaction_allocations','project_escrow_transaction_allocations_pkey'),
    ('project_escrow_transaction_allocations','project_escrow_transaction_allocations_amount_lamports_check'),
    ('project_escrow_transaction_allocations','project_escrow_tx_allocations_transaction_fk'),
    ('project_escrow_transaction_allocations','project_escrow_tx_allocations_milestone_fk')
), expected as (
  select table_name, constraint_name,
         case when constraint_name like '%_pkey' then 'p'
              when constraint_name like '%_fkey' or constraint_name like '%_fk' then 'f'
              when constraint_name like '%_unique' or constraint_name like '%_key' then 'u'
              else 'c' end as expected_type
    from expected_names
)
select e.table_name,
       e.constraint_name,
       case when con.oid is not null and con.contype=e.expected_type and con.convalidated
            then 'PASS' else 'FAIL' end as result,
       e.expected_type,
       con.contype as actual_type,
       con.convalidated as validated,
       pg_catalog.pg_get_constraintdef(con.oid, true) as actual_definition
  from expected e
  left join pg_catalog.pg_namespace n on n.nspname = 'public'
  left join pg_catalog.pg_class c on c.relnamespace = n.oid and c.relname = e.table_name
  left join pg_catalog.pg_constraint con on con.conrelid = c.oid and con.conname = e.constraint_name
 order by e.table_name, e.constraint_name;

-- POST 4. Expected indexes. This includes constraint-backed primary/unique
-- indexes and all six standalone indexes declared by the migration.
with expected(table_name, index_name, must_be_unique, must_be_partial) as (
  values
    ('project_milestones','project_milestones_id_project_unique',true,false),
    ('project_escrows','project_escrows_pkey',true,false),
    ('project_escrows','project_escrows_project_id_key',true,false),
    ('project_escrows','project_escrows_address_unique',true,false),
    ('project_escrows','project_escrows_id_project_unique',true,false),
    ('project_escrows','project_escrows_client_idx',false,false),
    ('project_escrows','project_escrows_freelancer_idx',false,false),
    ('project_escrow_milestones','project_escrow_milestones_pkey',true,false),
    ('project_escrow_milestones','project_escrow_milestones_one_per_source',true,false),
    ('project_escrow_milestones','project_escrow_milestones_index_unique',true,false),
    ('project_escrow_milestones','project_escrow_milestones_id_escrow_unique',true,false),
    ('project_escrow_milestones','project_escrow_milestones_escrow_idx',false,false),
    ('project_escrow_transactions','project_escrow_transactions_pkey',true,false),
    ('project_escrow_transactions','project_escrow_transactions_id_escrow_unique',true,false),
    ('project_escrow_transactions','project_escrow_transactions_signature_unique',true,false),
    ('project_escrow_transactions','project_escrow_transactions_idempotency_unique',true,false),
    ('project_escrow_transactions','project_escrow_transactions_one_initialization_idx',true,true),
    ('project_escrow_transactions','project_escrow_transactions_project_recent_idx',false,false),
    ('project_escrow_transactions','project_escrow_transactions_escrow_status_idx',false,false),
    ('project_escrow_transaction_allocations','project_escrow_transaction_allocations_pkey',true,false)
)
select e.table_name,
       e.index_name,
       case when i.indexrelid is not null and i.indisvalid and i.indisready
                  and i.indisunique = e.must_be_unique
                  and (i.indpred is not null) = e.must_be_partial
            then 'PASS' else 'FAIL' end as result,
       i.indisvalid as valid,
       i.indisready as ready,
       i.indisunique as is_unique,
       (i.indpred is not null) as is_partial,
       pg_catalog.pg_get_indexdef(i.indexrelid) as actual_definition
  from expected e
  left join pg_catalog.pg_namespace n on n.nspname = 'public'
  left join pg_catalog.pg_class t on t.relnamespace = n.oid and t.relname = e.table_name
  left join pg_catalog.pg_class idx on idx.relnamespace = n.oid and idx.relname = e.index_name and idx.relkind = 'i'
  left join pg_catalog.pg_index i on i.indexrelid = idx.oid and i.indrelid = t.oid
 order by e.table_name, e.index_name;

-- POST 5. Expected triggers, owning relation, function binding, enabled state,
-- and PostgreSQL tgtype bits (ROW=1, BEFORE=2, INSERT=4, DELETE=8, UPDATE=16).
with expected(table_name, trigger_name, function_name, expected_tgtype) as (
  values
    ('project_escrows','project_escrows_validate_identity','validate_project_escrow_identity',23),
    ('project_escrow_transactions','project_escrow_transactions_guard_state','guard_project_escrow_transaction',23),
    ('project_escrow_transaction_allocations','project_escrow_transaction_allocations_guard','guard_project_escrow_transaction_allocation',31),
    ('project_escrow_transactions','project_escrow_transactions_apply_finalized','apply_finalized_project_escrow_transaction',21),
    ('project_escrows','project_escrows_set_updated_at','set_project_updated_at',19),
    ('project_escrow_milestones','project_escrow_milestones_set_updated_at','set_project_updated_at',19),
    ('project_escrow_transactions','project_escrow_transactions_set_updated_at','set_project_updated_at',19),
    ('project_milestones','project_milestones_enforce_32','enforce_new_project_milestone_limit',23),
    ('project_milestones','project_milestones_guard_escrow','guard_escrowed_project_milestone',31),
    ('project_milestones','project_milestones_validate','validate_project_milestone',23)
)
select e.table_name,
       e.trigger_name,
       e.function_name,
       case when t.oid is not null and p.proname = e.function_name and t.tgenabled = 'O'
                  and t.tgtype = e.expected_tgtype
            then 'PASS' else 'FAIL' end as result,
       e.expected_tgtype,
       t.tgtype as actual_tgtype,
       case when t.oid is null then 'trigger missing or attached to wrong table'
            when p.proname is distinct from e.function_name then 'trigger function mismatch'
            else pg_catalog.pg_get_triggerdef(t.oid, true) end as actual
  from expected e
  left join pg_catalog.pg_namespace n on n.nspname = 'public'
  left join pg_catalog.pg_class c on c.relnamespace = n.oid and c.relname = e.table_name
  left join pg_catalog.pg_trigger t on t.tgrelid = c.oid and t.tgname = e.trigger_name and not t.tgisinternal
  left join pg_catalog.pg_proc p on p.oid = t.tgfoid
 order by e.table_name, e.trigger_name;

-- POST 6. Expected trigger functions. Six are created by this migration;
-- set_project_updated_at and validate_project_milestone are pre-existing dependencies.
with expected(function_name, created_by_migration) as (
  values
    ('validate_project_escrow_identity',true),
    ('guard_project_escrow_transaction',true),
    ('guard_project_escrow_transaction_allocation',true),
    ('apply_finalized_project_escrow_transaction',true),
    ('enforce_new_project_milestone_limit',true),
    ('guard_escrowed_project_milestone',true),
    ('set_project_updated_at',false),
    ('validate_project_milestone',false)
)
select e.function_name,
       case when count(p.oid) > 0
                  and (not e.created_by_migration or bool_and(p.prorettype = 'trigger'::regtype and p.pronargs = 0))
            then 'PASS' else 'FAIL' end as result,
       count(p.oid) as matching_overloads,
       coalesce(string_agg(p.oid::regprocedure::text, ', ' order by p.oid::regprocedure::text), 'missing') as actual_signatures
  from expected e
  left join pg_catalog.pg_namespace n on n.nspname = 'public'
  left join pg_catalog.pg_proc p on p.pronamespace = n.oid and p.proname = e.function_name
 group by e.function_name, e.created_by_migration
 order by e.function_name;

-- POST 7. Expected RLS-enabled flags on the four new relations.
with expected(table_name) as (
  values ('project_escrows'), ('project_escrow_milestones'),
         ('project_escrow_transactions'), ('project_escrow_transaction_allocations')
)
select e.table_name,
       case when c.oid is not null and c.relrowsecurity then 'PASS' else 'FAIL' end as result,
       c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as force_rls
  from expected e
  left join pg_catalog.pg_namespace n on n.nspname = 'public'
  left join pg_catalog.pg_class c on c.relnamespace = n.oid and c.relname = e.table_name
 order by e.table_name;

-- POST 8. Verify each expected policy's exact configuration and report the
-- deployed expression. Structural substring matches are not semantic proof.
-- Operator sign-off is intentionally false by default. After manually
-- confirming every complete deployed USING expression against the migration,
-- an operator may change only this read-only CTE value to true. Until then,
-- structurally valid policies return REVIEW REQUIRED; invalid checks FAIL.
with expected(table_name, policy_name, expected_logic) as (
  values
    ('project_escrows','Escrow participants read their escrow',
     'Client: client_id matches auth.uid and a confirmed Client profile. Freelancer: freelancer_id matches auth.uid, a confirmed Freelancer profile, and a matching project/client/Freelancer membership. Membership status is intentionally not restricted, preserving historical access.'),
    ('project_escrow_milestones','Escrow participants read escrow milestones',
     'A matching parent project_escrows row is visible under the participant policy, using parent id = this row escrow_id.'),
    ('project_escrow_transactions','Escrow participants read escrow transactions',
     'A matching parent project_escrows row is visible under the participant policy, using parent id = this row escrow_id.'),
    ('project_escrow_transaction_allocations','Escrow participants read transaction allocations',
     'A matching parent project_escrows row is visible under the participant policy, using parent id = this row escrow_id; the validated composite FK links (transaction_id, escrow_id) to the parent transaction, whose validated composite FK links to the same escrow.')
), operator_review as (
  select false::boolean as complete_deployed_using_expressions_confirmed
), actual as (
  select e.table_name, e.policy_name, e.expected_logic,
         p.policyname, p.cmd, p.permissive, p.roles, p.qual, p.with_check
    from expected e
    left join pg_catalog.pg_policies p on p.schemaname='public'
         and p.tablename=e.table_name and p.policyname=e.policy_name
), allocation_fks as (
  select
    exists (select 1 from pg_catalog.pg_constraint c
             where c.conrelid=pg_catalog.to_regclass('public.project_escrow_transaction_allocations')
               and c.conname='project_escrow_tx_allocations_transaction_fk'
               and c.contype='f' and c.convalidated
               and pg_catalog.pg_get_constraintdef(c.oid,true) ilike '%(transaction_id, escrow_id)%project_escrow_transactions(id, escrow_id)%') as allocation_to_transaction_ok,
    exists (select 1 from pg_catalog.pg_constraint c
             where c.conrelid=pg_catalog.to_regclass('public.project_escrow_transactions')
               and c.conname='project_escrow_transactions_escrow_project_fk'
               and c.contype='f' and c.convalidated
               and pg_catalog.pg_get_constraintdef(c.oid,true) ilike '%(escrow_id, project_id)%project_escrows(id, project_id)%') as transaction_to_escrow_ok
), policy_inventory as (
  select e.table_name,
         count(p.policyname) filter (where p.cmd in ('INSERT','UPDATE','DELETE','ALL')) as write_policy_count,
         count(p.policyname) filter (where p.cmd in ('SELECT','ALL') and p.permissive='PERMISSIVE'
                                      and p.policyname<>e.policy_name) as extra_permissive_read_count
    from expected e
    left join pg_catalog.pg_policies p on p.schemaname='public' and p.tablename=e.table_name
   group by e.table_name
), evaluation as (
  select a.*,
         pi.write_policy_count,
         pi.extra_permissive_read_count,
         fks.allocation_to_transaction_ok,
         fks.transaction_to_escrow_ok,
         operator_review.complete_deployed_using_expressions_confirmed,
         (a.policyname is not null
          and a.cmd='SELECT'
          and a.permissive='PERMISSIVE'
          and a.roles=array['authenticated']::name[]
          and a.with_check is null) as configuration_ok,
         case
           when a.table_name='project_escrows'
            and a.qual ilike '%client_id%'
            and a.qual ilike '%auth.uid%'
            and a.qual ilike '%role_confirmed%'
            and a.qual ilike '%client%'
            and a.qual ilike '%freelancer_id%'
            and a.qual ilike '%freelancer%'
            and a.qual ilike '%project_memberships%'
            and a.qual ilike '%m.project_id%'
            and a.qual ilike '%m.client_id%'
            and a.qual ilike '%m.freelancer_id%' then true
           when a.table_name in ('project_escrow_milestones','project_escrow_transactions')
            and a.qual ilike '%project_escrows%'
            and a.qual ilike '%e.id%'
            and a.qual ilike '%escrow_id%' then true
           when a.table_name='project_escrow_transaction_allocations'
            and a.qual ilike '%project_escrows%'
            and a.qual ilike '%e.id%'
            and a.qual ilike '%escrow_id%'
            and fks.allocation_to_transaction_ok
            and fks.transaction_to_escrow_ok then true
           else false
         end as structure_ok
    from actual a
   cross join allocation_fks fks
   cross join policy_inventory pi
   cross join operator_review
   where pi.table_name=a.table_name
)
select e.table_name,
       e.policy_name,
       case when e.configuration_ok then 'PASS' else 'FAIL' end as policy_configuration_result,
       case when e.structure_ok then 'REVIEW REQUIRED' else 'FAIL' end as expression_structure_result,
       case when e.configuration_ok is not true or e.structure_ok is not true
                  or e.write_policy_count<>0 or e.extra_permissive_read_count<>0 then 'FAIL'
            when e.complete_deployed_using_expressions_confirmed then 'PASS'
            else 'REVIEW REQUIRED' end as expression_semantic_verification_result,
       case when e.configuration_ok is not true or e.structure_ok is not true
                  or e.write_policy_count<>0 or e.extra_permissive_read_count<>0 then 'FAIL'
            when e.complete_deployed_using_expressions_confirmed then 'PASS'
            else 'REVIEW REQUIRED' end as overall_result,
       e.permissive,
       e.roles,
       e.cmd,
       e.with_check,
       e.expected_logic,
       e.qual as actual_using_expression,
       e.write_policy_count as unexpected_write_policy_count,
       e.extra_permissive_read_count,
       e.complete_deployed_using_expressions_confirmed as operator_manual_signoff,
       case when e.table_name='project_escrow_transaction_allocations'
            then pg_catalog.pg_get_constraintdef((select c.oid from pg_catalog.pg_constraint c
              where c.conrelid=pg_catalog.to_regclass('public.project_escrow_transaction_allocations')
                and c.conname='project_escrow_tx_allocations_transaction_fk'),true) end as allocation_parent_transaction_fk,
       case when e.table_name='project_escrow_transaction_allocations'
            then pg_catalog.pg_get_constraintdef((select c.oid from pg_catalog.pg_constraint c
              where c.conrelid=pg_catalog.to_regclass('public.project_escrow_transactions')
                and c.conname='project_escrow_transactions_escrow_project_fk'),true) end as transaction_parent_escrow_fk
  from evaluation e
 order by e.table_name;

-- POST 8a. Every expected table receives a row, including when it has no
-- policies. Any INSERT/UPDATE/DELETE/ALL policy fails; any additional
-- permissive SELECT/ALL policy fails because it can broaden access. Extra
-- restrictive SELECT policies are reported for operator review.
with expected(table_name, expected_policy_name) as (
  values
    ('project_escrows','Escrow participants read their escrow'),
    ('project_escrow_milestones','Escrow participants read escrow milestones'),
    ('project_escrow_transactions','Escrow participants read escrow transactions'),
    ('project_escrow_transaction_allocations','Escrow participants read transaction allocations')
), policy_counts as (
  select e.table_name, e.expected_policy_name,
         count(p.policyname) filter (where p.cmd in ('INSERT','UPDATE','DELETE','ALL')) as unexpected_write_count,
         count(p.policyname) filter (
           where p.cmd in ('SELECT','ALL') and p.permissive='PERMISSIVE'
             and p.policyname<>e.expected_policy_name
         ) as extra_permissive_read_count,
         count(p.policyname) filter (
           where p.cmd='SELECT' and p.permissive='RESTRICTIVE'
             and p.policyname<>e.expected_policy_name
         ) as extra_restrictive_read_count,
         coalesce(string_agg(p.policyname, ', ' order by p.policyname) filter (
           where p.cmd in ('INSERT','UPDATE','DELETE','ALL')
              or (p.cmd in ('SELECT','ALL') and p.permissive='PERMISSIVE' and p.policyname<>e.expected_policy_name)
              or (p.cmd='SELECT' and p.permissive='RESTRICTIVE' and p.policyname<>e.expected_policy_name)
         ), 'none') as unexpected_policy_names
    from expected e
    left join pg_catalog.pg_policies p on p.schemaname='public' and p.tablename=e.table_name
   group by e.table_name, e.expected_policy_name
)
select table_name,
       case when unexpected_write_count=0 then 'PASS' else 'FAIL' end as no_unexpected_write_policy_result,
       case when extra_permissive_read_count=0 then 'PASS' else 'FAIL' end as no_extra_permissive_policy_result,
       case when extra_restrictive_read_count=0 then 'PASS' else 'WARNING' end as no_extra_restrictive_policy_result,
       unexpected_write_count,
       extra_permissive_read_count,
       extra_restrictive_read_count,
       unexpected_policy_names
  from policy_counts
 order by table_name;

-- POST 9. Human-readable definitions for the expected triggers and policies.
-- These rows supplement, but do not replace, the PASS/FAIL checks above.
select c.relname as table_name, t.tgname as trigger_name,
       t.tgenabled as enabled_state, p.oid::regprocedure as trigger_function,
       owner_role.rolname as function_owner, p.prosecdef as security_definer,
       p.proconfig as function_settings, pg_catalog.pg_get_triggerdef(t.oid, true) as definition,
       pg_catalog.pg_get_functiondef(p.oid) as function_definition
  from pg_catalog.pg_trigger t
  join pg_catalog.pg_class c on c.oid = t.tgrelid
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  join pg_catalog.pg_proc p on p.oid = t.tgfoid
  join pg_catalog.pg_roles owner_role on owner_role.oid = p.proowner
 where n.nspname = 'public' and not t.tgisinternal
   and t.tgname in ('project_escrows_validate_identity','project_escrow_transactions_guard_state',
     'project_escrow_transaction_allocations_guard','project_escrow_transactions_apply_finalized',
     'project_escrows_set_updated_at','project_escrow_milestones_set_updated_at',
     'project_escrow_transactions_set_updated_at','project_milestones_enforce_32',
     'project_milestones_guard_escrow','project_milestones_validate')
 order by c.relname, t.tgname;

select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
  from pg_catalog.pg_policies
 where schemaname = 'public'
   and tablename in ('project_escrows', 'project_escrow_milestones',
                     'project_escrow_transactions', 'project_escrow_transaction_allocations')
 order by tablename, policyname;

-- POST 10. Project creation RPC verification. Returns nine explicit PASS/FAIL
-- rows even when the expected signature is missing. An overload with another
-- signature does not satisfy the exact seven-argument contract.
with expected as (
  select 'public.create_project_with_milestones(text,text,numeric,date,text[],text,jsonb)'::text as signature,
         pg_catalog.to_regprocedure('public.create_project_with_milestones(text,text,numeric,date,text[],text,jsonb)') as function_oid
), rpc as (
  select e.signature,
         p.oid,
         p.pronargs,
         p.prorettype,
         p.prosecdef,
         p.proconfig,
         p.proacl,
         p.proowner,
         owner_role.rolname as owner,
         coalesce((select string_agg(q.oid::regprocedure::text, ', ' order by q.oid::regprocedure::text)
                     from pg_catalog.pg_proc q join pg_catalog.pg_namespace qn on qn.oid=q.pronamespace
                    where qn.nspname='public' and q.proname='create_project_with_milestones'), 'none') as same_name_signatures
    from expected e
    left join pg_catalog.pg_proc p on p.oid = e.function_oid
    left join pg_catalog.pg_roles owner_role on owner_role.oid = p.proowner
), rpc_acl as (
  select a.grantee, a.privilege_type, a.is_grantable
    from rpc r
    cross join lateral pg_catalog.aclexplode(
      coalesce(r.proacl, pg_catalog.acldefault('f', r.proowner))
    ) a
   where r.oid is not null
)
select check_name,
       case when ok then 'PASS' else 'FAIL' end as result,
       expected_value,
       actual_value,
       r.same_name_signatures
  from rpc r
  cross join lateral (values
    ('exact seven-argument signature', r.oid is not null and r.pronargs = 7,
      r.signature, coalesce(r.oid::regprocedure::text, 'missing')),
    ('UUID return type', r.oid is not null and r.prorettype = 'uuid'::regtype,
      'uuid', coalesce(pg_catalog.pg_get_function_result(r.oid), 'missing')),
    ('postgres owner', r.oid is not null and r.owner = 'postgres',
      'postgres', coalesce(r.owner, 'missing')),
    ('SECURITY DEFINER', r.oid is not null and r.prosecdef,
      'true', coalesce(r.prosecdef::text, 'missing')),
    ('empty search_path', r.oid is not null and coalesce(r.proconfig, array[]::text[]) @> array['search_path=""']::text[],
      'search_path=""', coalesce(r.proconfig::text, 'missing')),
    ('authenticated EXECUTE grant', r.oid is not null and exists (
       select 1 from rpc_acl a
        where a.grantee = (select oid from pg_catalog.pg_roles where rolname='authenticated')
          and a.privilege_type='EXECUTE' and not a.is_grantable),
      'direct EXECUTE', case when r.oid is null then 'missing' else 'inspect ACL row' end),
    ('service_role EXECUTE grant', r.oid is not null and exists (
       select 1 from rpc_acl a
        where a.grantee = (select oid from pg_catalog.pg_roles where rolname='service_role')
          and a.privilege_type='EXECUTE' and not a.is_grantable),
      'direct EXECUTE', case when r.oid is null then 'missing' else 'inspect ACL row' end),
    ('no PUBLIC EXECUTE grant', r.oid is not null and not exists (
       select 1 from rpc_acl a
        where a.grantee = 0 and a.privilege_type='EXECUTE'),
      'no PUBLIC EXECUTE', case when r.oid is null then 'missing' else 'inspect ACL row' end),
    ('no anon EXECUTE grant', r.oid is not null and not exists (
       select 1 from rpc_acl a
        where a.grantee = (select oid from pg_catalog.pg_roles where rolname='anon')
          and a.privilege_type='EXECUTE'),
      'no anon EXECUTE', case when r.oid is null then 'missing' else 'inspect ACL row' end)
  ) checks(check_name, ok, expected_value, actual_value)
 order by check_name;

-- POST 11. Trigger helper security-definer, fixed-search-path and execute ACL
-- requirements. Every expected name receives one row. Duplicate overloads
-- fail the exact-count check; all matching definitions remain visible for
-- manual body review. A matching name never proves the body is correct.
with expected(function_name) as (
  values ('validate_project_escrow_identity'), ('guard_project_escrow_transaction'),
         ('guard_project_escrow_transaction_allocation'), ('apply_finalized_project_escrow_transaction'),
         ('enforce_new_project_milestone_limit'), ('guard_escrowed_project_milestone')
), function_inventory as (
  select e.function_name,
         count(p.oid) as function_count,
         coalesce(string_agg(p.oid::regprocedure::text, ', ' order by p.oid::regprocedure::text), 'missing') as actual_signatures,
         string_agg(pg_catalog.pg_get_functiondef(p.oid), E'\n--- overload ---\n'
                    order by p.oid::regprocedure::text) as actual_definitions
    from expected e
    left join pg_catalog.pg_namespace n on n.nspname='public'
    left join pg_catalog.pg_proc p on p.pronamespace=n.oid and p.proname=e.function_name
   group by e.function_name
), function_state as (
  select i.function_name, i.function_count, i.actual_signatures, i.actual_definitions,
         p.oid, p.prosecdef, p.proconfig, p.proacl, p.proowner,
         owner_role.rolname as owner, p.pronargs, p.prorettype,
         pg_catalog.pg_get_functiondef(p.oid) as definition
    from function_inventory i
    left join pg_catalog.pg_namespace n on n.nspname='public'
    left join pg_catalog.pg_proc p on p.pronamespace=n.oid and p.proname=i.function_name
         and i.function_count=1
    left join pg_catalog.pg_roles owner_role on owner_role.oid=p.proowner
), function_acl as (
  select s.function_name, a.grantee, a.privilege_type, a.is_grantable, p.proowner
    from function_state s
    join pg_catalog.pg_proc p on p.oid=s.oid
    cross join lateral pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f',p.proowner))) a
)
select s.function_name,
       case when s.function_count=1 and s.oid is not null and s.prosecdef
                  and s.pronargs=0 and s.prorettype='trigger'::regtype
                  and coalesce(s.proconfig,array[]::text[]) @> array['search_path=""']::text[]
                  and not exists (select 1 from function_acl a where a.function_name=s.function_name
                    and a.privilege_type='EXECUTE'
                    and a.grantee<>a.proowner)
            then 'PASS' else 'FAIL' end as result,
       s.function_count,
       s.actual_signatures,
       s.owner,
       s.pronargs as argument_count,
       pg_catalog.format_type(s.prorettype,null) as return_type,
       s.prosecdef as security_definer,
       s.proconfig as function_settings,
       s.proacl as raw_acl,
       s.definition as unique_function_definition,
       s.actual_definitions
  from function_state s
 order by s.function_name;

select p.oid::regprocedure as function_signature,
       case when acl.grantee = 0 then 'PUBLIC' else grantee.rolname end as grantee,
       acl.privilege_type, acl.is_grantable, grantor.rolname as grantor
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  cross join lateral pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))) acl
  left join pg_catalog.pg_roles grantee on grantee.oid = acl.grantee
  left join pg_catalog.pg_roles grantor on grantor.oid = acl.grantor
 where n.nspname = 'public'
   and p.oid = pg_catalog.to_regprocedure('public.create_project_with_milestones(text,text,numeric,date,text[],text,jsonb)')
 order by grantee, acl.privilege_type;

-- POST 12. Effective service_role privileges. The first result reports every
-- table; the second reports every column, including expected denied columns.
with expected(table_name, allow_select, allow_table_insert, allow_table_update,
               allow_table_delete, allow_truncate, allow_references, allow_trigger) as (
  values ('project_escrows',true,false,false,false,false,false,false),
         ('project_escrow_milestones',true,false,false,false,false,false,false),
         ('project_escrow_transactions',true,false,false,false,false,false,false),
         ('project_escrow_transaction_allocations',true,false,false,true,false,false,false)
)
select e.table_name,
       case when c.oid is not null
                  and pg_catalog.has_table_privilege('service_role', c.oid, 'SELECT')=e.allow_select
                  and pg_catalog.has_table_privilege('service_role', c.oid, 'INSERT')=e.allow_table_insert
                  and pg_catalog.has_table_privilege('service_role', c.oid, 'UPDATE')=e.allow_table_update
                  and pg_catalog.has_table_privilege('service_role', c.oid, 'DELETE')=e.allow_table_delete
                  and pg_catalog.has_table_privilege('service_role', c.oid, 'TRUNCATE')=e.allow_truncate
                  and pg_catalog.has_table_privilege('service_role', c.oid, 'REFERENCES')=e.allow_references
                  and pg_catalog.has_table_privilege('service_role', c.oid, 'TRIGGER')=e.allow_trigger
            then 'PASS' else 'FAIL' end as result,
       e.allow_select as expected_select,
       e.allow_table_insert as expected_table_insert,
       e.allow_table_update as expected_table_update,
       e.allow_table_delete as expected_table_delete,
       e.allow_truncate as expected_truncate,
       e.allow_references as expected_references,
       e.allow_trigger as expected_trigger,
       pg_catalog.has_table_privilege('service_role', c.oid, 'SELECT') as can_select,
       pg_catalog.has_table_privilege('service_role', c.oid, 'INSERT') as can_table_insert,
       pg_catalog.has_table_privilege('service_role', c.oid, 'UPDATE') as can_table_update,
       pg_catalog.has_table_privilege('service_role', c.oid, 'DELETE') as can_table_delete,
       pg_catalog.has_table_privilege('service_role', c.oid, 'TRUNCATE') as can_truncate,
       pg_catalog.has_table_privilege('service_role', c.oid, 'REFERENCES') as can_references,
       pg_catalog.has_table_privilege('service_role', c.oid, 'TRIGGER') as can_trigger
  from expected e
  left join pg_catalog.pg_namespace n on n.nspname='public'
  left join pg_catalog.pg_class c on c.relnamespace=n.oid and c.relname=e.table_name
 order by e.table_name;

with allowed(table_name, column_name, privilege_type) as (
  values
    ('project_escrows','project_id','INSERT'),('project_escrows','client_id','INSERT'),
    ('project_escrows','freelancer_id','INSERT'),('project_escrows','client_wallet_address','INSERT'),
    ('project_escrows','freelancer_wallet_address','INSERT'),('project_escrows','escrow_address','INSERT'),
    ('project_escrows','total_allocated_lamports','INSERT'),
    ('project_escrow_milestones','escrow_id','INSERT'),('project_escrow_milestones','project_id','INSERT'),
    ('project_escrow_milestones','milestone_id','INSERT'),('project_escrow_milestones','onchain_index','INSERT'),
    ('project_escrow_milestones','allocated_lamports','INSERT'),
    ('project_escrow_transactions','escrow_id','INSERT'),('project_escrow_transactions','project_id','INSERT'),
    ('project_escrow_transactions','transaction_signature','INSERT'),('project_escrow_transactions','transaction_type','INSERT'),
    ('project_escrow_transactions','amount_lamports','INSERT'),('project_escrow_transactions','milestone_index','INSERT'),
    ('project_escrow_transactions','idempotency_key','INSERT'),
    ('project_escrow_transactions','confirmation_status','UPDATE'),
    ('project_escrow_transaction_allocations','transaction_id','INSERT'),
    ('project_escrow_transaction_allocations','escrow_id','INSERT'),
    ('project_escrow_transaction_allocations','escrow_milestone_id','INSERT'),
    ('project_escrow_transaction_allocations','amount_lamports','INSERT'),
    ('project_escrow_transaction_allocations','amount_lamports','UPDATE')
), privileges(privilege_type) as (values ('INSERT'),('UPDATE'))
select c.table_name, c.column_name, p.privilege_type,
       case when pg_catalog.has_column_privilege('service_role', format('public.%I', c.table_name), c.column_name, p.privilege_type)
                  = exists (select 1 from allowed a where a.table_name=c.table_name
                              and a.column_name=c.column_name and a.privilege_type=p.privilege_type)
            then 'PASS' else 'FAIL' end as result,
       exists (select 1 from allowed a where a.table_name=c.table_name
                 and a.column_name=c.column_name and a.privilege_type=p.privilege_type) as expected_grant,
       pg_catalog.has_column_privilege('service_role', format('public.%I', c.table_name), c.column_name, p.privilege_type) as actual_grant
  from information_schema.columns c
 cross join privileges p
 where c.table_schema='public'
   and c.table_name in ('project_escrows','project_escrow_milestones',
                        'project_escrow_transactions','project_escrow_transaction_allocations')
 order by c.table_name,c.ordinal_position,p.privilege_type;

with expected(role_name) as (values ('service_role'))
select e.role_name,
       case when r.oid is not null and not r.rolsuper and r.rolbypassrls then 'PASS' else 'FAIL' end as result,
       r.rolsuper,
       r.rolbypassrls
  from expected e
  left join pg_catalog.pg_roles r on r.rolname=e.role_name;

-- POST 12a. Effective browser-role permissions and direct PUBLIC ACLs.
-- has_table_privilege/has_any_column_privilege check effective role grants,
-- including inherited grants. PUBLIC is not a role name: inspect its table and
-- column ACL entries directly with aclexplode(), where grantee=0 identifies it.
-- Missing relations retain explicit FAIL rows. Column ACLs support SELECT,
-- INSERT, UPDATE and REFERENCES; DELETE/TRUNCATE/TRIGGER are table-level only.
with expected(table_name, grantee_name, allow_select) as (
  values
    ('project_escrows','authenticated',true),
    ('project_escrow_milestones','authenticated',true),
    ('project_escrow_transactions','authenticated',true),
    ('project_escrow_transaction_allocations','authenticated',true),
    ('project_escrows','anon',false),
    ('project_escrow_milestones','anon',false),
    ('project_escrow_transactions','anon',false),
    ('project_escrow_transaction_allocations','anon',false)
)
select e.table_name,
       e.grantee_name,
       case when c.oid is not null
                  and pg_catalog.has_table_privilege(e.grantee_name,c.oid,'SELECT')=e.allow_select
                  and not pg_catalog.has_table_privilege(e.grantee_name,c.oid,'INSERT')
                  and not pg_catalog.has_table_privilege(e.grantee_name,c.oid,'UPDATE')
                  and not pg_catalog.has_table_privilege(e.grantee_name,c.oid,'DELETE')
                  and not pg_catalog.has_table_privilege(e.grantee_name,c.oid,'TRUNCATE')
                  and not pg_catalog.has_table_privilege(e.grantee_name,c.oid,'REFERENCES')
                  and not pg_catalog.has_table_privilege(e.grantee_name,c.oid,'TRIGGER')
                  and not pg_catalog.has_any_column_privilege(e.grantee_name,c.oid,'INSERT')
                  and not pg_catalog.has_any_column_privilege(e.grantee_name,c.oid,'UPDATE')
                  and (e.allow_select or not pg_catalog.has_any_column_privilege(e.grantee_name,c.oid,'SELECT'))
                  and not pg_catalog.has_any_column_privilege(e.grantee_name,c.oid,'REFERENCES')
            then 'PASS' else 'FAIL' end as result,
       e.allow_select as expected_select,
       pg_catalog.has_table_privilege(e.grantee_name,c.oid,'SELECT') as can_select,
       pg_catalog.has_table_privilege(e.grantee_name,c.oid,'INSERT') as can_insert,
       pg_catalog.has_table_privilege(e.grantee_name,c.oid,'UPDATE') as can_update,
       pg_catalog.has_table_privilege(e.grantee_name,c.oid,'DELETE') as can_delete,
       pg_catalog.has_table_privilege(e.grantee_name,c.oid,'TRUNCATE') as can_truncate,
       pg_catalog.has_any_column_privilege(e.grantee_name,c.oid,'INSERT') as any_column_insert,
       pg_catalog.has_any_column_privilege(e.grantee_name,c.oid,'UPDATE') as any_column_update,
       pg_catalog.has_any_column_privilege(e.grantee_name,c.oid,'SELECT') as any_column_select,
       pg_catalog.has_any_column_privilege(e.grantee_name,c.oid,'REFERENCES') as any_column_references
  from expected e
  left join pg_catalog.pg_namespace n on n.nspname='public'
  left join pg_catalog.pg_class c on c.relnamespace=n.oid and c.relname=e.table_name
 order by e.table_name,e.grantee_name;

with expected_tables(table_name) as (
  values ('project_escrows'), ('project_escrow_milestones'),
         ('project_escrow_transactions'), ('project_escrow_transaction_allocations')
), public_table_acl as (
  select e.table_name,
         coalesce(string_agg(distinct acl.privilege_type, ', ' order by acl.privilege_type), 'none') as public_table_privileges,
         count(acl.privilege_type) as public_table_privilege_count
    from expected_tables e
    left join pg_catalog.pg_namespace n on n.nspname='public'
    left join pg_catalog.pg_class c on c.relnamespace=n.oid and c.relname=e.table_name
    left join lateral pg_catalog.aclexplode(
      coalesce(c.relacl, pg_catalog.acldefault('r', c.relowner))
    ) acl on acl.grantee=0
         and acl.privilege_type in ('SELECT','INSERT','UPDATE','DELETE','REFERENCES','TRUNCATE','TRIGGER')
   group by e.table_name
), public_column_acl as (
  select e.table_name,
         coalesce(string_agg(distinct a.attname || ':' || acl.privilege_type, ', '
                             order by a.attname || ':' || acl.privilege_type), 'none') as public_column_privileges,
         count(acl.privilege_type) as public_column_privilege_count
    from expected_tables e
    left join pg_catalog.pg_namespace n on n.nspname='public'
    left join pg_catalog.pg_class c on c.relnamespace=n.oid and c.relname=e.table_name
    left join pg_catalog.pg_attribute a on a.attrelid=c.oid and a.attnum>0 and not a.attisdropped
    left join lateral pg_catalog.aclexplode(a.attacl) acl on acl.grantee=0
         and acl.privilege_type in ('SELECT','INSERT','UPDATE','REFERENCES')
   group by e.table_name
)
select e.table_name,
       case when c.oid is not null and t.public_table_privilege_count=0
                  and col.public_column_privilege_count=0 then 'PASS' else 'FAIL' end as public_acl_result,
       case when c.oid is null then 'missing relation'
            else pg_catalog.format('%I.%I', n.nspname, c.relname) end as relation,
       t.public_table_privileges,
       t.public_table_privilege_count,
       col.public_column_privileges,
       col.public_column_privilege_count
  from expected_tables e
  left join pg_catalog.pg_namespace n on n.nspname='public'
  left join pg_catalog.pg_class c on c.relnamespace=n.oid and c.relname=e.table_name
  left join public_table_acl t on t.table_name=e.table_name
  left join public_column_acl col on col.table_name=e.table_name
 order by e.table_name;

-- POST 13. Accounting diagnostics. Every check emits one SUMMARY row, followed
-- by zero or more DISCREPANCY rows. PASS means observations exist and there are
-- no discrepancies; WARNING means there are no applicable records to evaluate;
-- FAIL blocks escrow use. Do not treat a warning as PASS.
with
init_tx as (
  select t.id, t.escrow_id, t.project_id
    from public.project_escrow_transactions t
   where t.transaction_type='initialization' and t.confirmation_status='finalized'
), source_ranked as (
  select i.id as transaction_id, i.escrow_id, i.project_id, m.id as milestone_id,
         m.amount * 1000000000::numeric as expected_lamports,
         (row_number() over (partition by i.id order by m.sequence_number) - 1)::integer as expected_index
    from init_tx i join public.project_milestones m on m.project_id=i.project_id
), mapping_mismatch as (
  select s.transaction_id
    from source_ranked s
    left join public.project_escrow_milestones em
      on em.escrow_id=s.escrow_id and em.milestone_id=s.milestone_id
   where em.id is null or em.allocated_lamports is distinct from s.expected_lamports
      or em.onchain_index is distinct from s.expected_index
  union all
  select i.id
    from init_tx i
    join public.project_escrow_milestones em on em.escrow_id=i.escrow_id
    left join public.project_milestones m on m.id=em.milestone_id and m.project_id=i.project_id
   where m.id is null
  union all
  select i.id
    from init_tx i
    join public.project_escrows e on e.id=i.escrow_id
   where exists (select 1 from public.project_escrow_transaction_allocations a where a.transaction_id=i.id)
      or i.project_id is distinct from e.project_id
      or (select count(*) from public.project_milestones m where m.project_id=i.project_id)
         <> (select count(*) from public.project_escrow_milestones em where em.escrow_id=i.escrow_id)
      or coalesce((select sum(em.allocated_lamports) from public.project_escrow_milestones em where em.escrow_id=i.escrow_id),0)
         is distinct from e.total_allocated_lamports
), tx_alloc_totals as (
  select t.id, t.transaction_type, t.confirmation_status, t.amount_lamports, t.milestone_index,
         count(a.transaction_id) as allocation_count,
         coalesce(sum(a.amount_lamports),0) as allocation_total
    from public.project_escrow_transactions t
    left join public.project_escrow_transaction_allocations a on a.transaction_id=t.id
   group by t.id
), tx_mismatch as (
  select x.id
    from tx_alloc_totals x
   where x.allocation_total > x.amount_lamports
      or (x.transaction_type='initialization'
          and (x.allocation_count<>0 or x.amount_lamports<>0))
      or (x.confirmation_status='finalized' and x.transaction_type<>'initialization'
          and x.allocation_total is distinct from x.amount_lamports)
      or (x.confirmation_status='finalized' and x.transaction_type='release' and not exists (
           select 1
             from public.project_escrow_transaction_allocations a
             join public.project_escrow_milestones em on em.id=a.escrow_milestone_id
            where a.transaction_id=x.id
              and em.onchain_index=x.milestone_index
              and a.amount_lamports=em.allocated_lamports
              and em.funded_lamports=em.allocated_lamports
         ))
), pending_required_allocations_missing as (
  select x.id, x.transaction_type
    from tx_alloc_totals x
   where x.confirmation_status in ('submitted','confirmed')
     and x.transaction_type in ('deposit','release','refund')
     and x.allocation_count=0
), pending_initialization_mismatch as (
  select x.id
    from tx_alloc_totals x
   where x.confirmation_status in ('submitted','confirmed')
     and x.transaction_type='initialization'
     and (x.allocation_count<>0 or x.amount_lamports<>0)
), pending_tx as (
  select x.id
    from tx_alloc_totals x
   where x.confirmation_status in ('submitted','confirmed')
     and x.allocation_total > x.amount_lamports
), pending_release_mismatch as (
  select x.id
    from tx_alloc_totals x
   where x.transaction_type='release'
     and x.confirmation_status in ('submitted','confirmed')
     and x.allocation_count > 0
     and not exists (
       select 1
         from public.project_escrow_transaction_allocations a
         join public.project_escrow_milestones em on em.id=a.escrow_milestone_id
        where a.transaction_id=x.id
          and em.onchain_index=x.milestone_index
          and a.amount_lamports=x.amount_lamports
          and a.amount_lamports=em.allocated_lamports
          and em.funded_lamports=em.allocated_lamports
          and x.allocation_count=1
     )
), pending_reservation_observations as (
  select count(*) as observed
    from tx_alloc_totals x
   where x.confirmation_status in ('submitted','confirmed') and x.allocation_count > 0
), deposit_reservations as (
  select em.id, em.allocated_lamports,
         coalesce(sum(a.amount_lamports) filter (
           where t.transaction_type='deposit' and t.confirmation_status in ('submitted','confirmed','finalized')
         ),0) as reserved_deposits,
         coalesce(sum(a.amount_lamports) filter (
           where t.transaction_type in ('release','refund') and t.confirmation_status in ('submitted','confirmed','finalized')
         ),0) as reserved_settlements,
         coalesce(sum(a.amount_lamports) filter (
           where t.transaction_type='deposit' and t.confirmation_status='finalized'
         ),0) as finalized_deposits
    from public.project_escrow_milestones em
    left join public.project_escrow_transaction_allocations a on a.escrow_milestone_id=em.id
    left join public.project_escrow_transactions t on t.id=a.transaction_id
   group by em.id
), reservation_mismatch as (
  select id from deposit_reservations
   where reserved_deposits > allocated_lamports or reserved_settlements > finalized_deposits
), milestone_totals as (
  select em.id, em.funded_lamports, em.released_lamports, em.refunded_lamports,
         em.payment_status, em.allocated_lamports,
         coalesce(sum(a.amount_lamports) filter (where t.transaction_type='deposit' and t.confirmation_status='finalized'),0) as deposits,
         coalesce(sum(a.amount_lamports) filter (where t.transaction_type='release' and t.confirmation_status='finalized'),0) as releases,
         coalesce(sum(a.amount_lamports) filter (where t.transaction_type='refund' and t.confirmation_status='finalized'),0) as refunds
    from public.project_escrow_milestones em
    left join public.project_escrow_transaction_allocations a on a.escrow_milestone_id=em.id
    left join public.project_escrow_transactions t on t.id=a.transaction_id
   group by em.id
), milestone_mismatch as (
  select id from milestone_totals
   where funded_lamports is distinct from deposits
      or released_lamports is distinct from releases
      or refunded_lamports is distinct from refunds
      or payment_status is distinct from case
           when released_lamports > 0 then 'released'
           when refunded_lamports = funded_lamports and funded_lamports > 0 then 'refunded'
           when refunded_lamports > 0 then 'partially_refunded'
           when funded_lamports = 0 then 'pending'
           when funded_lamports = allocated_lamports then 'funded'
           else 'partially_funded'
         end
), escrow_totals as (
  select e.id, e.total_allocated_lamports, e.total_deposited_lamports,
         e.total_released_lamports, e.total_refunded_lamports,
         coalesce(sum(t.amount_lamports) filter (where t.transaction_type='deposit' and t.confirmation_status='finalized'),0) as deposits,
         coalesce(sum(t.amount_lamports) filter (where t.transaction_type='release' and t.confirmation_status='finalized'),0) as releases,
         coalesce(sum(t.amount_lamports) filter (where t.transaction_type='refund' and t.confirmation_status='finalized'),0) as refunds
    from public.project_escrows e
    left join public.project_escrow_transactions t on t.escrow_id=e.id
   group by e.id
), escrow_mismatch as (
  select id from escrow_totals
   where total_deposited_lamports is distinct from deposits
      or total_released_lamports is distinct from releases
      or total_refunded_lamports is distinct from refunds
      or total_released_lamports + total_refunded_lamports > total_deposited_lamports
      or total_deposited_lamports > total_allocated_lamports
), lifecycle_expected as (
  select e.id, e.lifecycle_status,
         case
           when not exists (select 1 from public.project_escrow_transactions t where t.escrow_id=e.id and t.transaction_type='initialization' and t.confirmation_status='finalized')
             and exists (select 1 from public.project_escrow_transactions t where t.escrow_id=e.id and t.transaction_type='initialization' and t.confirmation_status='failed')
             and not exists (select 1 from public.project_escrow_transactions t where t.escrow_id=e.id and t.transaction_type='initialization' and t.confirmation_status in ('submitted','confirmed')) then 'failed'
           when not exists (select 1 from public.project_escrow_transactions t where t.escrow_id=e.id and t.transaction_type='initialization' and t.confirmation_status='finalized') then 'pending_initialization'
           when exists (select 1 from public.project_escrow_transactions t where t.escrow_id=e.id and t.transaction_type='refund' and t.confirmation_status in ('submitted','confirmed')) then 'refund_pending'
           when e.total_deposited_lamports=0 then 'initialized'
           when e.total_released_lamports + e.total_refunded_lamports=e.total_allocated_lamports and e.total_released_lamports>0 then 'completed'
           when e.total_released_lamports=0 and e.total_refunded_lamports=e.total_deposited_lamports and e.total_deposited_lamports>0 then 'refunded'
           when e.total_released_lamports>0 then 'partially_released'
           when e.total_deposited_lamports=e.total_allocated_lamports then 'funded'
           else 'partially_funded'
         end as derived_status
    from public.project_escrows e
), checks(check_name, observations, discrepancies) as (
  select 'finalized initialization milestone mapping',
         (select count(*) from init_tx), (select count(*) from mapping_mismatch)
  union all
  select 'transaction allocation totals and finalized reconciliation',
         (select count(*) from tx_alloc_totals where allocation_count > 0 or confirmation_status='finalized'),
         (select count(*) from tx_mismatch)
  union all
  select 'pending deposit/release/refund allocations are present',
         (select count(*) from tx_alloc_totals
           where confirmation_status in ('submitted','confirmed')
             and transaction_type in ('deposit','release','refund')),
         (select count(*) from pending_required_allocations_missing)
  union all
  select 'pending initialization is legitimately allocation-free',
         (select count(*) from tx_alloc_totals
           where confirmation_status in ('submitted','confirmed')
             and transaction_type='initialization'),
         (select count(*) from pending_initialization_mismatch)
  union all
  select 'pending transaction allocation reservations',
         (select observed from pending_reservation_observations),
         (select count(*) from pending_tx) + (select count(*) from pending_release_mismatch)
           + (select count(*) from reservation_mismatch)
  union all
  select 'per-milestone funding/release/refund counters and payment status',
         (select count(*) from milestone_totals where deposits > 0 or releases > 0 or refunds > 0
             or funded_lamports > 0 or released_lamports > 0 or refunded_lamports > 0),
         (select count(*) from milestone_mismatch)
  union all
  select 'escrow-level accounting counters and bounds',
         (select count(*) from escrow_totals where deposits > 0 or releases > 0 or refunds > 0
             or total_deposited_lamports > 0 or total_released_lamports > 0 or total_refunded_lamports > 0),
         (select count(*) from escrow_mismatch)
  union all
  select 'escrow lifecycle status derivation',
         (select count(*) from lifecycle_expected e where exists (
           select 1 from public.project_escrow_transactions t where t.escrow_id=e.id
         )),
         (select count(*) from lifecycle_expected where lifecycle_status is distinct from derived_status)
), details(discrepancy_type, record_id) as (
  select 'finalized initialization mapping', transaction_id::text from mapping_mismatch
  union all
  select 'transaction allocation/finalization reconciliation', id::text from tx_mismatch
  union all
  select 'pending ' || transaction_type || ' missing required allocation', id::text
    from pending_required_allocations_missing
  union all
  select 'pending initialization is not allocation-free', id::text
    from pending_initialization_mismatch
  union all
  select 'pending transaction allocation amount', id::text from pending_tx
  union all
  select 'pending release shape/funding', id::text from pending_release_mismatch
  union all
  select 'pending deposit/release/refund reservation', id::text from reservation_mismatch
  union all
  select 'per-milestone counters/payment status', id::text from milestone_mismatch
  union all
  select 'escrow counters/accounting bounds', id::text from escrow_mismatch
  union all
  select 'lifecycle status derivation', id::text
    from lifecycle_expected where lifecycle_status is distinct from derived_status
)
select 'SUMMARY' as result_set,
       check_name,
       case when discrepancies>0 then 'FAIL'
            when observations=0 then 'WARNING'
            else 'PASS' end as result,
       observations,
       discrepancies,
       null::text as record_id
  from checks
union all
select 'DISCREPANCY' as result_set,
       discrepancy_type as check_name,
       'FAIL' as result,
       null::bigint as observations,
       1::bigint as discrepancies,
       record_id
  from details
 order by result_set, check_name, record_id;

-- POST 14. Migration history existence only. Never create or seed history here.
select to_regclass('supabase_migrations.schema_migrations') as migration_history_relation;
