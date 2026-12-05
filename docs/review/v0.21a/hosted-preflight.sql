-- Read only. Run in the SQL Editor for project zvwiiydzkfppjoljabby.
-- An error on a missing expected relation is a STOP for this preflight.
begin transaction read only;
with app_tables(name) as (
  values ('profiles'), ('businesses'), ('business_members'),
         ('business_settings'), ('parties'), ('items')
), checks(check_name, result, details) as (
  select '01 PostgreSQL', case when current_setting('server_version_num')::int >= 170000 then 'PASS' else 'REVIEW' end,
    to_jsonb(current_setting('server_version'))
  union all
  select '02 migration history',
    case when array_agg(version order by version) = array['20261203000100','20261203000200'] then 'PASS' else 'STOP' end,
    coalesce(jsonb_agg(version order by version), '[]')
  from supabase_migrations.schema_migrations
  union all
  select '03 RLS and baseline policies',
    case when count(*) = 6 and coalesce(bool_and(c.relrowsecurity and exists
      (select 1 from pg_policy p where p.polrelid=c.oid)),false) then 'PASS' else 'STOP' end,
    coalesce(jsonb_object_agg(t.name,jsonb_build_object('enabled',c.relrowsecurity,
      'policies',(select count(*) from pg_policy p where p.polrelid=c.oid))), '{}')
  from app_tables t join pg_class c on c.oid=to_regclass('public.'||t.name) and c.relkind='r'
  union all
  select '04 browser roles',
    case when count(*) = 2 and coalesce(bool_and(not rolbypassrls and not rolsuper),false) then 'PASS' else 'STOP' end,
    coalesce(jsonb_object_agg(rolname, jsonb_build_object('bypass_rls',rolbypassrls,'superuser',rolsuper)), '{}')
  from pg_roles where rolname in ('anon','authenticated')
  union all
  select '05 counts', 'INFO', jsonb_build_object(
    'accounts',(select count(*) from auth.users),'identities',(select count(*) from auth.identities),
    'shops',(select count(*) from public.businesses),'members',(select count(*) from public.business_members),
    'active_members',(select count(*) from public.business_members where active),
    'customers',(select count(*) from public.parties where kind='customer'),
    'suppliers',(select count(*) from public.parties where kind='supplier'),
    'items',(select count(*) from public.items),'settings',(select count(*) from public.business_settings))
  union all
  select '06 active owners and linked Auth users',
    case when x.no_single_owner=0 and x.orphan_identities=0 and x.orphan_memberships=0 then 'PASS' else 'STOP' end,
    to_jsonb(x)
  from (select
    (select count(*) from public.businesses b where (select count(*) from public.business_members m
       where m.business_id=b.id and m.active and m.role='owner')<>1) no_single_owner,
    (select count(*) from auth.identities i where not exists(select 1 from auth.users u where u.id=i.user_id)) orphan_identities,
    (select count(*) from public.business_members m where not exists(select 1 from auth.users u where u.id=m.user_id)) orphan_memberships) x
  union all
  select '07 catalog relationships',
    case when x.orphan_parties=0 and x.orphan_items=0 and x.missing_settings=0 then 'PASS' else 'STOP' end,
    to_jsonb(x)
  from (select
    (select count(*) from public.parties p where not exists(select 1 from public.businesses b where b.id=p.business_id)) orphan_parties,
    (select count(*) from public.items i where not exists(select 1 from public.businesses b where b.id=i.business_id)) orphan_items,
    (select count(*) from public.businesses b where not exists(select 1 from public.business_settings s where s.business_id=b.id)) missing_settings) x
  union all
  select '08 migration prerequisites',
    case when to_regprocedure('auth.uid()') is not null and
      to_regprocedure('kural_private.guard_party_transactions()') is not null and
      to_regclass('public.financial_transactions') is null and
      to_regclass('public.sale_invoices') is null
      then 'PASS' else 'STOP' end,
    jsonb_build_object('auth_uid',to_regprocedure('auth.uid()') is not null,
      'party_guard',to_regprocedure('kural_private.guard_party_transactions()') is not null,
      'financial_table_present',to_regclass('public.financial_transactions') is not null,
      'invoice_table_present',to_regclass('public.sale_invoices') is not null)
  union all
  select '09 Storage and managed schema customizations', 'INFO', jsonb_build_object(
    'buckets',(select count(*) from storage.buckets),'objects',(select count(*) from storage.objects),
    'auth_storage_policies',(select count(*) from pg_policies where schemaname in ('auth','storage')),
    'auth_storage_user_triggers',(select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid
      join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('auth','storage') and not t.tgisinternal))
  union all
  select '10 schema and extension inventory', 'INFO',
    jsonb_build_object('schemas',(select jsonb_agg(nspname order by nspname) from pg_namespace where nspname !~ '^pg_' and nspname <> 'information_schema'),
      'extensions',(select jsonb_object_agg(extname,extversion) from pg_extension))
)
select check_name, result, details from checks order by check_name;
rollback;
