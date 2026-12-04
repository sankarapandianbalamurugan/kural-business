begin read only;
-- Included inside the generated transactions and used as the post-deployment check.
with expected_tables(name) as (
  values ('financial_transactions'), ('financial_lines'), ('financial_party_entries'),
    ('financial_allocations'), ('financial_stock_movements'), ('financial_audit_events')
), expected_views(name) as (
  values ('financial_bill_balances'), ('financial_party_balances'), ('financial_inventory_balances'),
    ('financial_activity'), ('financial_available_advances'), ('financial_stock_history'),
    ('financial_ledger_history'), ('financial_summary')
), expected_rpcs(signature) as (
  values ('preview_financial_transaction(uuid,jsonb)'), ('financial_submission_status(uuid)'),
    ('stage_financial_submission(uuid,uuid,jsonb,text,uuid)'), ('submit_staged_financial_transaction(uuid,uuid)'),
    ('acknowledge_financial_submission(uuid,uuid)')
), checks(check_name, ok) as (
  select 'Financial tables, read policies, immutable writes and grants', count(*) = 6 and coalesce(bool_and(
    c.relrowsecurity
    and has_table_privilege('authenticated', c.oid, 'SELECT')
    and not has_table_privilege('authenticated', c.oid, 'INSERT,UPDATE,DELETE,TRUNCATE')
    and not has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
    and exists (select 1 from pg_policies p where p.schemaname='public' and p.tablename=t.name
      and p.policyname='financial_member_read' and p.cmd='SELECT' and p.roles=array['authenticated']::name[])
    and (select count(*) from pg_policies p where p.schemaname='public' and p.tablename=t.name)=1
    and exists (select 1 from pg_trigger g where g.tgrelid=c.oid and g.tgname='financial_immutable'
      and g.tgenabled='O')
  ),false)
  from expected_tables t join pg_class c on c.oid=to_regclass('public.'||t.name)
  union all
  select 'Invoker views and read-only grants', count(*)=8 and coalesce(bool_and(
    'security_invoker=true'=any(c.reloptions)
    and has_table_privilege('authenticated',c.oid,'SELECT')
    and not has_table_privilege('authenticated',c.oid,'INSERT,UPDATE,DELETE,TRUNCATE')
    and not has_table_privilege('anon',c.oid,'SELECT')),false)
  from expected_views v join pg_class c on c.oid=to_regclass('public.'||v.name) and c.relkind='v'
  union all
  select 'Only authenticated users can call the approved RPCs', count(*)=5 and coalesce(bool_and(
    has_function_privilege('authenticated',p.oid,'EXECUTE')
    and not has_function_privilege('anon',p.oid,'EXECUTE')
    and not has_function_privilege('service_role',p.oid,'EXECUTE')),false)
  from expected_rpcs r join pg_proc p on p.oid=to_regprocedure('public.'||r.signature)
  union all
  select 'Direct posting unavailable to browser and service roles',
    to_regprocedure('public.post_financial_transaction(uuid,uuid,jsonb,text)') is null
    and to_regprocedure('kural_private.post_financial_transaction(uuid,uuid,jsonb,text)') is not null
    and not has_function_privilege('authenticated','kural_private.post_financial_transaction(uuid,uuid,jsonb,text)','EXECUTE')
    and not has_function_privilege('anon','kural_private.post_financial_transaction(uuid,uuid,jsonb,text)','EXECUTE')
    and not has_function_privilege('service_role','kural_private.post_financial_transaction(uuid,uuid,jsonb,text)','EXECUTE')
  union all
  select 'Recovery state is private and protected',
    exists (select 1 from pg_class where oid=to_regclass('kural_private.financial_pending') and relrowsecurity)
    and not has_table_privilege('authenticated','kural_private.financial_pending','SELECT,INSERT,UPDATE,DELETE')
    and not has_table_privilege('anon','kural_private.financial_pending','SELECT,INSERT,UPDATE,DELETE')
  union all
  select 'History recorded for V0.13 through V0.15', count(*)=5
  from supabase_migrations.schema_migrations
  where version in ('20261203000100','20261203000200','20261203000300','20261203000400','20261203000500')
  union all
  select 'Transaction, audit and receipt coverage', not exists (
    select 1 from public.financial_transactions t
    left join public.financial_audit_events a on (a.business_id,a.transaction_id)=(t.business_id,t.id)
    left join kural_private.financial_requests r on (r.business_id,r.transaction_id)=(t.business_id,t.id)
    where a.transaction_id is null or r.transaction_id is null or a.actor_id <> r.actor_id)
  union all
  select 'Historical stock and party limits', not exists (
    select 1 from public.financial_stock_history where balance_thousandths not between 0 and 1000000000000000)
    and not exists (select 1 from public.financial_ledger_history
      where due_paise < 0 or advance_paise < 0)
  union all
  select 'Bill allocations and receivables reconcile', not exists (
    select 1 from public.financial_bill_balances where outstanding_paise < 0)
    and not exists (
      select 1 from public.financial_party_balances p
      left join (select business_id,party_id,sum(outstanding_paise) due from public.financial_bill_balances
        group by business_id,party_id) b using(business_id,party_id)
      where p.due_paise <> coalesce(b.due,0))
  union all
  select 'Inventory and movement history reconcile', not exists (
    select 1 from public.financial_inventory_balances i
    join (select distinct on (business_id,item_id) business_id,item_id,balance_thousandths
      from public.financial_stock_history order by business_id,item_id,business_date desc,posting_number desc) m
    using(business_id,item_id) where i.quantity_thousandths <> m.balance_thousandths)
)
select check_name,case when ok then 'PASS' else 'STOP' end as result from checks order by check_name;

select format('accounts=%s shops=%s members=%s customers=%s suppliers=%s items=%s',
  (select count(*) from auth.users),(select count(*) from public.businesses),
  (select count(*) from public.business_members),(select count(*) from public.parties where kind='customer'),
  (select count(*) from public.parties where kind='supplier'),(select count(*) from public.items)) as existing_data_counts;
commit;
