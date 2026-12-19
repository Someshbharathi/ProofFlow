begin;

select plan(64);

select is(
  (select count(*)::integer from supabase_migrations.schema_migrations),
  16,
  'all sixteen repository migrations are applied to the local database'
);

select ok(
  position('jsonb_object_length' in pg_catalog.pg_get_functiondef(
    'public.index_local_lifecycle(uuid,bigint,text,bigint,text,jsonb,bigint)'::regprocedure
  )) = 0,
  'receipt writer uses supported JSON shape validation'
);

select ok(
  exists (select 1 from supabase_migrations.schema_migrations where version = '202612180001'),
  'the bounded appeal lifecycle migration is recorded locally'
);

select ok(
  exists (select 1 from supabase_migrations.schema_migrations where version = '202612180002'),
  'the mutual settlement reconciliation migration is recorded locally'
);

select ok(
  (select count(*)=2 from information_schema.columns where table_schema='public'
    and table_name='lifecycle_receipts' and column_name in ('settled_client','settled_freelancer')),
  'participant settlement totals are recorded separately'
);

select ok(
  position('confirmSettlement' in pg_catalog.pg_get_constraintdef(
    (select oid from pg_catalog.pg_constraint where conrelid='public.lifecycle_receipts'::regclass
      and conname='lifecycle_receipts_operation_check')
  )) > 0,
  'receipt operation allowlist includes mutual settlement confirmation'
);

select ok(
  position('settlement confirmation mismatch' in lower(pg_catalog.pg_get_functiondef(
    'public.index_local_lifecycle(uuid,bigint,text,bigint,text,jsonb,bigint)'::regprocedure
  ))) > 0,
  'receipt writer binds settlement confirmation to the prior offer'
);

select ok(
  position('finalizeNoQuorum' in pg_catalog.pg_get_constraintdef(
    (select oid from pg_catalog.pg_constraint where conrelid='public.lifecycle_receipts'::regclass
      and conname='lifecycle_receipts_operation_check')
  )) > 0,
  'receipt operation allowlist includes the no-quorum hold transition'
);

select ok(
  position('unresolved' in pg_catalog.pg_get_functiondef(
    'public.index_local_lifecycle(uuid,bigint,text,bigint,text,jsonb,bigint)'::regprocedure
  )) > 0,
  'receipt writer recognizes unresolved holds'
);

select ok(
  exists (select 1 from supabase_migrations.schema_migrations where version = '202612040001'),
  'the escrow foundation migration is recorded locally'
);

select ok(
  exists (select 1 from supabase_migrations.schema_migrations where version = '202612140001'),
  'the finalized reconciliation migration is recorded locally'
);

select ok(
  exists (select 1 from supabase_migrations.schema_migrations where version = '202612140002'),
  'the PostgreSQL LEAST correction migration is recorded locally'
);

select ok(
  position('pg_catalog.least' in pg_catalog.pg_get_functiondef(
    'public.reconcile_finalized_project_escrow_transaction(uuid,text,text,numeric,smallint,text)'::regprocedure
  )) = 0,
  'reconciliation calls the PostgreSQL LEAST expression without function qualification'
);

select has_table('public', 'projects', 'projects table exists');
select has_table('public', 'project_milestones', 'project milestones table exists');
select has_table('public', 'project_memberships', 'project memberships table exists');
select has_table('public', 'user_wallets', 'wallet registrations table exists');
select has_table('public', 'wallet_verification_challenges', 'wallet challenges table exists');
select has_table('public', 'project_escrows', 'escrows table exists');
select has_table('public', 'project_escrow_milestones', 'escrow milestones table exists');
select has_table('public', 'project_escrow_transactions', 'escrow transactions table exists');
select has_table('public', 'project_escrow_transaction_allocations', 'escrow allocation table exists');

select ok(
  (
    select count(*) = 10 and bool_and(c.relrowsecurity)
      from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relname in (
         'profiles', 'projects', 'project_milestones', 'project_memberships',
         'user_wallets', 'wallet_verification_challenges', 'project_escrows',
         'project_escrow_milestones', 'project_escrow_transactions',
         'project_escrow_transaction_allocations'
       )
  ),
  'RLS remains enabled on all inspected core and escrow tables'
);

select is(
  (select count(*)::integer from pg_catalog.pg_policies
    where schemaname = 'public'
      and tablename in ('profiles', 'projects', 'project_milestones', 'project_memberships', 'user_wallets')),
  12,
  'the existing user-facing core policies remain present'
);

