-- ProofFlow Phase 1D: Supabase Database Preflight
-- READ-ONLY: every executable statement below is SELECT. Do not paste migration
-- statements into SQL Editor during preflight. Run sections individually and
-- retain their result grids for the review record.

-- 1. Database and migration-history catalog availability (no application data).
select current_database() as database_name,
       current_user as executing_role,
       current_setting('server_version') as postgres_version,
       to_regclass('supabase_migrations.schema_migrations') as supabase_migration_history_relation,
       to_regclass('public.profiles') as profiles_relation,
       to_regclass('public.projects') as projects_relation,
       to_regclass('public.project_milestones') as project_milestones_relation,
       to_regclass('public.project_memberships') as project_memberships_relation,
       to_regclass('public.user_wallets') as user_wallets_relation,
       to_regclass('public.wallet_verification_challenges') as wallet_challenges_relation;

-- 1a. Role attributes relevant to RLS bypass and migration execution.
select rolname,
       rolsuper,
       rolbypassrls,
       rolcreaterole,
       rolcreatedb,
       rolinherit
  from pg_catalog.pg_roles
 where rolname in ('anon', 'authenticated', 'service_role', current_user)
 order by rolname;

-- 2. Actual columns for the schema objects used by the escrow migration.
-- Missing expected tables appear with NULL column fields, making absence visible.
with expected(table_schema, table_name) as (
  values
    ('auth', 'users'),
    ('public', 'profiles'),
    ('public', 'projects'),
    ('public', 'project_milestones'),
    ('public', 'project_memberships'),
    ('public', 'user_wallets'),
    ('public', 'wallet_verification_challenges'),
    ('public', 'project_escrows'),
    ('public', 'project_escrow_milestones'),
    ('public', 'project_escrow_transactions'),
    ('public', 'project_escrow_transaction_allocations')
)
select e.table_schema,
       e.table_name,
       c.ordinal_position,
       c.column_name,
       c.data_type,
       c.udt_name,
       c.is_nullable,
       c.column_default,
       c.numeric_precision,
       c.numeric_scale
  from expected e
  left join information_schema.columns c
    on c.table_schema = e.table_schema and c.table_name = e.table_name
 order by e.table_schema, e.table_name, c.ordinal_position;

-- 3. Primary keys, foreign keys, unique/check/exclusion constraints, and exact
-- definitions on base tables the migration reads or changes.
select n.nspname as table_schema,
       t.relname as table_name,
       con.conname as constraint_name,
       case con.contype
         when 'p' then 'PRIMARY KEY'
         when 'f' then 'FOREIGN KEY'
         when 'u' then 'UNIQUE'
         when 'c' then 'CHECK'
         when 'x' then 'EXCLUSION'
         else con.contype::text
       end as constraint_type,
       con.convalidated,
       con.condeferrable,
       pg_catalog.pg_get_constraintdef(con.oid, true) as definition
  from pg_catalog.pg_constraint con
  join pg_catalog.pg_class t on t.oid = con.conrelid
  join pg_catalog.pg_namespace n on n.oid = t.relnamespace
 where (
       (n.nspname = 'public' and t.relname in (
     'profiles', 'projects', 'project_milestones', 'project_memberships',
     'user_wallets', 'wallet_verification_challenges', 'project_escrows',
     'project_escrow_milestones', 'project_escrow_transactions',
     'project_escrow_transaction_allocations'
       ))
       or (n.nspname = 'auth' and t.relname = 'users')
   )
 order by t.relname, con.contype, con.conname;

