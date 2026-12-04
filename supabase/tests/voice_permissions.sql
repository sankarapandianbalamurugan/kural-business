begin;
insert into auth.users(id,aud,role) values
 ('c0100000-0000-4000-8000-000000000001','authenticated','authenticated'),
 ('c0100000-0000-4000-8000-000000000002','authenticated','authenticated');
set local role authenticated;
select set_config('request.jwt.claim.sub','c0100000-0000-4000-8000-000000000001',true);
select public.create_business('c0200000-0000-4000-8000-000000000001','Voice fixture','Test Owner','hardware') as shop \gset
select set_config('test.voice_shop',:'shop',true);
select public.voice_preferences(:'shop',true,true,true);
do $$
begin
  if has_function_privilege('authenticated','public.reserve_voice_request(uuid,uuid,uuid,integer)','EXECUTE')
     or has_function_privilege('anon','public.voice_preferences(uuid,boolean,boolean,boolean)','EXECUTE')
     or has_schema_privilege('authenticated','kural_private','USAGE')
  then raise exception 'Unexpected voice permission'; end if;
end
$$;
select set_config('request.jwt.claim.sub','c0100000-0000-4000-8000-000000000002',true);
do $$
begin
  perform public.voice_preferences(current_setting('test.voice_shop')::uuid,false,false,false);
  raise exception 'Cross-shop preference update accepted';
exception when insufficient_privilege then null;
end
$$;
set local role service_role;
do $$
declare
 shop uuid:=current_setting('test.voice_shop')::uuid;
 actor uuid:='c0100000-0000-4000-8000-000000000001';
 req uuid:=gen_random_uuid();
begin
  begin
    perform public.reserve_voice_request(shop,'c0100000-0000-4000-8000-000000000002',req,1);
    raise exception 'Cross-shop processing accepted';
  exception when insufficient_privilege then null;
  end;
  if not (public.reserve_voice_request(shop,actor,req,1) ? 'today') then raise exception 'Shop-local date missing'; end if;
  begin
    perform public.reserve_voice_request(shop,actor,req,1);
    raise exception 'Duplicate accepted';
  exception when sqlstate 'PT409' then null;
  end;
  begin
    perform public.reserve_voice_request(shop,actor,gen_random_uuid(),1);
    raise exception 'Quota bypass';
  exception when sqlstate 'PT429' then null;
  end;
end
$$;
reset role;
do $$
begin
 if (select count(*) from kural_private.voice_requests where business_id=current_setting('test.voice_shop')::uuid)<>1
    or exists (select 1 from public.financial_transactions where business_id=current_setting('test.voice_shop')::uuid)
 then raise exception 'Unexpected usage or posting'; end if;
end
$$;
rollback;