select is(
  (select count(*)::integer from pg_catalog.pg_policies
    where schemaname = 'public'
      and tablename in (
        'project_escrows', 'project_escrow_milestones',
        'project_escrow_transactions', 'project_escrow_transaction_allocations'
      )),
  4,
  'escrow tables have participant read policies only'
);

select is(
  (select count(*)::integer from pg_catalog.pg_policies
    where schemaname = 'public' and tablename = 'wallet_verification_challenges'),
  0,
  'wallet challenge rows have no authenticated RLS policy'
);

select ok(
  not has_table_privilege('authenticated', 'public.wallet_verification_challenges', 'SELECT'),
  'authenticated cannot read wallet challenges'
);

select ok(
  has_table_privilege('service_role', 'public.wallet_verification_challenges', 'SELECT'),
  'service_role retains wallet challenge access'
);

select ok(
  (select r.rolname = 'postgres'
     from pg_catalog.pg_proc p
     join pg_catalog.pg_roles r on r.oid = p.proowner
    where p.oid = pg_catalog.to_regprocedure(
      'public.create_project_with_milestones(text,text,numeric,date,text[],text,jsonb)')),
  'project creation RPC remains owned by postgres'
);

select ok(
  (select p.prosecdef
     from pg_catalog.pg_proc p
    where p.oid = pg_catalog.to_regprocedure(
      'public.create_project_with_milestones(text,text,numeric,date,text[],text,jsonb)')),
  'project creation RPC remains SECURITY DEFINER'
);

select is(
  (select array_to_string(p.proconfig, ',')
     from pg_catalog.pg_proc p
    where p.oid = pg_catalog.to_regprocedure(
      'public.create_project_with_milestones(text,text,numeric,date,text[],text,jsonb)')),
  'search_path=""',
  'project creation RPC retains its empty search_path'
);

select ok(
  has_function_privilege('authenticated',
    'public.create_project_with_milestones(text,text,numeric,date,text[],text,jsonb)', 'EXECUTE'),
  'authenticated retains project RPC execute permission'
);

select ok(
  has_function_privilege('service_role',
    'public.create_project_with_milestones(text,text,numeric,date,text[],text,jsonb)', 'EXECUTE'),
  'service_role retains project RPC execute permission'
);

select ok(
  not has_function_privilege('anon',
    'public.create_project_with_milestones(text,text,numeric,date,text[],text,jsonb)', 'EXECUTE'),
  'anon does not receive project RPC execute permission'
);

select ok(
  exists (
    select 1 from pg_catalog.pg_trigger t
     where t.tgrelid = 'public.projects'::regclass
       and t.tgname = 'projects_validate_budget_deadline'
       and t.tgenabled = 'O' and not t.tgisinternal
  ),
  'project budget and deadline validation trigger remains enabled'
);

select ok(
  exists (
    select 1 from pg_catalog.pg_trigger t
     where t.tgrelid = 'public.project_milestones'::regclass
       and t.tgname = 'project_milestones_validate'
       and t.tgenabled = 'O' and not t.tgisinternal
  ),
  'project milestone validation trigger remains enabled'
);

select ok(
  exists (
    select 1 from pg_catalog.pg_trigger t
     where t.tgrelid = 'public.project_milestones'::regclass
       and t.tgname = 'project_milestones_enforce_32'
       and t.tgenabled = 'O' and not t.tgisinternal
  ),
  'new milestone cap trigger remains enabled'
);

select ok(
  exists (
    select 1 from pg_catalog.pg_trigger t
     where t.tgrelid = 'public.project_milestones'::regclass
       and t.tgname = 'project_milestones_guard_escrow'
       and t.tgenabled = 'O' and not t.tgisinternal
  ),
  'escrowed milestone guard remains enabled'
);

select ok(
  exists (
    select 1 from pg_catalog.pg_constraint c
     where c.conrelid = 'public.project_milestones'::regclass
       and c.conname = 'project_milestones_id_project_unique'
       and c.contype = 'u' and c.convalidated
  ),
  'milestone composite identity constraint is unique and validated'
);

select ok(
  exists (
    select 1 from pg_catalog.pg_constraint c
     where c.conrelid = 'public.project_escrow_transactions'::regclass
       and c.conname = 'project_escrow_transactions_signature_unique'
       and c.contype = 'u' and c.convalidated
  ),
  'escrow transaction signatures remain unique and validated'
);

