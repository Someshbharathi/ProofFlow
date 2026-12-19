-- ProofFlow Phase 6 production catalog and data-compatibility inventory.
-- Every executable statement in this file is SELECT-only. Run in the intended
-- authenticated production SQL Editor session. It does not read application
-- payloads, write rows, create temp objects, or modify migration history.
-- If using a CLI that prepares only one statement per request, run one SELECT
-- at a time; do not concatenate them into one prepared request.
-- Record current_database/current_user and confirm metadata visibility first.

-- 1. Target/session identity and PostgreSQL version.
select current_database() as database_name,
       current_user as executing_role,
       current_setting('server_version') as server_version,
       current_setting('search_path') as search_path,
       to_regclass('supabase_migrations.schema_migrations') as migration_history_relation;

-- 2. Relation inventory. Public relations are complete; include relevant Auth,
-- Storage and migration-history relations without exporting application data.
select n.nspname as schema_name,
       c.relname as relation_name,
       c.relkind as relation_kind,
       pg_get_userbyid(c.relowner) as owner,
       c.relpersistence as persistence,
       c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced,
       c.relreplident as replica_identity,
       c.reloptions as options,
       c.relacl::text as relation_acl
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public'
    or (n.nspname, c.relname) in (
      ('auth','users'), ('storage','objects'), ('storage','buckets'),
      ('supabase_migrations','schema_migrations')
    )
 order by n.nspname, c.relname;

-- 3. Columns and defaults for those relations.
select n.nspname as schema_name,
       c.relname as relation_name,
       a.attnum as ordinal_position,
       a.attname as column_name,
       format_type(a.atttypid, a.atttypmod) as data_type,
       a.attnotnull as not_null,
       a.attidentity as identity_kind,
       a.attgenerated as generated_kind,
       pg_get_expr(d.adbin, d.adrelid) as default_expression,
       a.attacl::text as column_acl
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  join pg_attribute a on a.attrelid = c.oid
  left join pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum
 where a.attnum > 0 and not a.attisdropped
   and (n.nspname = 'public' or (n.nspname, c.relname) in (
     ('auth','users'), ('storage','objects'), ('storage','buckets'),
     ('supabase_migrations','schema_migrations')
   ))
 order by n.nspname, c.relname, a.attnum;

-- 4. Constraints, validation state, and backing relation.
select n.nspname as schema_name,
       c.relname as relation_name,
       con.conname as constraint_name,
       con.contype as constraint_type,
       con.convalidated as validated,
       con.condeferrable as deferrable,
       con.condeferred as initially_deferred,
       pg_get_constraintdef(con.oid, true) as definition
  from pg_constraint con
  join pg_class c on c.oid = con.conrelid
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public'
 order by c.relname, con.conname;

-- 5. Index definitions and usability.
select schemaname, tablename, indexname, indexdef,
       i.indisunique as is_unique,
       i.indisvalid as is_valid,
       i.indisready as is_ready,
       i.indisprimary as is_primary
  from pg_indexes x
  join pg_class t on t.relname = x.tablename
  join pg_namespace n on n.oid = t.relnamespace and n.nspname = x.schemaname
  join pg_index i on i.indexrelid = to_regclass(format('%I.%I', x.schemaname, x.indexname))
 where x.schemaname = 'public'
 order by tablename, indexname;

-- 6. Public/application functions. Source is fingerprinted, not returned.
select n.nspname as schema_name,
       p.oid::regprocedure::text as function_signature,
       pg_get_userbyid(p.proowner) as owner,
       p.prokind as kind,
       p.prosecdef as security_definer,
       p.provolatile as volatility,
       p.proleakproof as leakproof,
       p.proconfig as function_settings,
       p.proacl::text as function_acl,
       encode(sha256(convert_to(pg_get_functiondef(p.oid), 'UTF8')), 'hex') as definition_sha256
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where p.prokind in ('f','p')
   and (n.nspname = 'public' or (n.nspname in ('auth','storage') and p.oid in (
     select t.tgfoid
       from pg_trigger t
       join pg_class c on c.oid = t.tgrelid
       join pg_namespace tn on tn.oid = c.relnamespace
      where not t.tgisinternal
        and (tn.nspname, c.relname) in (('auth','users'),('storage','objects'),('storage','buckets'))
   )))
 order by p.proname, p.oid::regprocedure::text;

