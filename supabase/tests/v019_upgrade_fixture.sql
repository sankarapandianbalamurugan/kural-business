-- Start with V0.13–0.14 applied to a disposable database. Execute this, the
-- remaining migrations, and the assertion part in the same psql session.
insert into auth.users(id,aud,role) values
 ('e1900000-0000-4000-8000-000000000001','authenticated','authenticated'),
 ('e1900000-0000-4000-8000-000000000002','authenticated','authenticated');
set request.jwt.claim.sub='e1900000-0000-4000-8000-000000000001';
select public.create_business('e1910000-0000-4000-8000-000000000001','Synthetic preserved first shop','Test Owner','hardware') as first \gset
set request.jwt.claim.sub='e1900000-0000-4000-8000-000000000002';
select public.create_business('e1910000-0000-4000-8000-000000000002','Synthetic preserved second shop','Test Owner','retail') as second \gset
insert into public.parties(business_id,kind,name) values (:'first','customer','Preserved Customer'),(:'second','supplier','Preserved Supplier');
insert into public.items(business_id,name,unit,sale_paise,purchase_paise) values (:'first','Preserved Item','Bag',45000,35000),(:'second','Other Item','Piece',200,100);
create temp table upgrade_baseline(tab text,row jsonb);
do $$
declare name text;
begin
 foreach name in array array['auth.users','public.profiles','public.businesses','public.business_members','public.business_settings','public.parties','public.items']
 loop
  execute format('insert into upgrade_baseline select %L,to_jsonb(t) from %s t',name,name);
 end loop;
end
$$;
