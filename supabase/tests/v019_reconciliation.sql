-- Official V0.19 baseline, synthetic and rolled back.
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
select pg_temp.post(jsonb_build_object('kind','purchase','business_date','2026-03-01','party_id',:'supplier',
 'paid_paise',2000000,'payment_method','bank',
 'lines',jsonb_build_array(jsonb_build_object('item_id',:'item','quantity_thousandths',100000,'unit_paise',35000))));
select pg_temp.post(jsonb_build_object('kind','sale','business_date','2026-03-02','party_id',:'customer',
 'paid_paise',500000,'payment_method','cash',
 'lines',jsonb_build_array(jsonb_build_object('item_id',:'item','quantity_thousandths',20000,'unit_paise',45000)))) as sale \gset
select pg_temp.post(jsonb_build_object('kind','collection','business_date','2026-03-03','party_id',:'customer',
 'amount_paise',200000,'payment_method','cash'));
select pg_temp.post('{"kind":"expense","business_date":"2026-03-04","amount_paise":"50000","payment_method":"cash","category":"other"}');
select set_config('test.sale',:'sale',true);
select set_config('test.item',:'item',true);
select set_config('test.customer',:'customer',true);
select set_config('test.supplier',:'supplier',true);
select public.issue_sale_invoice(:'shop',:'sale');
do $$
declare
 shop uuid:=current_setting('test.shop')::uuid;
 sale uuid:=current_setting('test.sale')::uuid;
 item uuid:=current_setting('test.item')::uuid;
 customer uuid:=current_setting('test.customer')::uuid;
 supplier uuid:=current_setting('test.supplier')::uuid;
 dashboard jsonb:=public.financial_dashboard(shop,'2026-03-01','2026-03-04');
 totals jsonb:=dashboard->'periods'->'custom';
 costing jsonb:=public.inventory_cost_report(shop,'2026-03-01','2026-03-04');
 inv jsonb:=public.sale_invoice_document(shop,sale);
 export_row jsonb;
begin
 if (totals->>'sales',totals->>'purchases',dashboard->>'receivable',dashboard->>'payable',totals->>'expenses',
    totals->>'inflow',totals->>'outflow') is distinct from
    ('900000','3500000','200000','1500000','50000','700000','2050000') then
   raise exception 'Dashboard baseline mismatch %',dashboard;
 end if;
 if (costing->>'inventory_paise',costing->>'covered_cogs_paise',costing->>'gross_profit_paise')
   is distinct from ('2800000','700000','200000') then raise exception 'Costing mismatch %',costing; end if;
 if (inv->>'outstanding',inv->>'paid',inv->'snapshot'->>'total')
   is distinct from ('200000','700000','900000') then raise exception 'Invoice mismatch %',inv; end if;
 if (select outstanding_paise from public.financial_activity where id=sale) is distinct from 200000::bigint
 or (select due_paise from public.financial_ledger_history where party_id=customer
    order by business_date desc,posting_number desc limit 1) is distinct from 200000::bigint
 or (select due_paise from public.financial_ledger_history where party_id=supplier limit 1) is distinct from 1500000::bigint
 or (select balance_thousandths from public.financial_stock_history where item_id=item
    order by business_date desc,posting_number desc limit 1) is distinct from 80000::bigint
 or (select status from public.financial_stock_alerts where id=item) is distinct from 'low'
 then raise exception 'Bill, stock movement, alert, or party ledger mismatch'; end if;
 export_row:=public.financial_report_export(shop,'sale','2026-03-01','2026-03-04',customer,item,'sale')->'rows'->0;
 if (export_row->>'total_paise',export_row->>'quantity_thousandths') is distinct from ('900000','20000')
 then raise exception 'Filtered export mismatch %',export_row; end if;
end
$$;
reset role;
insert into public.business_members(business_id,user_id,role) values
 (:'shop','d1900000-0000-4000-8000-000000000002','manager'),
 (:'shop','d1900000-0000-4000-8000-000000000003','viewer');
set local role authenticated;
select set_config('request.jwt.claim.sub','d1900000-0000-4000-8000-000000000002',true);
do $$
declare shop uuid:=current_setting('test.shop')::uuid;
begin
 if public.issue_sale_invoice(shop,current_setting('test.sale')::uuid) is null then raise exception 'Manager cannot access prior invoice'; end if;
 begin
   perform public.save_shop_profile(shop,'Wrong','Wrong','retail','','','','','X','A4','',true,true,true,'keep',null,null);
   raise exception 'Manager changed owner settings';
 exception when insufficient_privilege then null;
 end;
end
$$;
select set_config('request.jwt.claim.sub','d1900000-0000-4000-8000-000000000003',true);
do $$
declare shop uuid:=current_setting('test.shop')::uuid;
begin
 if public.sale_invoice_document(shop,current_setting('test.sale')::uuid) is null then raise exception 'Viewer cannot read invoice'; end if;
 begin
   perform public.issue_sale_invoice(shop,current_setting('test.sale')::uuid);
   raise exception 'Viewer issued invoice';
 exception when insufficient_privilege then null;
 end;
 begin
   perform public.preview_financial_transaction(shop,'{"kind":"expense"}');
   raise exception 'Viewer entered posting workflow';
 exception when insufficient_privilege then null;
 end;
end
$$;
select set_config('request.jwt.claim.sub','d1900000-0000-4000-8000-000000000004',true);
do $$
declare shop uuid:=current_setting('test.shop')::uuid;
begin
 if exists(select 1 from public.parties where business_id=shop)
 or exists(select 1 from public.business_logos where business_id=shop)
 or public.sale_invoice_document(shop,current_setting('test.sale')::uuid) is not null
 or public.financial_dashboard(shop) is not null
 or jsonb_array_length(public.financial_report_export(shop,'sale',null,null,null,null,null)->'rows')<>0
 then raise exception 'Outsider can read business records'; end if;
end
$$;
rollback;
