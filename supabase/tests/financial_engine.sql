-- Disposable database only. The entire fixture rolls back.
begin;
insert into auth.users(id,aud,role) values
 ('10000000-0000-4000-8000-000000000031','authenticated','authenticated'),
 ('10000000-0000-4000-8000-000000000032','authenticated','authenticated'),
 ('10000000-0000-4000-8000-000000000033','authenticated','authenticated');

create function pg_temp.check_that(ok boolean, label text) returns void language plpgsql as $$
begin
 if ok is distinct from true then raise exception 'Assertion failed: %',label; end if;
end $$;
create function pg_temp.send(key text, payload jsonb, business uuid default null) returns uuid language sql as $$
 select (public.post_financial_transaction(coalesce(business,current_setting('fin.a')::uuid),md5(key)::uuid,payload,
   public.preview_financial_transaction(coalesce(business,current_setting('fin.a')::uuid),payload)->>'confirmation'
 )->>'id')::uuid
$$;
create function pg_temp.fail(key text, payload jsonb, state text, business uuid default null) returns void language plpgsql as $$
begin
 perform pg_temp.send(key,payload,business);
 raise exception 'Expected SQLSTATE %', state;
exception when others then
 if sqlstate <> state then raise; end if;
end $$;

set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000031';
select set_config('fin.a', public.create_business(md5('fin a')::uuid,'Finance A','Owner A','retail')::text,true);
with created as (
 insert into public.parties(business_id,kind,name) values
  (current_setting('fin.a')::uuid,'customer','Test Customer'),
  (current_setting('fin.a')::uuid,'supplier','Test Supplier'),
  (current_setting('fin.a')::uuid,'customer','No Activity')
 returning id,name
)
select set_config(case name when 'Test Customer' then 'fin.customer'
 when 'Test Supplier' then 'fin.supplier' else 'fin.noactivity' end,id::text,true) from created;
with created as (
 insert into public.items(business_id,name,unit,sale_paise,purchase_paise)
 values(current_setting('fin.a')::uuid,'Test Bag','Bag',2000,1000)
 returning id
) select set_config('fin.item',id::text,true) from created;

select set_config('fin.openstock',pg_temp.send('opening-stock', jsonb_build_object(
 'kind','opening_stock','business_date','2026-01-10','lines',jsonb_build_array(jsonb_build_object(
 'item_id',current_setting('fin.item'),'quantity_thousandths',10000,'unit_paise',1000))))::text,true);
do $$
begin
 begin
  update public.items set unit='Changed' where id=current_setting('fin.item')::uuid;
  raise exception 'Expected unit lock';
 exception when check_violation then null; end;
 begin
  update public.items set has_stock_movements=false where id=current_setting('fin.item')::uuid;
  raise exception 'Expected marker permission denial';
 exception when insufficient_privilege then null; end;
end $$;
update public.items set sale_paise=2100, purchase_paise=1050 where id=current_setting('fin.item')::uuid;
select pg_temp.check_that((select sale_paise=2100 and purchase_paise=1050 and unit='Bag'
  from public.items where id=current_setting('fin.item')::uuid),'price changes remain available');
select pg_temp.fail('opening-stock-duplicate', jsonb_build_object(
 'kind','opening_stock','business_date','2026-01-10','lines',jsonb_build_array(jsonb_build_object(
 'item_id',current_setting('fin.item'),'quantity_thousandths',10000,'unit_paise',1000))), '23514');

select set_config('fin.customer_open',pg_temp.send('opening-customer',jsonb_build_object(
 'kind','opening_balance','business_date','2026-01-01','amount_paise',700,'party_id',current_setting('fin.customer')))::text,true);
select pg_temp.send('opening-supplier',jsonb_build_object(
 'kind','opening_balance','business_date','2026-01-01','amount_paise',800,'party_id',current_setting('fin.supplier')));
