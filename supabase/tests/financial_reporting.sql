-- Isolated fixture. No changes survive the transaction.
begin;
insert into auth.users(id,aud,role) values
 ('bb010000-0000-4000-8000-000000000001','authenticated','authenticated'),
 ('bb010000-0000-4000-8000-000000000002','authenticated','authenticated');
set local role authenticated;
select set_config('request.jwt.claim.sub','bb010000-0000-4000-8000-000000000001',true);
select public.create_business('bb020000-0000-4000-8000-000000000001','Cost fixture','Test Owner','hardware') as shop \gset
select set_config('test.shop',:'shop',true);
insert into public.items(business_id,name,unit,sale_paise,purchase_paise,low_stock_thousandths)
 values (:'shop','Copper cable','Metre',400,200,18000) returning id as item \gset
select set_config('test.item',:'item',true);
insert into public.items(business_id,name,unit,sale_paise,purchase_paise)
 values (:'shop','Unknown opening cost','Piece',100,50) returning id as unknown \gset
insert into public.parties(business_id,kind,name) values (:'shop','supplier','Test supplier') returning id as supplier \gset
select set_config('test.supplier',:'supplier',true);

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

select pg_temp.post(jsonb_build_object('kind','opening_stock','business_date','2026-02-01',
 'lines',jsonb_build_array(jsonb_build_object('item_id',:'item','quantity_thousandths',10000,'unit_paise',100))));
select pg_temp.post(jsonb_build_object('kind','purchase','business_date','2026-02-02',
 'party_id',:'supplier','paid_paise',0,'lines',jsonb_build_array(jsonb_build_object(
 'item_id',:'item','quantity_thousandths',10000,'unit_paise',220,'discount_mode','fixed','discount_value',20)))) as purchase \gset
select pg_temp.post(jsonb_build_object('kind','sale','business_date','2026-02-03',
 'paid_in_full',true,'payment_method','cash','lines',jsonb_build_array(jsonb_build_object(
 'item_id',:'item','quantity_thousandths',2500,'unit_paise',440,'tax_mode','inclusive','tax_bps',1000)))) as sale \gset
do $$
declare
 shop uuid := current_setting('test.shop')::uuid;
 result jsonb := public.inventory_cost_report(shop,'2026-02-01','2026-02-03');
begin
 if result->>'gross_profit_paise' is distinct from '625'
 or result->>'inventory_paise' is distinct from '2625'
 or result->>'revenue_paise' is distinct from '1000'
 or result->>'covered_cogs_paise' is distinct from '375' then raise exception 'Cost mismatch %',result; end if;
 if (select status from public.financial_stock_alerts where business_id=shop and id=current_setting('test.item')::uuid)
    is distinct from 'low' then raise exception 'Low stock mismatch'; end if;
 if jsonb_array_length(public.financial_report_export(shop,'sale','2026-02-03','2026-02-03',null,null,null)->'rows')<>1 then
   raise exception 'Export filter mismatch';
 end if;
end;
$$;
select pg_temp.post(jsonb_build_object('kind','reversal','business_date','2026-02-04','transaction_id',:'sale','note','Test sale reversal'));
select pg_temp.post(jsonb_build_object('kind','reversal','business_date','2026-02-05','transaction_id',:'purchase','note','Test purchase reversal'));
do $$
declare result jsonb := public.inventory_cost_report(current_setting('test.shop')::uuid,'2026-02-01','2026-02-05');
begin
 if result->>'gross_profit_paise' is distinct from '0' or result->>'inventory_paise' is distinct from '1000'
 then raise exception 'Reversal cost mismatch %',result; end if;
end;
$$;
select pg_temp.post(jsonb_build_object('kind','purchase','business_date','2026-02-01',
 'party_id',:'supplier','paid_paise',0,'lines',jsonb_build_array(jsonb_build_object(
 'item_id',:'item','quantity_thousandths',1000,'unit_paise',900))));
do $$
declare result jsonb := public.inventory_cost_report(current_setting('test.shop')::uuid,'2026-02-01','2026-02-03');
begin
 if result->>'covered_cogs_paise' is distinct from '464' then raise exception 'Backdated replay mismatch %',result; end if;
end;
$$;
select pg_temp.post(jsonb_build_object('kind','opening_stock','business_date','2026-02-05',
 'lines',jsonb_build_array(jsonb_build_object('item_id',:'unknown','quantity_thousandths',1000,'unit_paise',0))));
select pg_temp.post('{"kind":"sale","business_date":"2026-02-06","amount_paise":"500","paid_in_full":true,"payment_method":"cash"}');
update public.items set low_stock_thousandths=100 where id=:'item';
do $$
declare
 shop uuid := current_setting('test.shop')::uuid;
 result jsonb := public.inventory_cost_report(shop,'2026-02-06','2026-02-06');
begin
 if result->>'gross_profit_paise' is not null or result->>'inventory_paise' is not null
    or result->>'covered_count' is distinct from '0' then raise exception 'Missing cost incorrectly valued %',result; end if;
 if (select status from public.financial_stock_alerts where business_id=shop and id=current_setting('test.item')::uuid)
    is distinct from 'available' then raise exception 'Threshold edit did not update stock status'; end if;
end;
$$;

select pg_temp.post(jsonb_build_object('kind','purchase','business_date','2026-02-07',
 'party_id',:'supplier','paid_paise',0,'lines',jsonb_build_array(jsonb_build_object(
 'item_id',:'item','quantity_thousandths',1000,'unit_paise',100,'tax_mode','exclusive','tax_bps',1800))));
select pg_temp.post(jsonb_build_object('kind','sale','business_date','2026-02-08','paid_in_full',true,'payment_method','cash',
 'lines',jsonb_build_array(jsonb_build_object('item_id',:'item','quantity_thousandths',500,'unit_paise',200))));
do $$
declare
 shop uuid := current_setting('test.shop')::uuid;
 result jsonb := public.inventory_cost_report(shop,'2026-02-08','2026-02-08');
 rows jsonb := public.financial_report_export(shop,'sale','2026-02-08','2026-02-08',null,current_setting('test.item')::uuid,'sale')->'rows';
begin
 if result->>'covered_count' is distinct from '0' or result->>'gross_profit_paise' is not null then
   raise exception 'Inferred GST recoverability %',result;
 end if;
 if jsonb_array_length(rows)<>1 or rows->0->>'quantity_thousandths'<>'500' or rows->0->>'unit'<>'Metre'
    or rows->0->>'total_paise'<>'100' then raise exception 'Item-filtered export mismatch %',rows; end if;
 if has_function_privilege('anon','public.inventory_cost_report(uuid,date,date)','EXECUTE')
 or has_function_privilege('anon','public.financial_report_export(uuid,text,date,date,uuid,uuid,text)','EXECUTE')
 then raise exception 'Anonymous report execute access'; end if;
end;
$$;

select set_config('request.jwt.claim.sub','bb010000-0000-4000-8000-000000000002',true);
do $$
declare shop uuid := current_setting('test.shop')::uuid;
begin
 if public.inventory_cost_report(shop,'2026-02-01','2026-02-06') is not null
 or exists (select 1 from public.financial_stock_alerts where business_id=shop)
 or jsonb_array_length(public.financial_report_export(shop,'sale',null,null,null,null,null)->'rows')<>0
 then raise exception 'Cross-business report access'; end if;
end;
$$;
rollback;
