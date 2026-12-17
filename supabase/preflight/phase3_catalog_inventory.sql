-- Compare this result from the isolated reference and an authenticated read-only
-- target. Require PostgreSQL 17 and catalog visibility. No project rows, function
-- source, connection settings or credentials are exported. A match is not history.
-- Run with db query --read-only and compare under the same search_path.
with relations as (
  select c.*, n.nspname || '.' || c.relname as label
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where (n.nspname = 'public' and c.relkind in ('r','p','v','m','S'))
     or (n.nspname, c.relname) in (('auth','users'),('storage','objects'),('storage','buckets'))
), inventory(kind, object_name, definition) as (
  select 'relation', label, jsonb_build_array(relkind, relrowsecurity, relforcerowsecurity,
      pg_get_userbyid(relowner), relacl::text, reloptions)::text from relations
  union all
  select 'column', r.label || '.' || a.attname,
    jsonb_build_array(format_type(a.atttypid,a.atttypmod), a.attnotnull, a.attidentity, a.attgenerated,
      a.attacl::text, pg_get_expr(d.adbin,d.adrelid), a.attcollation::regcollation::text)::text
    from relations r join pg_attribute a on a.attrelid = r.oid
    left join pg_attrdef d on d.adrelid = r.oid and d.adnum = a.attnum
    where a.attnum > 0 and not a.attisdropped
  union all
  select 'constraint', r.label || '.' || x.conname,
    jsonb_build_array(pg_get_constraintdef(x.oid), x.convalidated)::text
    from relations r join pg_constraint x on x.conrelid = r.oid
  union all
  select 'index', r.label || '.' || c.relname,
    jsonb_build_array(pg_get_indexdef(i.indexrelid), i.indisvalid, i.indisready)::text
    from relations r join pg_index i on i.indrelid = r.oid join pg_class c on c.oid = i.indexrelid
  union all
  select 'trigger', r.label || '.' || t.tgname, jsonb_build_array(t.tgenabled, pg_get_triggerdef(t.oid))::text
    from relations r join pg_trigger t on t.tgrelid = r.oid where not t.tgisinternal
  union all
  select 'policy', r.label || '.' || p.policyname,
    jsonb_build_array(p.permissive,p.roles,p.cmd,p.qual,p.with_check)::text
    from pg_policies p join relations r on r.label = p.schemaname || '.' || p.tablename
  union all
  select 'function', f.oid::regprocedure::text,
    jsonb_build_array(pg_get_functiondef(f.oid), pg_get_userbyid(f.proowner), f.prosecdef,
                      f.proconfig, f.proacl::text)::text
    from pg_proc f join pg_namespace n on n.oid = f.pronamespace
    where n.nspname = 'public' and f.prokind in ('f','p')
  union all
  select 'bucket', 'milestone-deliverables', jsonb_build_array(b.name,b.public,b.file_size_limit,b.allowed_mime_types)::text
    from storage.buckets b where b.id = 'milestone-deliverables'
  union all
  select 'history', 'supabase_migrations.schema_migrations',
         (to_regclass('supabase_migrations.schema_migrations') is not null)::text
  union all
  select 'context', 'search_path', current_setting('search_path')
)
select kind, object_name, encode(sha256(convert_to(definition,'UTF8')), 'hex') as fingerprint
from inventory order by kind collate "C", object_name collate "C";
