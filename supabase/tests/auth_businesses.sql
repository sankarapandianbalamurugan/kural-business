-- Run after the migration on a disposable Supabase database as its postgres role.
begin;

insert into auth.users (id, aud, role) values
  ('10000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated'),
  ('10000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated'),
  ('10000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated');

create function pg_temp.check_true(condition boolean, label text) returns void
language plpgsql as $$
begin
  if condition is distinct from true then raise exception 'Assertion failed: %', label; end if;
end;
$$;

create function pg_temp.expect_state(statement text, expected text) returns void
language plpgsql as $$
begin
  execute statement;
  raise exception 'Expected SQLSTATE %', expected;
exception when others then
  if sqlstate <> expected then raise; end if;
end;
$$;

select pg_temp.check_true(
  (select count(*) = 4 and bool_and(relrowsecurity) from pg_class
   where oid in ('public.profiles'::regclass, 'public.businesses'::regclass, 'public.business_members'::regclass, 'public.business_settings'::regclass)),
  'RLS is enabled on all four tables');

set local role anon;
select pg_temp.expect_state('select * from public.businesses', '42501');
select pg_temp.expect_state('select * from public.profiles', '42501');
select pg_temp.expect_state('select * from public.business_members', '42501');
select pg_temp.expect_state('select * from public.business_settings', '42501');
select pg_temp.expect_state($q$select public.create_business('20000000-0000-4000-8000-000000000001', 'Test shop', 'Test owner', 'retail')$q$, '42501');
reset role;

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
select set_config('kural_test.shop_a', public.create_business(
  '20000000-0000-4000-8000-000000000001', 'Test shop A', 'Test owner A', 'retail', p_language => 'ta'
)::text, true);
select pg_temp.check_true(
  public.create_business('20000000-0000-4000-8000-000000000001', 'Test shop A', 'Test owner A', 'retail', p_language => 'ta')
  = current_setting('kural_test.shop_a')::uuid, 'same onboarding request returns the same shop');
select pg_temp.expect_state($q$select public.create_business('20000000-0000-4000-8000-000000000001', 'Different', 'Test owner A', 'retail')$q$, '22023');
select pg_temp.check_true((select count(*) = 1 from public.businesses), 'no duplicate shop');
select pg_temp.check_true((select count(*) = 1 and bool_and(role = 'owner' and active) from public.business_members), 'active owner created');
select pg_temp.check_true((select count(*) = 1 and bool_and(currency = 'INR') from public.business_settings), 'settings created');
select pg_temp.check_true((select count(*) = 1 and bool_and(preferred_language = 'ta') from public.profiles), 'own profile created');
select pg_temp.check_true((select timezone = 'Asia/Kolkata' from public.businesses), 'default business timezone');
select pg_temp.expect_state($q$select public.create_business('20000000-0000-4000-8000-000000000003', 'Test invalid', 'Test owner', 'invalid')$q$, '23514');
select pg_temp.check_true((select count(*) = 1 from public.businesses), 'invalid business not created');
reset role;

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
select pg_temp.check_true((select count(*) = 0 from public.businesses), 'another account cannot see the first shop');
select pg_temp.check_true((select count(*) = 0 from public.business_settings), 'another account cannot see settings');
select pg_temp.check_true((select count(*) = 0 from public.profiles), 'another account cannot see the first profile');
select pg_temp.check_true((select count(*) = 0 from public.business_members), 'another account cannot see the first membership');
select set_config('kural_test.shop_b', public.create_business(
  '20000000-0000-4000-8000-000000000001', 'Test shop B', 'Test owner B', 'grocery'
)::text, true);
select pg_temp.check_true(current_setting('kural_test.shop_a') <> current_setting('kural_test.shop_b'), 'request IDs are scoped by user');
select pg_temp.check_true((select count(*) = 1 from public.businesses), 'cross-business isolation after onboarding');
select pg_temp.expect_state($q$
  insert into public.business_members (business_id, user_id, role)
  values (current_setting('kural_test.shop_a')::uuid, auth.uid(), 'owner')
$q$, '42501');
select pg_temp.expect_state('update public.business_members set active = false', '42501');
select pg_temp.expect_state($q$update public.businesses set owner_name = 'Replacement'$q$, '42501');
select pg_temp.expect_state($q$update public.profiles set display_name = 'Replacement'$q$, '42501');
update public.profiles set preferred_language = 'ta';
select pg_temp.check_true((select preferred_language = 'ta' from public.profiles), 'profile owner can change language');
reset role;

insert into public.business_members (business_id, user_id, role) values
  (current_setting('kural_test.shop_a')::uuid, '10000000-0000-4000-8000-000000000003', 'viewer');
set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
select pg_temp.check_true((select count(*) = 1 from public.businesses), 'active viewer can read the assigned business');
select pg_temp.check_true((select count(*) = 1 and bool_and(role = 'viewer') from public.business_members), 'viewer sees only own membership');
select pg_temp.expect_state($q$update public.business_members set role = 'owner'$q$, '42501');
select pg_temp.expect_state($q$update public.business_settings set receipt_prefix = 'BAD'$q$, '42501');
reset role;

update public.business_members set active = false where user_id = '10000000-0000-4000-8000-000000000003';
set local role authenticated;
select pg_temp.check_true((select count(*) = 0 from public.businesses), 'revoked member loses business access');
select pg_temp.check_true((select count(*) = 0 from public.business_settings), 'revoked member loses settings access');
select pg_temp.check_true((select count(*) = 0 from public.business_members), 'revoked membership is no longer listed');
reset role;

-- Force a failure after inserting business, profile and owner to verify atomicity.
create function pg_temp.fail_settings() returns trigger language plpgsql as $$
begin
  raise exception 'Test forced failure' using errcode = 'P0001';
end;
$$;
create trigger test_fail_settings before insert on public.business_settings for each row execute function pg_temp.fail_settings();
set local role authenticated;
select pg_temp.expect_state($q$select public.create_business('20000000-0000-4000-8000-000000000004', 'Rollback shop', 'Test owner', 'retail')$q$, 'P0001');
reset role;
select pg_temp.check_true((select count(*) = 2 from public.businesses), 'failed settings rolls back business');
select pg_temp.check_true((select count(*) = 2 from public.profiles), 'failed settings rolls back profile');
select pg_temp.check_true((select count(*) = 3 from public.business_members), 'failed settings rolls back owner membership');
select pg_temp.check_true((select count(*) = 2 from public.business_settings), 'only committed settings remain');

rollback;
