-- Disposable local database only. Run using psql. Bulk records bypass the engine
-- solely to benchmark read/query shape. All fixture records roll back.
\timing on
begin;
insert into auth.users(id,aud,role) values ('b1000000-0000-4000-8000-000000000001','authenticated','authenticated');
select set_config('request.jwt.claim.sub','b1000000-0000-4000-8000-000000000001',true);
select public.create_business('b1000000-0000-4000-8000-000000000002','Performance fixture','Test Owner','retail') as shop \gset
insert into public.parties(business_id,kind,name) values (:'shop','supplier','Test Supplier') returning id as party \gset
insert into public.items(business_id,name,unit,sale_paise,purchase_paise) values (:'shop','Test Item','Piece',100,50) returning id as item \gset
insert into public.financial_transactions(business_id, posting_number,kind,business_date,party_id,total_paise,paid_paise,cash_delta_paise,created_by)
select :'shop', n, 'purchase', date '2024-01-01' + (n/30), :'party',50,0,0,'b1000000-0000-4000-8000-000000000001'
from generate_series(1,20000) n;
insert into public.financial_stock_movements(business_id,transaction_id,item_id,delta_thousandths)
select business_id,id,:'item',1000 from public.financial_transactions where business_id=:'shop';
insert into public.financial_party_entries(business_id,transaction_id,party_id,due_delta_paise,advance_delta_paise)
select business_id,id,:'party',50,0 from public.financial_transactions where business_id=:'shop';
insert into public.financial_lines(business_id,transaction_id,line_number,item_id,item_name,unit,quantity_thousandths,
 unit_paise,tax_mode,tax_bps,discount_mode,discount_value,discount_paise,tax_paise,total_paise)
select business_id,id,1,:'item','Test Item','Piece',1000,50,'inclusive',0,'fixed',0,0,0,50
from public.financial_transactions where business_id=:'shop';
analyze public.financial_transactions;
analyze public.financial_stock_movements;
analyze public.financial_party_entries;
set local role authenticated;
select 'Bills first page';
explain (analyze, buffers, timing off) select * from public.financial_activity where business_id=:'shop'
order by business_date desc, posting_number desc limit 200;
select 'Bills deep offset';
explain (analyze, buffers, timing off) select * from public.financial_activity where business_id=:'shop'
order by business_date desc, posting_number desc limit 200 offset 19800;
select 'Inventory history first page';
explain (analyze, buffers, timing off) select * from public.financial_stock_history
where business_id=:'shop' and item_id=:'item' order by business_date desc,posting_number desc limit 200;
select 'Supplier ledger first page';
explain (analyze, buffers, timing off) select * from public.financial_ledger_history
where business_id=:'shop' and party_id=:'party' order by business_date desc,posting_number desc limit 200;
select 'Shop summary';
explain (analyze, buffers, timing off) select * from public.financial_summary where business_id=:'shop';
select 'Backdated purchase preview';
explain (analyze, buffers, timing off) select public.preview_financial_transaction(:'shop',jsonb_build_object(
  'kind','purchase','business_date','2024-02-01','party_id',:'party','paid_paise','0',
  'lines',jsonb_build_array(jsonb_build_object('item_id',:'item','quantity_thousandths','1000','unit_paise','50'))));
select 'Bills keyset at deep cursor';
explain (analyze,buffers,timing off) select * from public.financial_activity where business_id=:'shop'
and (business_date < date '2024-01-08' or (business_date = date '2024-01-08' and posting_number < 200))
order by business_date desc,posting_number desc limit 51;
select 'Dashboard custom full history';
explain (analyze,buffers,timing off) select public.financial_dashboard(:'shop','2024-01-01','2026-12-04');
select public.financial_dashboard(:'shop','2024-01-01','2026-12-04')->'periods'->'custom'->>'purchases' = '1000000' as reconciled;
select 'Detailed 20,000-row export';
explain (analyze,buffers,timing off) select public.financial_report_export(:'shop','purchase',null,null,null,null,null);
select jsonb_array_length(public.financial_report_export(:'shop','purchase',null,null,null,null,null)->'rows')=20000 as exported_all;
select 'Weighted average full replay';
explain (analyze,buffers,timing off) select public.inventory_cost_report(:'shop','2024-01-01','2026-12-04');
select public.inventory_cost_report(:'shop','2024-01-01','2026-12-04')->>'inventory_paise' = '1000000' as valued_all;
reset role;
insert into public.financial_transactions(business_id,posting_number,kind,business_date,party_id,total_paise,paid_paise,cash_delta_paise,created_by)
select :'shop',n,'purchase',date '2026-01-13',:'party',50,0,0,'b1000000-0000-4000-8000-000000000001'
from generate_series(20001,25001) n;
set local role authenticated;
select public.financial_report_export(:'shop','purchase',null,null,null,null,null)=jsonb_build_object('too_large',true) as oversized_export_rejected \gset
\if :oversized_export_rejected
  \echo 'PASS: oversized export is rejected without a truncated CSV'
\else
  select 1/0 as oversized_export_must_be_rejected;
\endif
rollback;