-- 7. Non-internal triggers in public, Auth and Storage, including trigger
-- function security mode and search_path. Definitions are catalog code only.
select n.nspname as schema_name,
       c.relname as relation_name,
       t.tgname as trigger_name,
       t.tgenabled as enabled_state,
       pg_get_triggerdef(t.oid, true) as trigger_definition,
       p.oid::regprocedure::text as trigger_function,
       pg_get_userbyid(p.proowner) as function_owner,
       p.prosecdef as function_security_definer,
       p.proconfig as function_settings
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
  join pg_proc p on p.oid = t.tgfoid
 where not t.tgisinternal
   and (n.nspname = 'public' or (n.nspname, c.relname) in (
     ('auth','users'), ('storage','objects'), ('storage','buckets')
   ))
 order by n.nspname, c.relname, t.tgname;

-- 8. RLS policies and table/column role grants.
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
  from pg_policies
 where schemaname in ('public','storage')
 order by schemaname, tablename, policyname;

select table_schema, table_name, grantee, privilege_type, is_grantable, grantor
  from information_schema.role_table_grants
 where table_schema in ('public','storage','auth')
 order by table_schema, table_name, grantee, privilege_type;

select table_schema, table_name, column_name, grantee, privilege_type, is_grantable, grantor
  from information_schema.column_privileges
 where table_schema in ('public','storage','auth')
 order by table_schema, table_name, column_name, grantee, privilege_type;

select rolname as role_name, rolsuper, rolinherit, rolcreaterole, rolcreatedb,
       rolcanlogin, rolreplication, rolbypassrls
  from pg_roles
 where role_name in ('anon','authenticated','service_role','postgres','authenticator','supabase_admin')
 order by role_name;

select grantor.rolname as grantor,
       granted.rolname as granted_role,
       member.rolname as member_role,
       am.admin_option,
       am.inherit_option,
       am.set_option
  from pg_auth_members am
  join pg_roles granted on granted.oid = am.roleid
  join pg_roles member on member.oid = am.member
  join pg_roles grantor on grantor.oid = am.grantor
 where granted.rolname in ('anon','authenticated','service_role','postgres','authenticator','supabase_admin')
    or member.rolname in ('anon','authenticated','service_role','postgres','authenticator','supabase_admin')
 order by granted_role, member_role;

-- 9. Expanded routine and schema grants, plus default privileges.
select n.nspname as schema_name,
       p.oid::regprocedure::text as function_signature,
       case when acl.grantee = 0 then 'PUBLIC' else grantee.rolname end as grantee,
       acl.privilege_type, acl.is_grantable,
       grantor.rolname as grantor
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
  left join pg_roles grantee on grantee.oid = acl.grantee
  left join pg_roles grantor on grantor.oid = acl.grantor
 where p.prokind in ('f','p')
   and (n.nspname = 'public' or (n.nspname in ('auth','storage') and p.oid in (
     select t.tgfoid
       from pg_trigger t
       join pg_class c on c.oid = t.tgrelid
       join pg_namespace tn on tn.oid = c.relnamespace
      where not t.tgisinternal
        and (tn.nspname, c.relname) in (('auth','users'),('storage','objects'),('storage','buckets'))
   )))
 order by p.oid::regprocedure::text, grantee, acl.privilege_type;

select n.nspname as schema_name,
       case when acl.grantee = 0 then 'PUBLIC' else grantee.rolname end as grantee,
       acl.privilege_type, acl.is_grantable,
       grantor.rolname as grantor
  from pg_namespace n
  cross join lateral aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) acl
  left join pg_roles grantee on grantee.oid = acl.grantee
  left join pg_roles grantor on grantor.oid = acl.grantor
 where n.nspname in ('public','storage','auth')
 order by n.nspname, grantee, acl.privilege_type;