select pg_temp.fail('opening-customer-duplicate',jsonb_build_object(
 'kind','opening_balance','business_date','2026-01-01','amount_paise',700,'party_id',current_setting('fin.customer')), '23514');

select set_config('fin.purchase',pg_temp.send('purchase',jsonb_build_object(
 'kind','purchase','business_date','2026-01-11','party_id',current_setting('fin.supplier'),
 'paid_paise',1000,'payment_method','cash','expected_total_paise',6000,
 'lines',jsonb_build_array(jsonb_build_object('item_id',current_setting('fin.item'),'quantity_thousandths',3000,'unit_paise',2000))))::text,true);

select set_config('fin.sale',pg_temp.send('credit-sale',jsonb_build_object(
 'kind','sale','business_date','2026-01-12','party_id',current_setting('fin.customer'),
 'paid_paise',0,'expected_total_paise',4000,'lines',jsonb_build_array(jsonb_build_object(
 'item_id',current_setting('fin.item'),'quantity_thousandths',2000,'unit_paise',2000))))::text,true);

select set_config('fin.partial',pg_temp.send('partial',jsonb_build_object(
 'kind','sale','business_date','2026-01-13','party_id',current_setting('fin.customer'),
 'paid_paise',195,'payment_method','upi','expected_total_paise',1195,'lines',jsonb_build_array(jsonb_build_object(
 'item_id',current_setting('fin.item'),'quantity_thousandths',1125,'unit_paise',1000,
 'discount_value',100,'tax_mode','exclusive','tax_bps',1800))))::text,true);
select pg_temp.check_that((select total_paise=1195 and tax_paise=182 and discount_paise=113 from public.financial_lines
 where transaction_id=current_setting('fin.partial')::uuid),'fractional quantity, discount and tax round deterministically');
select set_config('fin.cash', pg_temp.send('cash', '{"kind":"sale","business_date":"2026-01-13","amount_paise":"1250","paid_paise":"1250","expected_total_paise":"1250","payment_method":"cash"}')::text,true);
select pg_temp.check_that(pg_temp.send('cash', '{"kind":"sale","business_date":"2026-01-13","amount_paise":"1250","paid_paise":"1250","expected_total_paise":"1250","payment_method":"cash"}')=current_setting('fin.cash')::uuid,'idempotent retry');
select pg_temp.fail('cash','{"kind":"sale","business_date":"2026-01-13","amount_paise":"1200","paid_paise":"1200","expected_total_paise":"1200","payment_method":"cash"}','22023');
select pg_temp.check_that((select quantity_thousandths=9875 from public.financial_inventory_balances),'cash amount-only sale has no stock impact');
select pg_temp.fail('reverse-opening-would-negative',jsonb_build_object(
 'kind','reversal','business_date','2026-01-13','note','Test correction','transaction_id',current_setting('fin.openstock')), '23514');
select pg_temp.fail('walk-in-credit','{"kind":"sale","business_date":"2026-01-13","amount_paise":100,"paid_paise":0,"expected_total_paise":100}','22023');
select pg_temp.fail('overpaid-sale','{"kind":"sale","business_date":"2026-01-13","amount_paise":100,"paid_paise":101,"expected_total_paise":100,"payment_method":"cash"}','22023');
select pg_temp.fail('oversized-cash','{"kind":"expense","business_date":"2026-01-13","amount_paise":"9223372036854775808","payment_method":"cash","category":"rent"}','22023');
select pg_temp.fail('oversized-line',jsonb_build_object(
 'kind','sale','business_date','2026-01-13','paid_paise',0,'expected_total_paise',1,
 'lines',jsonb_build_array(jsonb_build_object('item_id',current_setting('fin.item'),'quantity_thousandths',1000000000,'unit_paise',1000000000000))), '22023');

