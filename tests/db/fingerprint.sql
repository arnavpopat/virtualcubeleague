-- Order-independent description of the public schema: one sorted line per column,
-- constraint, index, function (body + privileges), view, policy, trigger and grant.
-- run.sh diffs it between a database built from schema.sql and one built from
-- supabase/migrations/, so the two can never drift apart.
\pset tuples_only on
\pset format unaligned
with lines(l) as (
  select format('column %s.%s %s %s default %s', c.table_name, c.column_name, c.data_type,
                c.is_nullable, coalesce(c.column_default, '-'))
    from information_schema.columns c where c.table_schema = 'public'
  union all
  select format('constraint %s %s %s', conrelid::regclass, conname, pg_get_constraintdef(oid))
    from pg_constraint where connamespace = 'public'::regnamespace
  union all
  select format('index %s', indexdef) from pg_indexes where schemaname = 'public'
  union all
  select format('function %s acl=%s %s', p.oid::regprocedure, coalesce(p.proacl::text, 'default'),
                pg_get_functiondef(p.oid))
    from pg_proc p where p.pronamespace = 'public'::regnamespace
  union all
  select format('view %s acl=%s %s', c.oid::regclass, coalesce(c.relacl::text, 'default'), pg_get_viewdef(c.oid))
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'v'
  union all
  select format('table %s rls=%s acl=%s', c.oid::regclass, c.relrowsecurity, coalesce(c.relacl::text, 'default'))
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'S')
  union all
  select format('column-acl %s.%s %s', a.attrelid::regclass, a.attname, a.attacl::text)
    from pg_attribute a join pg_class c on c.oid = a.attrelid
   where c.relnamespace = 'public'::regnamespace and a.attacl is not null
  union all
  select format('policy %s.%s %s %s using=%s check=%s', schemaname, tablename, policyname, cmd,
                coalesce(qual, '-'), coalesce(with_check, '-'))
    from pg_policies where schemaname in ('public', 'realtime')
  union all
  select format('trigger %s %s', tgrelid::regclass, pg_get_triggerdef(oid))
    from pg_trigger where not tgisinternal
  union all
  select format('type %s %s', t.typname, (select string_agg(enumlabel, ',' order by enumsortorder)
                                           from pg_enum e where e.enumtypid = t.oid))
    from pg_type t where t.typnamespace = 'public'::regnamespace and t.typtype = 'e'
)
select l from lines order by l;