-- 4. Existing indexes (especially project_milestones id/project_id uniqueness,
-- project/sequence uniqueness, and membership's one-active-Freelancer index).
select schemaname,
       tablename,
       indexname,
       indexdef
  from pg_catalog.pg_indexes
 where schemaname = 'public'
   and tablename in (
     'projects', 'project_milestones', 'project_memberships', 'user_wallets',
     'project_escrows', 'project_escrow_milestones',
     'project_escrow_transactions', 'project_escrow_transaction_allocations'
   )
 order by tablename, indexname;

-- 5. RLS enabled/forced flags and policies for the same tables. Empty policy
-- results are significant: RLS enabled without a matching policy denies access.
select n.nspname as table_schema,
       c.relname as table_name,
       c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced,
       p.policyname,
       p.permissive,
       p.roles,
       p.cmd,
       p.qual,
       p.with_check
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  left join pg_catalog.pg_policies p
    on p.schemaname = n.nspname and p.tablename = c.relname
 where n.nspname = 'public'
   and c.relkind in ('r', 'p')
   and c.relname in (
     'profiles', 'projects', 'project_milestones', 'project_memberships',
     'user_wallets', 'wallet_verification_challenges', 'project_escrows',
     'project_escrow_milestones', 'project_escrow_transactions',
     'project_escrow_transaction_allocations'
   )
 order by c.relname, p.policyname;

-- 6. Effective table-level privileges for Supabase API roles and the migration's
-- intended trusted role. Missing roles are omitted rather than causing errors.
select n.nspname as table_schema,
       c.relname as table_name,
       r.rolname as role_name,
       pg_catalog.has_table_privilege(r.oid, c.oid, 'SELECT') as can_select,
       pg_catalog.has_table_privilege(r.oid, c.oid, 'INSERT') as can_insert,
       pg_catalog.has_table_privilege(r.oid, c.oid, 'UPDATE') as can_update,
       pg_catalog.has_table_privilege(r.oid, c.oid, 'DELETE') as can_delete,
       pg_catalog.has_table_privilege(r.oid, c.oid, 'TRUNCATE') as can_truncate,
       pg_catalog.has_table_privilege(r.oid, c.oid, 'REFERENCES') as can_reference,
       pg_catalog.has_table_privilege(r.oid, c.oid, 'TRIGGER') as can_create_trigger
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
 cross join pg_catalog.pg_roles r
 where n.nspname = 'public'
   and c.relkind in ('r', 'p')
   and c.relname in (
     'profiles', 'projects', 'project_milestones', 'project_memberships',
     'user_wallets', 'wallet_verification_challenges', 'project_escrows',
     'project_escrow_milestones', 'project_escrow_transactions',
     'project_escrow_transaction_allocations'
   )
   and r.rolname in ('anon', 'authenticated', 'service_role')
 order by c.relname, r.rolname;

-- 7. Column-level grants. These matter because the proposed migration grants
-- service_role only selected write columns on escrow tables.
select table_schema,
       table_name,
       grantee,
       column_name,
       privilege_type,
       is_grantable
  from information_schema.column_privileges
 where table_schema = 'public'
   and table_name in (
     'profiles', 'projects', 'project_milestones', 'project_memberships',
     'user_wallets', 'wallet_verification_challenges', 'project_escrows',
     'project_escrow_milestones', 'project_escrow_transactions',
     'project_escrow_transaction_allocations'
   )
   and grantee in ('anon', 'authenticated', 'service_role')
 order by table_name, grantee, column_name, privilege_type;

-- 8. Project creation RPC overloads, definitions, security settings, search_path,
-- owner, and effective EXECUTE privilege for API roles.
select n.nspname as function_schema,
       p.proname as function_name,
       pg_catalog.pg_get_function_identity_arguments(p.oid) as identity_arguments,
       pg_catalog.pg_get_function_result(p.oid) as result_type,
       l.lanname as language,
       p.prosecdef as security_definer,
       p.proconfig as function_settings,
       owner_role.rolname as function_owner,
       pg_catalog.has_function_privilege(api_role.oid, p.oid, 'EXECUTE') as role_can_execute,
       pg_catalog.pg_get_functiondef(p.oid) as function_definition
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  join pg_catalog.pg_language l on l.oid = p.prolang
  join pg_catalog.pg_roles owner_role on owner_role.oid = p.proowner
 cross join pg_catalog.pg_roles api_role
 where n.nspname = 'public'
   and p.proname = 'create_project_with_milestones'
   and api_role.rolname in ('anon', 'authenticated', 'service_role')
 order by pg_catalog.pg_get_function_identity_arguments(p.oid), api_role.rolname;

-- 9. Existing milestone/project triggers, trigger timing/events/column lists,
-- enabled mode, and trigger-function definitions. Compare names and event sets
-- against the migration's new project_milestones_enforce_32 and
-- project_milestones_guard_escrow triggers.
select tn.nspname as table_schema,
       t.relname as table_name,
       tr.tgname as trigger_name,
       tr.tgenabled as enabled_mode,
       pg_catalog.pg_get_triggerdef(tr.oid, true) as trigger_definition,
       pn.nspname as function_schema,
       proc.proname as function_name,
       pg_catalog.pg_get_functiondef(proc.oid) as function_definition
  from pg_catalog.pg_trigger tr
  join pg_catalog.pg_class t on t.oid = tr.tgrelid
  join pg_catalog.pg_namespace tn on tn.oid = t.relnamespace
  join pg_catalog.pg_proc proc on proc.oid = tr.tgfoid
  join pg_catalog.pg_namespace pn on pn.oid = proc.pronamespace
 where not tr.tgisinternal
   and tn.nspname = 'public'
   and t.relname in ('projects', 'project_milestones', 'project_memberships')
 order by t.relname, tr.tgname;

-- 10. Wallet registration schema, constraints, RLS/policies, and privileges are
-- included in sections 2-7. This focused query returns only wallet-related rows.
select c.table_name,
       c.ordinal_position,
       c.column_name,
       c.data_type,
       c.udt_name,
       c.is_nullable,
       c.column_default
  from information_schema.columns c
 where c.table_schema = 'public'
   and c.table_name in ('user_wallets', 'wallet_verification_challenges')
 order by c.table_name, c.ordinal_position;

-- 11. Wallet and challenge RPC overloads, definitions, SECURITY DEFINER status,
-- fixed search_path, and effective EXECUTE privileges.
select n.nspname as function_schema,
       p.proname as function_name,
       pg_catalog.pg_get_function_identity_arguments(p.oid) as identity_arguments,
       pg_catalog.pg_get_function_result(p.oid) as result_type,
       p.prosecdef as security_definer,
       p.proconfig as function_settings,
       owner_role.rolname as function_owner,
       api_role.rolname as checked_role,
       pg_catalog.has_function_privilege(api_role.oid, p.oid, 'EXECUTE') as role_can_execute
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  join pg_catalog.pg_roles owner_role on owner_role.oid = p.proowner
 cross join pg_catalog.pg_roles api_role
 where n.nspname = 'public'
   and p.proname in (
     'create_wallet_verification_challenge',
     'consume_wallet_verification_challenge',
     'register_verified_wallet'
   )
   and api_role.rolname in ('anon', 'authenticated', 'service_role')
 order by p.proname, pg_catalog.pg_get_function_identity_arguments(p.oid), api_role.rolname;

-- 12. Project data compatibility: every project with over 32 milestones and the
-- number of milestone rows the new escrow eligibility check will reject.
select p.id as project_id,
       p.status as project_status,
       count(m.id) as milestone_count
  from public.projects p
  join public.project_milestones m on m.project_id = p.id
 group by p.id, p.status
having count(m.id) > 32
 order by milestone_count desc, p.id;

-- 13. Assignment consistency for in-progress projects relevant to escrow
-- eligibility: active assignment multiplicity and stored Client consistency.
-- No names or wallet addresses are returned; IDs identify rows for review.
select p.id as project_id,
       p.client_id as project_client_id,
       count(m.id) filter (where m.status = 'active') as active_membership_count,
       count(m.id) filter (
         where m.status = 'active' and m.client_id is distinct from p.client_id
       ) as active_membership_client_mismatches
  from public.projects p
  left join public.project_memberships m on m.project_id = p.id
 where p.status = 'in_progress'
 group by p.id, p.client_id
having count(m.id) filter (where m.status = 'active') <> 1
    or count(m.id) filter (
         where m.status = 'active' and m.client_id is distinct from p.client_id
       ) > 0
 order by p.id;

-- 14. Migration history. First confirm in section 1 that the relation exists.
-- If absent, do not run this statement; capture that absence and consult the
-- project's actual migration-management mechanism instead.
select *
  from supabase_migrations.schema_migrations
 order by version;

-- 15. Table size for operational planning before adding a composite UNIQUE
-- constraint. This returns exact row count and current relation/index sizes;
-- it does not predict build duration or lock wait time.
select count(*) as milestone_row_count,
       pg_catalog.pg_relation_size('public.project_milestones'::regclass) as heap_bytes,
       pg_catalog.pg_indexes_size('public.project_milestones'::regclass) as index_bytes,
       pg_catalog.pg_total_relation_size('public.project_milestones'::regclass) as total_bytes
  from public.project_milestones;

-- 16. Review the proposed composite UNIQUE key's preconditions. Since `id` is
-- already expected to be a primary key, duplicate (id, project_id) pairs should
-- be impossible; this query reports malformed duplicates if the real schema
-- differs. The UNIQUE constraint still builds an index and takes a strong table
-- lock when applied, so this query does not establish acceptable lock duration.
select id,
       project_id,
       count(*) as duplicate_count
  from public.project_milestones
 group by id, project_id
having count(*) > 1
 order by duplicate_count desc, id;