select pg_temp.fail('backdated-negative',jsonb_build_object(
 'kind','sale','business_date','2026-01-08','party_id',current_setting('fin.noactivity'),
 'paid_paise',0,'expected_total_paise',2000,'lines',jsonb_build_array(jsonb_build_object(
 'item_id',current_setting('fin.item'),'quantity_thousandths',1000,'unit_paise',2000))), '23514');
select pg_temp.fail('insufficient',jsonb_build_object(
 'kind','sale','business_date','2026-01-13','party_id',current_setting('fin.noactivity'),
 'paid_paise',0,'expected_total_paise',20000,'lines',jsonb_build_array(jsonb_build_object(
 'item_id',current_setting('fin.item'),'quantity_thousandths',10000,'unit_paise',2000))), '23514');
select pg_temp.check_that((select not has_transactions from public.parties where id=current_setting('fin.noactivity')::uuid),'failed posting rolls back party lock');

select set_config('fin.collection',pg_temp.send('fifo-collection',jsonb_build_object(
 'kind','collection','business_date','2026-01-14','party_id',current_setting('fin.customer'),
 'amount_paise',1000,'payment_method','upi'))::text,true);
select pg_temp.check_that((select delta_paise=700 from public.financial_allocations
 where transaction_id=current_setting('fin.collection')::uuid and bill_id=current_setting('fin.customer_open')::uuid),'FIFO pays opening balance first');
select pg_temp.check_that((select delta_paise=300 from public.financial_allocations
 where transaction_id=current_setting('fin.collection')::uuid and bill_id=current_setting('fin.sale')::uuid),'FIFO applies rest to first sale');
select pg_temp.fail('reverse-bill-in-use',jsonb_build_object(
 'kind','reversal','business_date','2026-01-14','note','Test','transaction_id',current_setting('fin.sale')), '23514');
select pg_temp.send('manual-collection',jsonb_build_object(
 'kind','collection','business_date','2026-01-14','party_id',current_setting('fin.customer'),
 'amount_paise',500,'payment_method','cash','allocations',jsonb_build_array(jsonb_build_object(
 'bill_id',current_setting('fin.partial'),'amount_paise',500))));

select pg_temp.fail('accidental-excess',jsonb_build_object(
 'kind','collection','business_date','2026-01-15','party_id',current_setting('fin.customer'),
 'amount_paise',5000,'payment_method','cash'), 'PT409');
select set_config('fin.advance',pg_temp.send('confirmed-advance',jsonb_build_object(
 'kind','collection','business_date','2026-01-15','party_id',current_setting('fin.customer'),
 'amount_paise',2000,'payment_method','cash','allocations','[]'::jsonb,'allow_advance',true))::text,true);
select set_config('fin.application',pg_temp.send('advance-application',jsonb_build_object(
 'kind','apply_advance','business_date','2026-01-16','party_id',current_setting('fin.customer'),
 'amount_paise',600,'advance_source_id',current_setting('fin.advance')))::text,true);

select pg_temp.check_that((select due_paise=3600 and advance_paise=1400 from public.financial_party_balances
 where party_id=current_setting('fin.customer')::uuid),'receivable and separate advance reconcile');
select pg_temp.check_that((select cash_delta_paise=0 and paid_paise=0 from public.financial_transactions
 where id=current_setting('fin.application')::uuid),'advance application records no additional cash');
select pg_temp.fail('reverse-advance-in-use',jsonb_build_object(
 'kind','reversal','business_date','2026-01-16','note','Test','transaction_id',current_setting('fin.advance')), '23514');
select pg_temp.send('reverse-application',jsonb_build_object(
 'kind','reversal','business_date','2026-01-17','note','Test correction','transaction_id',current_setting('fin.application')));
select pg_temp.fail('reverse-before-dependent',jsonb_build_object(
 'kind','reversal','business_date','2026-01-16','note','Test','transaction_id',current_setting('fin.advance')), '23514');
select pg_temp.send('reverse-advance',jsonb_build_object(
 'kind','reversal','business_date','2026-01-17','note','Test correction','transaction_id',current_setting('fin.advance')));
