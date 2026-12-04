begin read only;

-- Run in the SQL Editor for development project zvwiiydzkfppjoljabby.
-- The V0.13 and V0.14 hosted deployments create/populate migration history.
with expected_tables(name) as (
  values ('profiles'), ('businesses'), ('business_members'), ('business_settings'), ('parties'), ('items')
), checks(check_name, ok, details) as (
  select 'PostgreSQL and SQL Editor role', current_setting('server_version_num')::int >= 150000
    and current_user = 'postgres', current_setting('server_version') || ' / ' || current_user
  union all
  select 'V0.13 and V0.14 history, V0.15 pending',
    count(*) filter (where version in ('20261203000100','20261203000200')) = 2
    and count(*) filter (where version > '20261203000200') = 0,
    'Expected V0.13 and V0.14 recorded with no newer versions'
  from supabase_migrations.schema_migrations
  union all
  select 'Existing application tables and RLS',
    count(*) = 6 and coalesce(bool_and(c.relrowsecurity),false), 'Expected six protected tables'
  from expected_tables t
  join pg_class c on c.oid=to_regclass('public.'||t.name) and c.relkind='r'
  union all
  select 'Required Auth and catalog structure',
    to_regclass('auth.users') is not null and to_regprocedure('auth.uid()') is not null
    and to_regnamespace('kural_private') is not null
    and to_regprocedure('kural_private.guard_party_transactions()') is not null,
    'Auth and V0.14 party protection'
  union all
  select 'Financial object names available',
    not exists (select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname in ('public','kural_private') and c.relname like 'financial/_%' escape '/')
    and not exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname in ('public','kural_private')
      and (p.proname like '%financial%' or p.proname='guard_item_unit')),
    'No partial financial deployment'
  union all
  select 'API role RLS settings',
    count(*) = 2 and coalesce(bool_and(not rolbypassrls and not rolsuper),false),
    'Browser roles cannot bypass RLS'
  from pg_roles where rolname in ('anon','authenticated')
  union all
  select 'Migration history permission and shape',
    has_schema_privilege('supabase_migrations','USAGE')
    and has_table_privilege('supabase_migrations.schema_migrations','INSERT')
    and (select count(*)=3 from information_schema.columns where table_schema='supabase_migrations'
      and table_name='schema_migrations' and ((column_name in ('version','name') and udt_name='text')
        or (column_name='statements' and udt_name='_text'))),
    'CLI history table supports version, name and statements'
  union all
  select 'Existing data baseline', true, format('accounts=%s shops=%s members=%s customers=%s suppliers=%s items=%s',
    (select count(*) from auth.users),(select count(*) from public.businesses),
    (select count(*) from public.business_members),(select count(*) from public.parties where kind='customer'),
    (select count(*) from public.parties where kind='supplier'),(select count(*) from public.items))
)
select check_name, case when ok then 'PASS' else 'STOP' end as result, details from checks;

commit;
