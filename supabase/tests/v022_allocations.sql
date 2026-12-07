-- V0.22 allocation regression, synthetic and rolled back.
begin;
insert into auth.users(id,aud,role) values
 ('d1900000-0000-4000-8000-000000000001','authenticated','authenticated'),
 ('d1900000-0000-4000-8000-000000000002','authenticated','authenticated'),
 ('d1900000-0000-4000-8000-000000000003','authenticated','authenticated'),
 ('d1900000-0000-4000-8000-000000000004','authenticated','authenticated');
set local role authenticated;
select set_config('request.jwt.claim.sub','d1900000-0000-4000-8000-000000000001',true);
select public.create_business('d1910000-0000-4000-8000-000000000001','QA Cement','QA Owner','hardware') as shop \gset
select set_config('test.shop',:'shop',true);
insert into public.items(business_id,name,unit,sale_paise,purchase_paise,low_stock_thousandths)
 values (:'shop','Cement','Bag',45000,35000,80000) returning id as item \gset
insert into public.parties(business_id,kind,name) values (:'shop','customer','QA Customer') returning id as customer \gset
insert into public.parties(business_id,kind,name) values (:'shop','supplier','QA Supplier') returning id as supplier \gset
create function pg_temp.post(payload jsonb) returns uuid language plpgsql as $$
declare
 shop uuid := current_setting('test.shop')::uuid;
 req uuid := gen_random_uuid();
 digest text := public.preview_financial_transaction(shop,payload)->>'confirmation';
 response jsonb;
begin
 perform public.stage_financial_submission(shop,req,payload,digest,(public.financial_submission_status(shop)->>'generation')::uuid);
 response := public.submit_staged_financial_transaction(shop,req);
 if response->>'state' <> 'posted' then raise exception 'Fixture posting rejected: %',response; end if;
 perform public.acknowledge_financial_submission(shop,req);
 return (response->'result'->>'id')::uuid;
end;
$$;


select set_config('test.customer', :'customer', true);
select set_config('test.supplier', :'supplier', true);
select set_config('test.item', :'item', true);
do $$
declare
 shop uuid := current_setting('test.shop')::uuid;
 party uuid;
 side text;
 bill uuid;
 unrelated uuid;
 receipt uuid;
 payment jsonb;
 trade jsonb;
 remaining bigint;
begin
 foreach side in array array['customer','supplier'] loop
   party := current_setting('test.' || side)::uuid;
   trade := jsonb_build_object('business_date','2026-04-01','party_id',party,
      'payment_method','cash','paid_paise',400000);
   if side = 'customer' then
     trade := trade || '{"kind":"sale","amount_paise":1000000}';
   else
     trade := trade || jsonb_build_object('kind','purchase','lines',jsonb_build_array(
       jsonb_build_object('item_id',current_setting('test.item'),'quantity_thousandths',1000,'unit_paise',1000000)));
   end if;
   bill := pg_temp.post(trade);
   unrelated := pg_temp.post(trade);
   payment := jsonb_build_object('kind',case when side='customer' then 'collection' else 'payment' end,
      'business_date','2026-04-02','party_id',party,'amount_paise',300000,'payment_method','cash',
      'allocations',jsonb_build_array(jsonb_build_object('bill_id',bill,'amount_paise',300000)));
   if (select outstanding_paise from public.financial_activity where id=bill)<>600000
      then raise exception 'Wrong initial due'; end if;
   foreach remaining in array array[300000,0] loop
     receipt := pg_temp.post(payment);
     if not exists(select 1 from public.financial_activity where id=bill
        and outstanding_paise=remaining and original_paid_paise=400000
        and status=case when remaining=0 then 'paid' else 'partial' end)
       or not exists(select 1 from public.financial_activity where id=unrelated and outstanding_paise=600000)
       or not exists(select 1 from public.financial_party_balances where business_id=shop
                      and party_id=party and due_paise=remaining+600000)
       then raise exception 'Payment did not reconcile'; end if;
   end loop;
   perform pg_temp.post(jsonb_build_object('kind','reversal','business_date','2026-04-03',
     'transaction_id',receipt,'note','Allocation reversal'));
   if not exists(select 1 from public.financial_activity where id=bill and outstanding_paise=300000)
     then raise exception 'Reversal did not restore outstanding'; end if;
   perform pg_temp.post(payment || '{"allocations":[],"allow_advance":true}');
   if not exists(select 1 from public.financial_activity where id=bill and outstanding_paise=300000)
     or not exists(select 1 from public.financial_party_balances where business_id=shop and party_id=party and advance_paise=300000)
     then raise exception 'Unallocated advance changed a bill'; end if;
 end loop;
end $$;
rollback;