select ok(
  exists (
    select 1 from pg_catalog.pg_constraint c
     where c.conrelid = 'public.project_escrow_transactions'::regclass
       and c.conname = 'project_escrow_transactions_idempotency_unique'
       and c.contype = 'u' and c.convalidated
  ),
  'escrow idempotency keys remain unique and validated'
);

select ok(
  exists (
    select 1
      from pg_catalog.pg_index i
      join pg_catalog.pg_class index_class on index_class.oid = i.indexrelid
     where i.indrelid = 'public.project_escrow_transactions'::regclass
       and index_class.relname = 'project_escrow_transactions_one_initialization_idx'
       and i.indisunique
       and position('initialization' in pg_catalog.pg_get_expr(i.indpred, i.indrelid)) > 0
  ),
  'only one non-failed initialization transaction is allowed per escrow'
);

select has_function(
  'public', 'reconcile_finalized_project_escrow_transaction',
  array['uuid', 'text', 'text', 'numeric', 'smallint', 'text'],
  'atomic finalized-transaction reconciliation function exists'
);

select ok(
  (select p.prosecdef and p.proconfig @> array['search_path=""']
     from pg_catalog.pg_proc p
     join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'reconcile_finalized_project_escrow_transaction'),
  'reconciliation function is SECURITY DEFINER with an empty search path'
);

select ok(
  has_function_privilege('service_role', 'public.reconcile_finalized_project_escrow_transaction(uuid,text,text,numeric,smallint,text)', 'EXECUTE'),
  'service_role can execute the reconciliation function'
);

select ok(
  not has_function_privilege('anon', 'public.reconcile_finalized_project_escrow_transaction(uuid,text,text,numeric,smallint,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.reconcile_finalized_project_escrow_transaction(uuid,text,text,numeric,smallint,text)', 'EXECUTE'),
  'public users and authenticated users cannot execute the reconciliation function'
);

select has_table('public', 'evaluation_history', 'advisory history exists');
select ok((select relrowsecurity from pg_class where oid = 'public.evaluation_history'::regclass),
  'history uses RLS');
select ok(not has_table_privilege('anon','public.evaluation_history','SELECT'), 'anonymous history denied');
select ok(has_table_privilege('authenticated','public.evaluation_history','SELECT'), 'reviewers can query history');
select ok(not has_table_privilege('authenticated','public.evaluation_history','INSERT,UPDATE,DELETE,TRUNCATE'),
  'reviewers cannot forge or erase history');
select ok(not has_table_privilege('service_role','public.evaluation_history','INSERT,UPDATE,DELETE,TRUNCATE'),
  'history writes must pass through the bounded writer');
select ok(not has_function_privilege('anon',
  'public.record_advisory_evaluation(uuid,uuid,text,text,integer,integer)', 'EXECUTE'), 'anonymous writer denied');
select ok(not has_function_privilege('authenticated',
  'public.record_advisory_evaluation(uuid,uuid,text,text,integer,integer)', 'EXECUTE'), 'direct writer denied');
select ok(has_function_privilege('service_role',
  'public.record_advisory_evaluation(uuid,uuid,text,text,integer,integer)', 'EXECUTE'), 'server can record evaluations');
select throws_ok(
  $$select public.record_advisory_evaluation(gen_random_uuid(),gen_random_uuid(),'deterministic-test','local',1,1)$$,
  '42501','Participant access required','writer rejects unknown participants');
select is((select count(*)::int from information_schema.columns where table_schema='public'
  and table_name='evaluation_history'), 8, 'only eight metadata columns');
select has_table('public','lifecycle_receipts','v2 receipts are installed');
select ok((select relrowsecurity from pg_class where oid='public.lifecycle_receipts'::regclass),'v2 RLS enabled');
select ok(not has_table_privilege('anon','public.lifecycle_receipts','SELECT'),'anonymous reads denied');
select ok(not has_table_privilege('authenticated','public.lifecycle_receipts','INSERT,UPDATE,DELETE,TRUNCATE'),'cannot forge receipts');
select ok(not has_function_privilege('authenticated','public.index_local_lifecycle(uuid,bigint,text,bigint,text,jsonb,bigint)','EXECUTE'),'client writer denied');
select ok(has_function_privilege('service_role','public.index_local_lifecycle(uuid,bigint,text,bigint,text,jsonb,bigint)','EXECUTE'),'server verifier writer');
select throws_ok($$select public.index_local_lifecycle(gen_random_uuid(),2,'invalid',1,'release','[]',1)$$,
 'P0002','query returned no rows','orphan reconciliation rejected');
select * from finish();

rollback;