select pg_temp.fail('duplicate-reversal',jsonb_build_object(
 'kind','reversal','business_date','2026-01-17','note','Test','transaction_id',current_setting('fin.advance')), '23514');
select pg_temp.check_that((select due_paise=4200 and advance_paise=0 from public.financial_party_balances
 where party_id=current_setting('fin.customer')::uuid),'advance reversals restore balances');

select set_config('fin.supplier_payment',pg_temp.send('supplier-payment',jsonb_build_object(
 'kind','payment','business_date','2026-01-14','party_id',current_setting('fin.supplier'),
 'amount_paise',1500,'payment_method','bank'))::text,true);
select pg_temp.check_that((select due_paise=4300 from public.financial_party_balances
 where party_id=current_setting('fin.supplier')::uuid),'supplier payment adjusts payable');
select pg_temp.fail('reverse-allocated-purchase',jsonb_build_object(
 'kind','reversal','business_date','2026-01-17','note','Test','transaction_id',current_setting('fin.purchase')),'23514');
select pg_temp.send('reverse-supplier-payment',jsonb_build_object(
 'kind','reversal','business_date','2026-01-17','note','Test correction','transaction_id',current_setting('fin.supplier_payment')));
select pg_temp.send('reverse-purchase',jsonb_build_object(
 'kind','reversal','business_date','2026-01-17','note','Test correction','transaction_id',current_setting('fin.purchase')));
select pg_temp.check_that((select due_paise=800 from public.financial_party_balances
 where party_id=current_setting('fin.supplier')::uuid),'purchase reversal restores payable');
select pg_temp.check_that((select quantity_thousandths=6875 from public.financial_inventory_balances),'purchase reversal restores stock');
select pg_temp.send('reverse-sale',jsonb_build_object(
 'kind','reversal','business_date','2026-01-17','note','Test correction','transaction_id',current_setting('fin.cash')));
select pg_temp.send('expense','{"kind":"expense","business_date":"2026-01-17","amount_paise":90,"payment_method":"cash","category":"rent"}');

select pg_temp.check_that((select sum(cash_delta_paise)=1605 from public.financial_transactions),'net cash includes expense and never double-counts advances');
select pg_temp.check_that(not exists (
 select 1 from public.financial_party_balances p
 where p.due_paise <> coalesce((
   select sum(b.outstanding_paise) from public.financial_bill_balances b where b.party_id=p.party_id
 ),0)
),'bill amounts, allocations and ledger reconcile');
select pg_temp.check_that((select i.quantity_thousandths = (
  select sum(l.quantity_thousandths * case t.kind when 'sale' then -1 else 1 end)
  from public.financial_lines l join public.financial_transactions t on t.id = l.transaction_id
  where l.item_id = i.item_id and not exists (
    select 1 from public.financial_transactions r where r.reverses_id = t.id
  )
) from public.financial_inventory_balances i),'stock reconciles with unreversed line quantities');
select pg_temp.check_that((select count(*) from public.financial_transactions)=(select count(*) from public.financial_audit_events),'each posting has one audit event');
select pg_temp.check_that(not exists (
 select 1 from public.financial_transactions t where t.kind in ('sale','purchase','opening_stock')
 and exists (select 1 from public.financial_lines l where l.transaction_id=t.id)
 and t.total_paise<>(select sum(total_paise) from public.financial_lines l where l.transaction_id=t.id)
),'transaction totals equal immutable line totals');

select set_config('fin.supplier_advance',pg_temp.send('supplier-advance',jsonb_build_object(
 'kind','payment','business_date','2026-01-18','party_id',current_setting('fin.supplier'),
 'amount_paise',200,'payment_method','bank','allocations','[]'::jsonb,'allow_advance',true))::text,true);
