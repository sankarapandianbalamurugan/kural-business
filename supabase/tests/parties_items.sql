-- Run on a disposable local database after both migrations. All fixtures roll back.
begin;

insert into auth.users (id, aud, role) values
  ('10000000-0000-4000-8000-000000000011', 'authenticated', 'authenticated'),
  ('10000000-0000-4000-8000-000000000012', 'authenticated', 'authenticated'),
  ('10000000-0000-4000-8000-000000000013', 'authenticated', 'authenticated');

create function pg_temp.verify(condition boolean, message text) returns void
language plpgsql as $$
begin
  if condition is distinct from true then raise exception 'Assertion failed: %', message; end if;
end;
$$;

create function pg_temp.reject(statement text, expected text) returns void
language plpgsql as $$
begin
  execute statement;
  raise exception 'Expected SQLSTATE %', expected;
exception when others then
  if sqlstate <> expected then raise; end if;
end;
$$;

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000011';
select set_config('catalog_test.a', public.create_business(
  '20000000-0000-4000-8000-000000000011', 'Shop A', 'Owner A', 'retail'
)::text, true);
insert into public.parties(business_id, kind, name, phone)
values (current_setting('catalog_test.a')::uuid, 'customer', 'Customer A', '+919876543210');
insert into public.parties(business_id, kind, name)
values (current_setting('catalog_test.a')::uuid, 'supplier', 'Supplier A');
insert into public.items(business_id, name, unit, sale_paise, purchase_paise)
values (current_setting('catalog_test.a')::uuid, 'Test Bag', 'Bag', 12050, 8500);
select pg_temp.verify((select count(*) = 2 from public.parties), 'owner reads both party types');
select pg_temp.verify((select sale_paise = 12050 from public.items), 'price is persisted in paise');
select pg_temp.verify((select count(*) = 1 from public.parties where name ilike '%supplier%'), 'search by name');
select pg_temp.verify((select count(*) = 1 from public.parties where phone like '%98765%'), 'search by mobile');
update public.items set purchase_paise = 9000 where name = 'Test Bag';
select pg_temp.verify((select purchase_paise = 9000 from public.items), 'owner edits item');
select pg_temp.reject(
  $q$insert into public.items (business_id, name, unit, sale_paise, purchase_paise)
     values (current_setting('catalog_test.a')::uuid, 'test bag', 'Bag', 100, 100)$q$, '23505'
);
select pg_temp.reject(
  $q$insert into public.items (business_id, name, unit, sale_paise, purchase_paise)
     values (current_setting('catalog_test.a')::uuid, 'Invalid item', 'Bag', -1, 100)$q$, '23514'
);
select pg_temp.reject($q$update public.items set sale_discount = sale_paise + 1$q$, '23514');
select pg_temp.reject($q$update public.parties set phone = '123'$q$, '23514');
select pg_temp.reject('update public.parties set has_transactions = true', '42501');
select pg_temp.reject('update public.items set business_id = business_id', '42501');

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000012';
select set_config('catalog_test.b', public.create_business(
  '20000000-0000-4000-8000-000000000012', 'Shop B', 'Owner B', 'retail'
)::text, true);
select pg_temp.verify((select count(*) = 0 from public.parties), 'second shop cannot read first shop parties');
select pg_temp.verify((select count(*) = 0 from public.items), 'second shop cannot read first shop items');
select pg_temp.reject(
  $q$insert into public.parties (business_id, kind, name)
     values (current_setting('catalog_test.a')::uuid, 'customer', 'Cross-shop write')$q$, '42501'
);
select pg_temp.reject(
  $q$insert into public.items (business_id, name, unit, sale_paise, purchase_paise)
     values (current_setting('catalog_test.a')::uuid, 'Cross-shop write', 'Box', 100, 100)$q$, '42501'
);
with changed as (update public.items set sale_paise = 1 returning id)
select pg_temp.verify((select count(*) = 0 from changed), 'second shop cannot update first shop items');
with changed as (update public.parties set archived = true returning id)
select pg_temp.verify((select count(*) = 0 from changed), 'second shop cannot archive first shop parties');
with removed as (delete from public.parties returning id)
select pg_temp.verify((select count(*) = 0 from removed), 'second shop cannot delete first shop parties');
insert into public.items(business_id, name, unit, sale_paise, purchase_paise)
values (current_setting('catalog_test.b')::uuid, 'Test Bag', 'Bag', 10, 5);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000011';
select pg_temp.verify((select count(*) = 1 and min(sale_paise) = 12050 from public.items), 'first shop sees only its own item');
reset role;

insert into public.business_members(business_id, user_id, role)
values (current_setting('catalog_test.a')::uuid, '10000000-0000-4000-8000-000000000013', 'viewer');
update public.parties set has_transactions = true where name = 'Customer A';

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000013';
select pg_temp.verify((select count(*) = 2 from public.parties), 'viewer reads authorized shop');
with changed as (update public.items set sale_paise = 1 returning id)
select pg_temp.verify((select count(*) = 0 from changed), 'viewer cannot edit an item');
select pg_temp.reject(
  $q$insert into public.parties (business_id, kind, name)
     values (current_setting('catalog_test.a')::uuid, 'customer', 'Viewer write')$q$, '42501'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000011';
select pg_temp.reject($q$update public.parties set name = 'Renamed' where name = 'Customer A'$q$, '23514');
with removed as (delete from public.parties where name = 'Customer A' returning id)
select pg_temp.verify((select count(*) = 0 from removed), 'protected record cannot be deleted');
update public.parties set archived = true where name = 'Customer A';
select pg_temp.verify((select archived from public.parties where name = 'Customer A'), 'protected record can be archived');
update public.parties set archived = false where name = 'Customer A';
update public.parties set name = 'Supplier B' where name = 'Supplier A';
with removed as (delete from public.parties where name = 'Supplier B' returning id)
select pg_temp.verify((select count(*) = 1 from removed), 'eligible party can be edited and deleted');
reset role;
update public.business_members set active = false where user_id = '10000000-0000-4000-8000-000000000013';

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000013';
select pg_temp.verify((select count(*) = 0 from public.parties), 'revoked membership loses party access');
select pg_temp.verify((select count(*) = 0 from public.items), 'revoked membership loses item access');
reset role;
set local role anon;
select pg_temp.reject('select * from public.items', '42501');
select pg_temp.reject('select * from public.parties', '42501');
reset role;

rollback;
