-- PostgreSQL LEAST is a special expression, not a pg_catalog function.
-- Replace the already-deployed function definition safely for databases where
-- 202612140001 was applied before that qualification was corrected.
do $$
declare
  function_definition text;
begin
  select pg_catalog.pg_get_functiondef(
    'public.reconcile_finalized_project_escrow_transaction(uuid,text,text,numeric,smallint,text)'::regprocedure
  ) into function_definition;

  execute pg_catalog.replace(function_definition, 'pg_catalog.least', 'least');
end;
$$;

notify pgrst, 'reload schema';