select set_config('fin.supplier_use',pg_temp.send('supplier-use-advance',jsonb_build_object(
 'kind','apply_advance','business_date','2026-01-18','party_id',current_setting('fin.supplier'),
 'amount_paise',100,'advance_source_id',current_setting('fin.supplier_advance')))::text,true);
select pg_temp.check_that((select due_paise=700 and advance_paise=100 from public.financial_party_balances
 where party_id=current_setting('fin.supplier')::uuid),'supplier advance reconciles separately from payable');
select pg_temp.check_that((select sum(cash_delta_paise)=1405 from public.financial_transactions),'supplier advance application adds no cash movement');

update public.parties set archived=true where id=current_setting('fin.customer')::uuid;
select pg_temp.fail('archived-sale',jsonb_build_object(
 'kind','sale','business_date','2026-01-17','party_id',current_setting('fin.customer'),
 'amount_paise',100,'paid_paise',0,'expected_total_paise',100),'22023');
do $$
begin
 begin
  update public.parties set name='Attempted change' where id=current_setting('fin.customer')::uuid;
  raise exception 'Expected party edit guard';
 exception when check_violation then null; end;
end $$;
with removed as (delete from public.parties where id=current_setting('fin.customer')::uuid returning id)
select pg_temp.check_that((select count(*)=0 from removed),'protected party cannot be removed');

set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000032';
select set_config('fin.b', public.create_business(md5('fin b')::uuid,'Finance B','Owner B','retail')::text,true);
select pg_temp.check_that((select count(*)=0 from public.financial_transactions),'other shop cannot read transactions');
select pg_temp.check_that((select count(*)=0 from public.financial_inventory_balances),'other shop cannot read stock view');
select pg_temp.fail('cross-shop','{"kind":"expense","business_date":"2026-01-17","amount_paise":90,"payment_method":"cash","category":"rent"}','42501');
select pg_temp.fail('cross-reference',jsonb_build_object(
 'kind','sale','business_date','2026-01-17','party_id',current_setting('fin.customer'),
 'amount_paise',100,'paid_paise',0,'expected_total_paise',100),'22023',current_setting('fin.b')::uuid);
select pg_temp.fail('cross-item',jsonb_build_object(
 'kind','sale','business_date','2026-01-17','paid_paise',2000,'payment_method','cash','expected_total_paise',2000,
 'lines',jsonb_build_array(jsonb_build_object('item_id',current_setting('fin.item'),'quantity_thousandths',1000,'unit_paise',2000))),
 '22023',current_setting('fin.b')::uuid);
reset role;
insert into public.business_members(business_id,user_id,role)
 values(current_setting('fin.a')::uuid,'10000000-0000-4000-8000-000000000033','viewer');

set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000033';
select pg_temp.check_that((select count(*)>0 from public.financial_transactions),'viewer can read member shop');
select pg_temp.fail('viewer-expense','{"kind":"expense","business_date":"2026-01-17","amount_paise":90,"payment_method":"cash","category":"rent"}','42501');
do $$
begin
 begin
  update public.financial_transactions set note='Overwrite';
  raise exception 'Expected permission denial';
 exception when insufficient_privilege then null; end;
end $$;
reset role;

update public.business_members set role='manager' where user_id='10000000-0000-4000-8000-000000000033';
set local role authenticated;
select pg_temp.check_that(pg_temp.send('manager-expense','{"kind":"expense","business_date":"2026-01-17","amount_paise":90,"payment_method":"cash","category":"rent"}') is not null,'manager can post');
reset role;
update public.business_members set active=false where user_id='10000000-0000-4000-8000-000000000033';
set local role authenticated;
select pg_temp.check_that((select count(*)=0 from public.financial_transactions),'revoked membership loses read access');
select pg_temp.fail('revoked-expense','{"kind":"expense","business_date":"2026-01-17","amount_paise":90,"payment_method":"cash","category":"rent"}','42501');
reset role;

