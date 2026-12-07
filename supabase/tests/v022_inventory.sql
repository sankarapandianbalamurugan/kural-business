-- V0.22 stock regression, synthetic and rolled back.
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

select set_config('test.item', :'item', true);
select set_config('test.supplier', :'supplier', true);
select set_config('test.customer', :'customer', true);
do $$
declare
 shop uuid := current_setting('test.shop')::uuid;
 item uuid := current_setting('test.item')::uuid;
 supplier uuid := current_setting('test.supplier')::uuid;
 draft jsonb;
 detail text;
begin
 draft := jsonb_build_object('kind','opening_stock','business_date','2026-03-01',
   'lines',jsonb_build_array(jsonb_build_object('item_id',item,'quantity_thousandths',150000,'unit_paise',100)));
 perform public.preview_financial_transaction(shop,draft);
 if exists(select 1 from public.financial_stock_history where item_id=item) then
   raise exception 'Opening stock draft changed inventory';
 end if;
 perform pg_temp.post(draft);
 if (select balance_thousandths from public.financial_stock_history where item_id=item)
    is distinct from 150000::bigint then raise exception 'Opening stock not persisted'; end if;
 perform pg_temp.post(jsonb_build_object('kind','purchase','business_date','2026-03-03','party_id',supplier,'paid_paise',0,
   'lines',jsonb_build_array(jsonb_build_object('item_id',item,'quantity_thousandths',2000000,'unit_paise',100))));
 draft := jsonb_build_object('kind','sale','business_date','2026-03-04','party_id',current_setting('test.customer'),'payment_method','cash','paid_paise',10000,
   'lines',jsonb_build_array(jsonb_build_object('item_id',item,'quantity_thousandths',100000,'unit_paise',100)));
 perform pg_temp.post(draft);
 if (select array_agg(balance_thousandths order by business_date,posting_number)
     from public.financial_stock_history where item_id=item)
    is distinct from array[150000,2150000,2050000]::bigint[]
    then raise exception 'Stock history differs from 150, 2150, 2050'; end if;
 begin
   perform public.preview_financial_transaction(shop,
     jsonb_set(jsonb_set(draft,'{business_date}','"2026-03-02"'),'{lines,0,quantity_thousandths}','151000'));
   raise exception 'Overdrawn historical sale accepted';
 exception when check_violation then
   get stacked diagnostics detail = pg_exception_detail;
   if detail::jsonb->>'on_date_thousandths' is distinct from '150000'
      or detail::jsonb->>'safe_thousandths' is distinct from '150000'
      then raise exception 'Incorrect stock diagnostic: %', detail; end if;
 end;
 begin
   perform public.preview_financial_transaction(shop,
     jsonb_set(jsonb_set(draft,'{business_date}','"2026-03-03"'),'{lines,0,quantity_thousandths}','2100000'));
   raise exception 'Sale depleting later movements accepted';
 exception when check_violation then
   get stacked diagnostics detail = pg_exception_detail;
   if detail::jsonb->>'on_date_thousandths' is distinct from '2150000'
      or detail::jsonb->>'safe_thousandths' is distinct from '2050000'
      then raise exception 'Incorrect future stock diagnostic: %', detail; end if;
 end;

end $$;
rollback;