select d.defaclnamespace::regnamespace::text as schema_name,
       pg_get_userbyid(d.defaclrole) as grantor,
       d.defaclobjtype as object_type,
       case when acl.grantee = 0 then 'PUBLIC' else grantee.rolname end as grantee,
       acl.privilege_type, acl.is_grantable
  from pg_default_acl d
  cross join lateral aclexplode(d.defaclacl) acl
  left join pg_roles grantee on grantee.oid = acl.grantee
 where d.defaclnamespace = 0 or d.defaclnamespace::regnamespace::text in ('public','storage','auth')
 order by schema_name, grantor, object_type, grantee, acl.privilege_type;

-- 10. Private deliverable bucket configuration (no objects or file names).
select id, name, public, file_size_limit, allowed_mime_types
  from storage.buckets
 where id = 'milestone-deliverables';

-- 11. Migration-history relation/columns are included above. If the relation is
-- present and has the standard version/name columns, run this separate SELECT.
-- Do not query statements/SQL text. If absent, record history as unavailable;
-- do not create, repair, or seed it.
-- select version, name from supabase_migrations.schema_migrations order by version;

-- 12. Aggregate row counts only; no row content or personal data is returned.
-- Run this section only if section 2 confirms every referenced relation exists.
-- If a relation is absent, skip only its UNION branch; do not infer data loss.
select 'profiles' as table_name, count(*)::bigint as row_count from public.profiles
union all select 'projects', count(*)::bigint from public.projects
union all select 'project_milestones', count(*)::bigint from public.project_milestones
union all select 'project_applications', count(*)::bigint from public.project_applications
union all select 'project_invitations', count(*)::bigint from public.project_invitations
union all select 'project_memberships', count(*)::bigint from public.project_memberships
union all select 'notifications', count(*)::bigint from public.notifications
union all select 'user_wallets', count(*)::bigint from public.user_wallets
union all select 'wallet_verification_challenges', count(*)::bigint from public.wallet_verification_challenges
union all select 'milestone_submissions', count(*)::bigint from public.milestone_submissions
union all select 'milestone_submission_files', count(*)::bigint from public.milestone_submission_files
order by table_name;

-- 13. Data compatibility: notification kinds and observed aggregate counts.
-- Any kind outside the final local constraint set is a stop condition for the
-- migration sequence that replaces notifications_kind_check.
select kind, count(*)::bigint as row_count
  from public.notifications
 group by kind
 order by kind;

-- 14. Data compatibility for escrow additions: projects exceeding the escrow
-- milestone cap, active assignment duplicates, and milestone amount mismatch.
select count(*)::bigint as projects_over_32_milestones
  from public.projects p
 where (select count(*) from public.project_milestones m where m.project_id = p.id) > 32;

select count(*)::bigint as projects_with_duplicate_active_memberships
  from (
    select project_id
      from public.project_memberships
     where status = 'active'
     group by project_id
    having count(*) > 1
  ) duplicate_memberships;

select count(*)::bigint as projects_with_milestone_budget_mismatch
  from (
    select p.id
  from public.projects p
  left join public.project_milestones m on m.project_id = p.id
 group by p.id, p.budget_amount
 having count(m.id) = 0 or coalesce(sum(m.amount), 0) <> p.budget_amount
  ) mismatched_projects;

-- 15. Lifecycle receipt accounting compatibility. Run only when the relation
-- and columns are present (confirmed by sections 2-3); grouped result reveals
-- invalid counts only, not project or participant rows.
-- select count(*) as invalid_receipt_conservation_rows
--   from public.lifecycle_receipts
--  where released + refunded + settled_client + settled_freelancer > deposited
--     or (operation = 'close' and
--         (rent_returned <> rent_reserved or
--          released + refunded + settled_client + settled_freelancer <> deposited));