do $$
begin
 begin
  update public.financial_audit_events set action='reverse';
  raise exception 'Expected immutable audit';
 exception when insufficient_privilege then null; end;
end $$;
-- An opening movement followed only by its reversal still locks the unit.
set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000031';
with created as (
 insert into public.items(business_id,name,unit,sale_paise,purchase_paise)
 values(current_setting('fin.a')::uuid,'Unit lock after reversal','Piece',100,100) returning id
) select set_config('fin.lock_item',id::text,true) from created;
select set_config('fin.lock_opening',pg_temp.send('lock-opening',jsonb_build_object(
 'kind','opening_stock','business_date','2026-01-21','lines',jsonb_build_array(jsonb_build_object(
 'item_id',current_setting('fin.lock_item'),'quantity_thousandths',1000,'unit_paise',100))))::text,true);
select pg_temp.send('lock-reversal',jsonb_build_object(
 'kind','reversal','business_date','2026-01-22','note','Test','transaction_id',current_setting('fin.lock_opening')));
select pg_temp.check_that((select quantity_thousandths=0 from public.financial_inventory_balances
 where item_id=current_setting('fin.lock_item')::uuid),'reversed opening leaves no stock');
do $$
begin
 begin
  update public.items set unit='Box' where id=current_setting('fin.lock_item')::uuid;
  raise exception 'Expected permanent unit lock';
 exception when check_violation then null; end;
end $$;
reset role;

-- Synthetic backlog at the historical ceiling, followed by a later credit.
-- Seed it directly to exercise the boundary without posting a thousand RPCs.
insert into public.financial_transactions (business_id,posting_number,kind,business_date,party_id,total_paise,paid_paise,cash_delta_paise,created_by)
select current_setting('fin.a')::uuid,100000+n,'opening_balance',
  case when n=1001 then date '2026-02-05' else date '2026-02-01' end,
  current_setting('fin.noactivity')::uuid,1000000000000,0,0,'10000000-0000-4000-8000-000000000031'
from generate_series(1,1001) n;
insert into public.financial_party_entries
select business_id,id,party_id,
  case when posting_number=101001 then -1000000000000 else 1000000000000 end,
  case when posting_number=101001 then -1000000000000 else 1000000000000 end
from public.financial_transactions where business_id=current_setting('fin.a')::uuid and posting_number between 100001 and 101001;
set local role authenticated;
select pg_temp.fail('past-due-cap',jsonb_build_object(
 'kind','sale','business_date','2026-02-02','party_id',current_setting('fin.noactivity'),
 'amount_paise',1,'paid_paise',0,'expected_total_paise',1),'23514');
select pg_temp.fail('past-advance-cap',jsonb_build_object(
 'kind','collection','business_date','2026-02-02','party_id',current_setting('fin.noactivity'),
 'amount_paise',1,'payment_method','cash','allocations','[]'::jsonb,'allow_advance',true),'23514');
select pg_temp.check_that((select due_paise=999000000000000 and advance_paise=999000000000000
 from public.financial_party_balances where party_id=current_setting('fin.noactivity')::uuid),
 'historical ceiling failures leave valid current balances unchanged');
reset role;
do $$
begin
 begin
  perform kural_private.financial_party_quote(current_setting('fin.a')::uuid,
    current_setting('fin.noactivity')::uuid, date '2026-01-01', -1, 0);
  raise exception 'Expected historical negative due rejection';
 exception when check_violation then null; end;
 begin
  perform kural_private.financial_party_quote(current_setting('fin.a')::uuid,
    current_setting('fin.noactivity')::uuid, date '2026-01-01', 0, -1);
  raise exception 'Expected historical negative advance rejection';
 exception when check_violation then null; end;
end $$;

set local role anon;
select pg_temp.fail('anonymous','{"kind":"expense","business_date":"2026-01-17","amount_paise":90,"payment_method":"cash","category":"rent"}','42501');
reset role;

rollback;
