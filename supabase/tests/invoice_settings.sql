begin;
insert into auth.users(id,aud,role) values
 ('d0100000-0000-4000-8000-000000000001','authenticated','authenticated'),
 ('d0100000-0000-4000-8000-000000000002','authenticated','authenticated');
set local role authenticated;
select set_config('request.jwt.claim.sub','d0100000-0000-4000-8000-000000000001',true);
select public.create_business('d0200000-0000-4000-8000-000000000001','Original Shop','Test Owner','hardware') as shop \gset
select set_config('test.shop',:'shop',true);
insert into public.parties(business_id,kind,name) values (:'shop','customer','காவிரி') returning id as customer \gset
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
select public.save_shop_profile(:'shop','Original Shop','Test Owner','hardware','+919000000001','test@example.test',
 'Test address','','TN-','A4','Test footer',true,false,true,'keep',null,null);
select pg_temp.post(jsonb_build_object('kind','sale','business_date','2026-02-01','party_id',:'customer',
 'amount_paise',15000,'paid_paise',5000,'payment_method','cash')) as sale \gset
select set_config('test.sale',:'sale',true);
do $$
declare shop uuid:=current_setting('test.shop')::uuid;
 sale uuid:=current_setting('test.sale')::uuid;
 invoice jsonb;
begin
 if public.issue_sale_invoice(shop,sale) is distinct from 'TN-/1'
    or public.issue_sale_invoice(shop,sale) is distinct from 'TN-/1' then raise exception 'Invoice numbering or retry failed'; end if;
 invoice:=public.sale_invoice_document(shop,sale);
 if invoice->>'outstanding' is distinct from '10000'
    or invoice->'snapshot'->>'total' is distinct from '15000'
    or invoice->'snapshot'->>'customer' is distinct from 'காவிரி'
    or jsonb_array_length(invoice->'snapshot'->'lines')<>0 then raise exception 'Incorrect invoice snapshot %',invoice; end if;
end
$$;
select public.save_shop_profile(:'shop','Updated Shop','Test Owner','hardware','','','','',
 'NEW','80mm','Updated footer',false,true,false,'keep',null,null);
select pg_temp.post(jsonb_build_object('kind','collection','business_date','2026-02-02','party_id',:'customer',
  'amount_paise',3000,'payment_method','cash')) as payment \gset
do $$
declare invoice jsonb := public.sale_invoice_document(current_setting('test.shop')::uuid,current_setting('test.sale')::uuid);
begin
 if invoice->>'outstanding' is distinct from '7000' or invoice->'snapshot'->>'outstanding' is distinct from '10000'
    or invoice->'snapshot'->>'shop' is distinct from 'Original Shop' or invoice->>'number' is distinct from 'TN-/1'
 then raise exception 'Current balance or immutable invoice mismatch %',invoice; end if;
end
$$;
select pg_temp.post(jsonb_build_object('kind','reversal','business_date','2026-02-03','transaction_id',:'payment','note','Synthetic return'));
select pg_temp.post(jsonb_build_object('kind','reversal','business_date','2026-02-04','transaction_id',:'sale','note','Synthetic return'));
do $$
declare invoice jsonb := public.sale_invoice_document(current_setting('test.shop')::uuid,current_setting('test.sale')::uuid);
begin
 if invoice->>'reversed' is distinct from 'true' or invoice->>'outstanding' is not null then
    raise exception 'Reversed invoice is still active'; end if;
end
$$;

select public.save_account_profile('Test owner profile','ta');
select public.set_account_closure_request(true);
select public.set_account_closure_request(false);
do $$
begin
 if not exists(select 1 from public.profiles where display_name='Test owner profile' and preferred_language='ta')
 or not exists(select 1 from public.account_closure_requests where status='withdrawn')
 or not exists(select 1 from public.businesses where id=current_setting('test.shop')::uuid)
 then raise exception 'Account/profile workflow mismatch'; end if;
end
$$;
select set_config('request.jwt.claim.sub','d0100000-0000-4000-8000-000000000002',true);
do $$
declare shop uuid:=current_setting('test.shop')::uuid;
 sale uuid:=current_setting('test.sale')::uuid;
begin
 if public.sale_invoice_document(shop,sale) is not null or exists(select 1 from public.account_closure_requests)
 or exists(select 1 from public.business_settings where business_id=shop) then raise exception 'Cross-tenant data readable'; end if;
 begin
   perform public.issue_sale_invoice(shop,sale);
   raise exception 'Cross-tenant invoice issuance allowed';
 exception when insufficient_privilege then null;
 end;
 begin
   perform public.save_shop_profile(shop,'Other','Other','retail','','','','','X','A4','',true,true,true,'keep',null,null);
   raise exception 'Cross-tenant shop update allowed';
 exception when insufficient_privilege then null;
 end;
end
$$;
rollback;
