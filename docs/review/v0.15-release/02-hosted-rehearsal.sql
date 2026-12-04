-- Kural Business V0.15. Confirm project zvwiiydzkfppjoljabby in the dashboard first.
-- Run the entire script as one selection. Stop on any error.
begin isolation level repeatable read;
set local lock_timeout = '5s';
set local statement_timeout = '2min';
lock table supabase_migrations.schema_migrations in share row exclusive mode;
do $release_check$
declare failed text;
begin
with expected_tables(name) as (
  values ('profiles'), ('businesses'), ('business_members'), ('business_settings'), ('parties'), ('items')
), checks(check_name, ok, details) as (
  select 'PostgreSQL and SQL Editor role', current_setting('server_version_num')::int >= 150000
    and current_user = 'postgres', current_setting('server_version') || ' / ' || current_user
  union all
  select 'V0.13 and V0.14 history, V0.15 pending',
    count(*) filter (where version in ('20261203000100','20261203000200')) = 2
    and count(*) filter (where version > '20261203000200') = 0,
    'Expected V0.13 and V0.14 recorded with no newer versions'
  from supabase_migrations.schema_migrations
  union all
  select 'Existing application tables and RLS',
    count(*) = 6 and coalesce(bool_and(c.relrowsecurity),false), 'Expected six protected tables'
  from expected_tables t
  join pg_class c on c.oid=to_regclass('public.'||t.name) and c.relkind='r'
  union all
  select 'Required Auth and catalog structure',
    to_regclass('auth.users') is not null and to_regprocedure('auth.uid()') is not null
    and to_regnamespace('kural_private') is not null
    and to_regprocedure('kural_private.guard_party_transactions()') is not null,
    'Auth and V0.14 party protection'
  union all
  select 'Financial object names available',
    not exists (select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname in ('public','kural_private') and c.relname like 'financial/_%' escape '/')
    and not exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname in ('public','kural_private')
      and (p.proname like '%financial%' or p.proname='guard_item_unit')),
    'No partial financial deployment'
  union all
  select 'API role RLS settings',
    count(*) = 2 and coalesce(bool_and(not rolbypassrls and not rolsuper),false),
    'Browser roles cannot bypass RLS'
  from pg_roles where rolname in ('anon','authenticated')
  union all
  select 'Migration history permission and shape',
    has_schema_privilege('supabase_migrations','USAGE')
    and has_table_privilege('supabase_migrations.schema_migrations','INSERT')
    and (select count(*)=3 from information_schema.columns where table_schema='supabase_migrations'
      and table_name='schema_migrations' and ((column_name in ('version','name') and udt_name='text')
        or (column_name='statements' and udt_name='_text'))),
    'CLI history table supports version, name and statements'
  union all
  select 'Existing data baseline', true, format('accounts=%s shops=%s members=%s customers=%s suppliers=%s items=%s',
    (select count(*) from auth.users),(select count(*) from public.businesses),
    (select count(*) from public.business_members),(select count(*) from public.parties where kind='customer'),
    (select count(*) from public.parties where kind='supplier'),(select count(*) from public.items))
)
select string_agg(check_name, ', ' order by check_name) into failed
from checks where ok is distinct from true;
if failed is not null then
  raise exception 'V0.15 stopped: %', failed;
end if;
end;
$release_check$;

-- 20261203000300_financial_engine.sql
-- These composite keys make tenant consistency a database invariant.
alter table public.parties add constraint parties_business_id_id_key unique (business_id, id);
alter table public.items add constraint items_business_id_id_key unique (business_id, id);

-- Catalogue column grants exclude the marker. Updating the item row on its
-- first movement also makes a waiting unit change observe the protection.
alter table public.items add column has_stock_movements boolean not null default false;
create function kural_private.guard_item_unit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.has_stock_movements and (new.unit is distinct from old.unit or not new.has_stock_movements) then
    raise exception 'Item unit is locked after stock activity' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger items_guard_unit before update on public.items
  for each row execute function kural_private.guard_item_unit();


create table public.financial_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  posting_number bigint not null check (posting_number > 0),
  kind text not null check (kind in ('sale','purchase','collection','payment','opening_balance','opening_stock','expense','apply_advance','reversal')),
  business_date date not null,
  party_id uuid,
  total_paise bigint not null check (total_paise between 0 and 1000000000000),
  paid_paise bigint not null check (paid_paise between 0 and total_paise),
  cash_delta_paise bigint not null check (cash_delta_paise between -1000000000000 and 1000000000000),
  payment_method text check (payment_method in ('cash','upi','bank','card','other')),
  expense_category text check (expense_category in ('rent','electricity','transport','salary','maintenance','other')),
  note text check (char_length(note) <= 500),
  reverses_id uuid,
  advance_source_id uuid,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default statement_timestamp(),
  unique (business_id, id),
  unique (business_id, posting_number),
  unique (business_id, reverses_id),
  foreign key (business_id, party_id) references public.parties(business_id, id),
  foreign key (business_id, reverses_id) references public.financial_transactions(business_id, id),
  foreign key (business_id, advance_source_id) references public.financial_transactions(business_id, id),
  check ((kind = 'reversal') = (reverses_id is not null)),
  check ((kind = 'apply_advance') = (advance_source_id is not null))
);
create index financial_transactions_order on public.financial_transactions(business_id, business_date, posting_number);
create index financial_transactions_party on public.financial_transactions(business_id, party_id, business_date);
create index financial_transactions_advance on public.financial_transactions(business_id, advance_source_id)
  where advance_source_id is not null;

create table public.financial_lines (
  business_id uuid not null,
  transaction_id uuid not null,
  line_number smallint not null check (line_number between 1 and 100),
  item_id uuid not null,
  item_name text not null,
  unit text not null,
  quantity_thousandths bigint not null check (quantity_thousandths between 1 and 1000000000),
  unit_paise bigint not null check (unit_paise between 0 and 1000000000000),
  tax_mode text not null check (tax_mode in ('inclusive','exclusive')),
  tax_bps integer not null check (tax_bps between 0 and 10000),
  discount_mode text not null check (discount_mode in ('fixed','percent')),
  discount_value bigint not null check (discount_value >= 0),
  discount_paise bigint not null check (discount_paise between 0 and 1000000000000),
  tax_paise bigint not null check (tax_paise between 0 and total_paise),
  total_paise bigint not null check (total_paise between 0 and 1000000000000),
  primary key (business_id, transaction_id, line_number),
  foreign key (business_id, transaction_id) references public.financial_transactions(business_id, id),
  foreign key (business_id, item_id) references public.items(business_id, id)
);

create table public.financial_party_entries (
  business_id uuid not null,
  transaction_id uuid not null,
  party_id uuid not null,
  due_delta_paise bigint not null check (due_delta_paise between -1000000000000 and 1000000000000),
  advance_delta_paise bigint not null check (advance_delta_paise between -1000000000000 and 1000000000000),
  primary key (business_id, transaction_id),
  foreign key (business_id, transaction_id) references public.financial_transactions(business_id, id),
  foreign key (business_id, party_id) references public.parties(business_id, id)
);
create index financial_entries_party on public.financial_party_entries(business_id, party_id);

create table public.financial_allocations (
  business_id uuid not null,
  transaction_id uuid not null,
  bill_id uuid not null,
  delta_paise bigint not null check (delta_paise between -1000000000000 and 1000000000000 and delta_paise <> 0),
  primary key (business_id, transaction_id, bill_id),
  foreign key (business_id, transaction_id) references public.financial_transactions(business_id, id),
  foreign key (business_id, bill_id) references public.financial_transactions(business_id, id),
  check (transaction_id <> bill_id)
);
create index financial_allocations_bill on public.financial_allocations(business_id, bill_id);

create table public.financial_stock_movements (
  business_id uuid not null,
  transaction_id uuid not null,
  item_id uuid not null,
  delta_thousandths bigint not null check (
    delta_thousandths between -100000000000 and 100000000000 and delta_thousandths <> 0
  ),
  primary key (business_id, transaction_id, item_id),
  foreign key (business_id, transaction_id) references public.financial_transactions(business_id, id),
  foreign key (business_id, item_id) references public.items(business_id, id)
);
create index financial_stock_item on public.financial_stock_movements(business_id, item_id);

create table public.financial_audit_events (
  business_id uuid not null,
  transaction_id uuid not null,
  actor_id uuid not null references auth.users(id),
  action text not null check (action in ('post','reverse')),
  occurred_at timestamptz not null default statement_timestamp(),
  primary key (business_id, transaction_id),
  foreign key (business_id, transaction_id) references public.financial_transactions(business_id, id)
);

-- Internal writer state. Updating the counter both serializes postings and
-- forces serialization failures for stale repeatable-read writers.
create table kural_private.financial_counters (
  business_id uuid primary key references public.businesses(id),
  last_number bigint not null check (last_number > 0)
);
create table kural_private.financial_requests (
  business_id uuid not null,
  request_id uuid not null,
  transaction_id uuid not null,
  fingerprint bytea not null,
  actor_id uuid not null references auth.users(id),
  primary key (business_id, request_id),
  unique (business_id, transaction_id),
  foreign key (business_id, transaction_id) references public.financial_transactions(business_id, id)
);

create function kural_private.financial_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Posted financial records are immutable' using errcode = '42501';
end;
$$;

do $$
declare
  target text;
begin
  foreach target in array array['financial_transactions','financial_lines','financial_party_entries',
    'financial_allocations','financial_stock_movements','financial_audit_events']
  loop
    execute format('alter table public.%I enable row level security', target);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', target);
    execute format('grant select on public.%I to authenticated', target);
    execute format('create policy financial_member_read on public.%1$I for select to authenticated using (
      exists (select 1 from public.business_members m where m.business_id = %1$I.business_id
        and m.user_id = (select auth.uid()) and m.active))', target);
    execute format('create trigger financial_immutable before update or delete or truncate on public.%I
      for each statement execute function kural_private.financial_immutable()', target);
  end loop;
end;
$$;

create view public.financial_bill_balances with (security_invoker = true) as
select t.business_id, t.id as bill_id, t.party_id, t.business_date, t.posting_number,
       t.total_paise, t.paid_paise,
       coalesce(a.allocated_paise, 0) as allocated_paise,
       t.total_paise - t.paid_paise - coalesce(a.allocated_paise, 0) as outstanding_paise
from public.financial_transactions t
left join (
  select business_id, bill_id, sum(delta_paise) as allocated_paise
  from public.financial_allocations group by business_id, bill_id
) a on a.business_id = t.business_id and a.bill_id = t.id
where t.kind in ('sale','purchase','opening_balance') and t.party_id is not null
  and not exists (select 1 from public.financial_transactions r where r.business_id = t.business_id and r.reverses_id = t.id);

create view public.financial_party_balances with (security_invoker = true) as
select business_id, party_id, sum(due_delta_paise) as due_paise, sum(advance_delta_paise) as advance_paise
from public.financial_party_entries group by business_id, party_id;

create view public.financial_inventory_balances with (security_invoker = true) as
select business_id, item_id, sum(delta_thousandths) as quantity_thousandths
from public.financial_stock_movements group by business_id, item_id;

revoke all on public.financial_bill_balances, public.financial_party_balances, public.financial_inventory_balances
  from public, anon, authenticated, service_role;
grant select on public.financial_bill_balances, public.financial_party_balances, public.financial_inventory_balances to authenticated;
revoke all on kural_private.financial_counters, kural_private.financial_requests from public, anon, authenticated, service_role;

-- Accept only bounded integer strings/numbers. Reject missing, fractional,
-- negative and oversized values before casting to bigint.
create function kural_private.financial_uint(p_value text, p_max bigint, p_min bigint default 0)
returns bigint language plpgsql immutable set search_path = '' as $$
declare
  v_value bigint;
begin
  if p_value is null or p_value !~ '^(0|[1-9][0-9]{0,12})$' then
    raise exception 'Invalid financial integer' using errcode = '22023';
  end if;
  v_value := p_value::bigint;
  if v_value < p_min or v_value > p_max then
    raise exception 'Financial value outside supported bounds' using errcode = '22023';
  end if;
  return v_value;
end;
$$;

create function kural_private.financial_result(p_business uuid, p_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', id, 'reference', 'KB-' || posting_number::text,
    'kind', kind, 'business_date', business_date,
    'total_paise', total_paise::text, 'paid_paise', paid_paise::text,
    'cash_delta_paise', cash_delta_paise::text
  ) from public.financial_transactions where business_id = p_business and id = p_id
$$;

-- Proposed movements are ordered after existing entries on the same day.
-- Both the preview and locked posting path use this read-only simulation.
create function kural_private.financial_stock_quote(
  p_business uuid, p_date date, p_deltas jsonb
) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_result jsonb;
  v_invalid boolean;
begin
  with proposed as (
    select key::uuid as item_id, value::bigint as delta
    from jsonb_each_text(p_deltas)
  ), events as (
    select m.item_id, t.business_date, t.posting_number, m.delta_thousandths as delta
    from public.financial_stock_movements m
    join public.financial_transactions t on t.business_id = m.business_id and t.id = m.transaction_id
    join proposed p on p.item_id = m.item_id
    where m.business_id = p_business
    union all
    select item_id, p_date, null::bigint, delta from proposed
  ), history as (
    select item_id, posting_number, delta,
      sum(delta) over (partition by item_id order by business_date, posting_number nulls last
        rows between unbounded preceding and current row) as balance
    from events
  ), item_checks as (
    select item_id,
      coalesce(sum(delta) filter (where posting_number is not null), 0) as current_before,
      max(balance - delta) filter (where posting_number is null) as before_on_date,
      max(balance) filter (where posting_number is null) as after_on_date,
      sum(delta) as current_after,
      min(balance) as min_balance, max(balance) as max_balance
    from history group by item_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'item_id', item_id, 'before_thousandths', current_before::text,
    'before_on_date_thousandths', before_on_date::text,
    'after_on_date_thousandths', after_on_date::text,
    'after_thousandths', current_after::text
  ) order by item_id), '[]'::jsonb),
    coalesce(bool_or(min_balance < 0 or max_balance > 1000000000000000), false)
  into v_result, v_invalid from item_checks;
  if v_invalid then raise exception 'Invalid historical stock balance' using errcode = '23514'; end if;
  return v_result;
end;
$$;

create function kural_private.financial_party_quote(
  p_business uuid, p_party uuid, p_date date, p_due bigint, p_advance bigint
) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_result jsonb;
  v_invalid boolean;
begin
  if p_party is null then return null; end if;
  with events as (
    select t.business_date, t.posting_number,
      e.due_delta_paise as due_delta, e.advance_delta_paise as advance_delta
    from public.financial_party_entries e join public.financial_transactions t
      on t.business_id = e.business_id and t.id = e.transaction_id
    where e.business_id = p_business and e.party_id = p_party
    union all
    select p_date, null::bigint, p_due, p_advance
  ), history as (
    select posting_number, due_delta, advance_delta,
      sum(due_delta) over ordered as due, sum(advance_delta) over ordered as advance
    from events
    window ordered as (order by business_date, posting_number nulls last
      rows between unbounded preceding and current row)
  )
  select jsonb_build_object(
    'due_before_paise', (sum(due_delta) - p_due)::text,
    'due_after_paise', sum(due_delta)::text,
    'due_after_on_date_paise', (max(due) filter (where posting_number is null))::text,
    'advance_before_paise', (sum(advance_delta) - p_advance)::text,
    'advance_after_paise', sum(advance_delta)::text,
    'advance_after_on_date_paise', (max(advance) filter (where posting_number is null))::text
  ), bool_or(due not between 0 and 1000000000000000 or advance not between 0 and 1000000000000000)
  into v_result, v_invalid from history;
  if v_invalid then raise exception 'Historical party balance outside supported bounds' using errcode = '23514'; end if;
  return v_result;
end;
$$;

-- The smallest room left from the requested date onwards. Keeping earlier
-- allocations intact prevents a backdated payment from displacing payments
-- that were already posted later.
create function kural_private.financial_bill_room(p_business uuid, p_bill uuid, p_date date)
returns bigint language sql stable set search_path = '' as $$
  with history as (
    select tx.business_date, tx.posting_number, sum(a.delta_paise) over (
      order by tx.business_date, tx.posting_number rows between unbounded preceding and current row
    ) as running
    from public.financial_allocations a join public.financial_transactions tx
      on tx.business_id = a.business_id and tx.id = a.transaction_id
    where a.business_id = p_business and a.bill_id = p_bill
  )
  select (t.total_paise - t.paid_paise - greatest(
    coalesce((select running from history where business_date <= p_date order by business_date desc, posting_number desc limit 1), 0),
    coalesce((select max(running) from history where business_date > p_date), 0)
  ))::bigint
  from public.financial_transactions t
  where t.business_id = p_business and t.id = p_bill
$$;

create function kural_private.financial_advance_room(p_business uuid, p_source uuid, p_date date)
returns bigint language sql stable set search_path = '' as $$
  with history as (
    select t.business_date, t.posting_number, sum(-e.advance_delta_paise) over (
      order by t.business_date, t.posting_number rows between unbounded preceding and current row
    ) as used
    from public.financial_party_entries e join public.financial_transactions t
      on t.business_id = e.business_id and t.id = e.transaction_id
    left join public.financial_transactions original
      on original.business_id = t.business_id and original.id = t.reverses_id
    where t.business_id = p_business and coalesce(t.advance_source_id, original.advance_source_id) = p_source
  )
  select (source.advance_delta_paise - greatest(
    coalesce((select used from history where business_date <= p_date order by business_date desc, posting_number desc limit 1), 0),
    coalesce((select max(used) from history where business_date > p_date), 0)
  ))::bigint
  from public.financial_party_entries source
  where source.business_id = p_business and source.transaction_id = p_source
$$;

create function kural_private.financial_process(
  p_business uuid, p_request uuid, p_payload jsonb, p_confirmation text, p_preview boolean
)
returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_fingerprint bytea;
  v_request kural_private.financial_requests%rowtype;
  v_party public.parties%rowtype;
  v_item public.items%rowtype;
  v_original public.financial_transactions%rowtype;
  v_id uuid;
  v_party_id uuid;
  v_source_id uuid;
  v_number bigint;
  v_kind text;
  v_date date;
  v_note text;
  v_method text;
  v_category text;
  v_allowed text[];
  v_total bigint := 0;
  v_paid bigint := 0;
  v_cash bigint := 0;
  v_due bigint := 0;
  v_advance bigint := 0;
  v_remaining bigint;
  v_allocations jsonb := '{}'::jsonb;
  v_line jsonb;
  v_lines jsonb := '[]'::jsonb;
  v_quantity bigint;
  v_unit_paise bigint;
  v_tax_bps bigint;
  v_discount_value bigint;
  v_discount_mode text;
  v_tax_mode text;
  v_unit_discount bigint;
  v_gross bigint;
  v_line_total bigint;
  v_line_tax bigint;
  v_line_discount bigint;
  v_bill record;
  v_bill_id uuid;
  v_allocation bigint;
  v_input jsonb;
  v_deltas jsonb;
  v_quote jsonb;
  v_confirmation text;
  v_needs_advance_confirmation boolean := false;
  v_review_lines jsonb;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  -- The preview uses a snapshot, without any row lock. For posting, lock
  -- the membership and business writer state before reading financial data.
  if p_preview then
    perform 1 from public.business_members
      where business_id = p_business and user_id = v_actor and active and role in ('owner','manager');
  else
    perform 1 from public.business_members
      where business_id = p_business and user_id = v_actor and active and role in ('owner','manager')
      for share;
  end if;
  if not found then
    raise exception 'Active owner or manager required' using errcode = '42501';
  end if;
  if (not p_preview and p_request is null) or jsonb_typeof(p_payload) is distinct from 'object'
     or octet_length(p_payload::text) > 65536 then
    raise exception 'Invalid posting request' using errcode = '22023';
  end if;

  if not p_preview then
    if p_confirmation is null or p_confirmation !~ '^[0-9a-f]{64}$' then
      raise exception 'Review required' using errcode = 'PT409';
    end if;
    v_fingerprint := sha256(convert_to(jsonb_build_array(p_payload, p_confirmation)::text, 'UTF8'));
    insert into kural_private.financial_counters(business_id, last_number) values (p_business, 1)
    on conflict (business_id) do update set last_number = financial_counters.last_number + 1
    returning last_number into v_number;

    select * into v_request from kural_private.financial_requests
      where business_id = p_business and request_id = p_request;
    if found then
      if v_request.fingerprint <> v_fingerprint or v_request.actor_id <> v_actor then
        raise exception 'Posting request already used by a different input or actor' using errcode = '22023';
      end if;
      return kural_private.financial_result(p_business, v_request.transaction_id);
    end if;
  end if;

  v_kind := p_payload->>'kind';
  v_allowed := case v_kind
    when 'sale' then array['party_id','lines','amount_paise','paid_paise','paid_in_full','payment_method','expected_total_paise']
    when 'purchase' then array['party_id','lines','paid_paise','paid_in_full','payment_method','expected_total_paise']
    when 'collection' then array['party_id','amount_paise','payment_method','allocations','allow_advance']
    when 'payment' then array['party_id','amount_paise','payment_method','allocations','allow_advance']
    when 'apply_advance' then array['party_id','advance_source_id','amount_paise','allocations']
    when 'opening_balance' then array['party_id','amount_paise']
    when 'opening_stock' then array['lines']
    when 'expense' then array['amount_paise','payment_method','category']
    when 'reversal' then array['transaction_id']
  end;
  if v_allowed is null or exists (
    select 1 from jsonb_object_keys(p_payload) as k
    where not (k = any(v_allowed || array['kind','business_date','note']))
  ) then raise exception 'Unexpected posting fields' using errcode = '22023'; end if;

  if p_payload->>'business_date' is null or (p_payload->>'business_date') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'Invalid business date' using errcode = '22023';
  end if;
  v_date := (p_payload->>'business_date')::date;
  if v_date > (statement_timestamp() at time zone 'Asia/Kolkata')::date then
    raise exception 'Future posting date' using errcode = '22023';
  end if;
  if p_payload ? 'note' and jsonb_typeof(p_payload->'note') not in ('string','null') then
    raise exception 'Invalid note' using errcode = '22023';
  end if;
  v_note := nullif(btrim(p_payload->>'note'), '');
  if char_length(v_note) > 500 then raise exception 'Note is too long' using errcode = '22023'; end if;
  v_method := p_payload->>'payment_method';
  if v_method is not null and v_method not in ('cash','upi','bank','card','other') then
    raise exception 'Invalid payment method' using errcode = '22023';
  end if;

  v_party_id := (p_payload->>'party_id')::uuid;
  if v_party_id is not null then
    if p_preview then
      select * into v_party from public.parties where business_id = p_business and id = v_party_id;
    else
      select * into v_party from public.parties where business_id = p_business and id = v_party_id for update;
    end if;
    if not found or v_party.archived then raise exception 'Active party required' using errcode = '22023'; end if;
  end if;
  if (v_kind in ('purchase','collection','payment','opening_balance','apply_advance') and v_party_id is null)
     or (v_party_id is not null and v_kind in ('sale','collection') and v_party.kind <> 'customer')
     or (v_party_id is not null and v_kind in ('purchase','payment') and v_party.kind <> 'supplier') then
    raise exception 'Invalid party for transaction' using errcode = '22023';
  end if;

  if v_kind = 'reversal' then
    select * into v_original from public.financial_transactions
      where business_id = p_business and id = (p_payload->>'transaction_id')::uuid;
    if not found or v_original.kind = 'reversal' or v_note is null or v_date < v_original.business_date then
      raise exception 'Original transaction, valid date and reason required' using errcode = '22023';
    end if;
    if exists (select 1 from public.financial_transactions where business_id = p_business and reverses_id = v_original.id) then
      raise exception 'Transaction already reversed' using errcode = '23514';
    end if;
    -- A bill or funding receipt cannot be reversed before all its dependent
    -- allocations have been reversed. Later-dated reversal is not sufficient.
    if exists (
      select 1
      from public.financial_transactions dependent
      where dependent.business_id = p_business
        and (dependent.advance_source_id = v_original.id or exists (
          select 1 from public.financial_allocations a
          where a.business_id = p_business and a.bill_id = v_original.id
            and a.transaction_id = dependent.id and a.delta_paise > 0
        ))
        and not exists (
          select 1 from public.financial_transactions r
          where r.business_id = p_business and r.reverses_id = dependent.id and r.business_date <= v_date
        )
    ) then raise exception 'Reverse dependent allocations first' using errcode = '23514'; end if;
    v_party_id := v_original.party_id;
    v_total := v_original.total_paise;
    v_paid := v_original.paid_paise;
    v_cash := -v_original.cash_delta_paise;
    v_method := v_original.payment_method;
  elsif v_kind in ('sale','purchase','opening_stock') then
    if v_kind = 'sale' and p_payload ? 'amount_paise' then
      if p_payload ? 'lines' then raise exception 'Choose amount or item lines' using errcode = '22023'; end if;
      v_total := kural_private.financial_uint(p_payload->>'amount_paise', 1000000000000, 1);
    else
      if jsonb_typeof(p_payload->'lines') is distinct from 'array' then
        raise exception 'Item lines required' using errcode = '22023';
      end if;
      if jsonb_array_length(p_payload->'lines') not between 1 and 100
         or (v_kind = 'opening_stock' and jsonb_array_length(p_payload->'lines') <> 1) then
        raise exception 'Invalid line count' using errcode = '22023';
      end if;
      for v_line in select value from jsonb_array_elements(p_payload->'lines') loop
        if jsonb_typeof(v_line) <> 'object' then raise exception 'Invalid stock line' using errcode = '22023'; end if;
        if exists (
          select 1 from jsonb_object_keys(v_line) as k
          where not (k = any(case when v_kind = 'opening_stock'
            then array['item_id','quantity_thousandths','unit_paise']
            else array['item_id','quantity_thousandths','unit_paise','tax_mode','tax_bps','discount_mode','discount_value'] end))
        ) then raise exception 'Unexpected item line fields' using errcode = '22023'; end if;
        if p_preview then
          select * into v_item from public.items where business_id = p_business and id = (v_line->>'item_id')::uuid;
        else
          select * into v_item from public.items where business_id = p_business and id = (v_line->>'item_id')::uuid for update;
        end if;
        if not found then raise exception 'Invalid item for business' using errcode = '22023'; end if;
        v_quantity := kural_private.financial_uint(v_line->>'quantity_thousandths', 1000000000, 1);
        v_unit_paise := kural_private.financial_uint(v_line->>'unit_paise', 1000000000000);
        v_tax_mode := coalesce(v_line->>'tax_mode', 'inclusive');
        v_discount_mode := coalesce(v_line->>'discount_mode', 'fixed');
        v_tax_bps := kural_private.financial_uint(coalesce(v_line->>'tax_bps','0'), 10000);
        if v_tax_mode not in ('inclusive','exclusive') or v_discount_mode not in ('fixed','percent') then
          raise exception 'Invalid pricing mode' using errcode = '22023';
        end if;
        v_discount_value := kural_private.financial_uint(coalesce(v_line->>'discount_value','0'),
          case when v_discount_mode = 'fixed' then v_unit_paise else 10000 end);
        v_unit_discount := case when v_discount_mode = 'fixed' then v_discount_value
          else round(v_unit_paise::numeric * v_discount_value / 10000)::bigint end;
        v_gross := v_unit_paise - v_unit_discount;
        if v_tax_mode = 'exclusive' then v_gross := round(v_gross::numeric * (10000 + v_tax_bps) / 10000)::bigint; end if;
        -- Numeric intermediates avoid overflow even for the largest allowed operands.
        if round(v_gross::numeric * v_quantity / 1000) > 1000000000000 then
          raise exception 'Line total exceeds supported limit' using errcode = '22023';
        end if;
        v_line_total := round(v_gross::numeric * v_quantity / 1000)::bigint;
        v_line_tax := case when v_tax_mode = 'inclusive'
          then round(v_line_total::numeric * v_tax_bps / (10000 + v_tax_bps))::bigint
          else v_line_total - round((v_unit_paise - v_unit_discount)::numeric * v_quantity / 1000)::bigint end;
        v_line_discount := round(v_unit_discount::numeric * v_quantity / 1000)::bigint;
        if v_line_discount > 1000000000000 then
          raise exception 'Line discount exceeds supported limit' using errcode = '22023';
        end if;
        if v_kind <> 'opening_stock' and v_line_total = 0 then
          raise exception 'Trade item line must have a positive total' using errcode = '22023';
        end if;

        if v_kind = 'opening_stock' and exists (
          select 1 from public.financial_stock_movements m
          join public.financial_transactions t on t.business_id = m.business_id and t.id = m.transaction_id
          left join public.financial_transactions original on original.business_id = t.business_id and original.id = t.reverses_id
          where m.business_id = p_business and m.item_id = v_item.id
            and (coalesce(original.kind, t.kind) <> 'opening_stock'
              or t.business_date > v_date
              or (t.kind = 'opening_stock' and not exists (
                select 1 from public.financial_transactions r
                where r.business_id = p_business and r.reverses_id = t.id and r.business_date <= v_date
              )))
        ) then raise exception 'Opening stock must precede trading and cannot be duplicated' using errcode = '23514'; end if;

        v_total := v_total + v_line_total;
        if v_total > 1000000000000 then raise exception 'Transaction total exceeds supported limit' using errcode = '22023'; end if;
        v_lines := v_lines || jsonb_build_array(jsonb_build_object(
          'item_id', v_item.id, 'item_name', v_item.name, 'unit', v_item.unit,
          'quantity_thousandths', v_quantity, 'unit_paise', v_unit_paise, 'tax_mode', v_tax_mode,
          'tax_bps', v_tax_bps, 'discount_mode', v_discount_mode, 'discount_value', v_discount_value,
          'discount_paise', v_line_discount, 'tax_paise', v_line_tax, 'total_paise', v_line_total
        ));
      end loop;
    end if;

    if v_kind <> 'opening_stock' then
      if p_payload ? 'expected_total_paise'
         and kural_private.financial_uint(p_payload->>'expected_total_paise', 1000000000000, 1) <> v_total then
        raise exception 'Reviewed total changed' using errcode = '23514';
      end if;
      if p_payload ? 'paid_in_full' then
        if (p_payload->'paid_in_full') is distinct from 'true'::jsonb or p_payload ? 'paid_paise' then
          raise exception 'Choose a paid amount or full payment' using errcode = '22023';
        end if;
        v_paid := v_total;
      else
        v_paid := kural_private.financial_uint(p_payload->>'paid_paise', v_total);
      end if;
      if v_paid > 0 and v_method is null then raise exception 'Payment method required' using errcode = '22023'; end if;
      if v_party_id is null and v_paid <> v_total then
        raise exception 'An unpaid sale requires a customer' using errcode = '22023';
      end if;
      v_due := v_total - v_paid;
      v_cash := case when v_kind = 'sale' then v_paid else -v_paid end;
    end if;
  else
    v_total := kural_private.financial_uint(p_payload->>'amount_paise', 1000000000000, 1);
    if v_kind = 'opening_balance' then
      if exists (
        select 1 from public.financial_party_entries e
        join public.financial_transactions t on t.business_id = e.business_id and t.id = e.transaction_id
        left join public.financial_transactions original on original.business_id = t.business_id and original.id = t.reverses_id
        where e.business_id = p_business and e.party_id = v_party_id
          and ((coalesce(original.kind,t.kind) <> 'opening_balance' and t.business_date <= v_date)
            or (t.kind = 'reversal' and original.kind = 'opening_balance' and t.business_date > v_date)
            or (t.kind = 'opening_balance' and not exists (
              select 1 from public.financial_transactions r
              where r.business_id = p_business and r.reverses_id = t.id and r.business_date <= v_date
            )))
      ) then raise exception 'Opening balance would duplicate or follow prior activity' using errcode = '23514'; end if;
      v_due := v_total;
    elsif v_kind = 'expense' then
      v_category := p_payload->>'category';
      if v_method is null or v_category is null or v_category not in ('rent','electricity','transport','salary','maintenance','other') then
        raise exception 'Expense category and payment method required' using errcode = '22023';
      end if;
      v_paid := v_total;
      v_cash := -v_total;
    else
      if v_kind = 'apply_advance' then
        v_source_id := (p_payload->>'advance_source_id')::uuid;
        if not exists (
          select 1 from public.financial_transactions t
          where t.business_id = p_business and t.id = v_source_id and t.party_id = v_party_id
            and t.kind in ('collection','payment') and t.business_date <= v_date
            and not exists (select 1 from public.financial_transactions r where r.business_id = p_business and r.reverses_id = t.id)
        ) or coalesce(kural_private.financial_advance_room(p_business, v_source_id, v_date), 0) < v_total then
          raise exception 'Insufficient eligible advance' using errcode = '23514';
        end if;
      else
        if v_method is null then raise exception 'Payment method required' using errcode = '22023'; end if;
        if p_payload ? 'allow_advance' and jsonb_typeof(p_payload->'allow_advance') <> 'boolean' then
          raise exception 'Invalid advance confirmation' using errcode = '22023';
        end if;
        v_paid := v_total;
        v_cash := case when v_kind = 'collection' then v_total else -v_total end;
      end if;

      v_remaining := v_total;
      if p_payload ? 'allocations' then
        if jsonb_typeof(p_payload->'allocations') <> 'array'
           or jsonb_array_length(p_payload->'allocations') > 100 then
          raise exception 'Invalid manual allocation list' using errcode = '22023';
        end if;
        for v_input in select value from jsonb_array_elements(p_payload->'allocations') loop
          if jsonb_typeof(v_input) <> 'object' then raise exception 'Invalid allocation' using errcode = '22023'; end if;
          if exists (select 1 from jsonb_object_keys(v_input) k where k not in ('bill_id','amount_paise')) then
            raise exception 'Unexpected allocation fields' using errcode = '22023';
          end if;
          v_bill_id := (v_input->>'bill_id')::uuid;
          v_allocation := kural_private.financial_uint(v_input->>'amount_paise', v_remaining, 1);
          if not exists (
            select 1 from public.financial_bill_balances b
            where b.business_id = p_business and b.bill_id = v_bill_id and b.party_id = v_party_id and b.business_date <= v_date
          ) or v_allocations ? v_bill_id::text
            or v_allocation > kural_private.financial_bill_room(p_business, v_bill_id, v_date) then
            raise exception 'Ineligible bill, duplicate bill or excessive allocation' using errcode = '23514';
          end if;
          v_allocations := v_allocations || jsonb_build_object(v_bill_id::text,v_allocation);
          v_remaining := v_remaining - v_allocation;
        end loop;
      else
        for v_bill in
          select b.bill_id, kural_private.financial_bill_room(p_business,b.bill_id,v_date) as room
          from public.financial_bill_balances b
          where b.business_id = p_business and b.party_id = v_party_id and b.business_date <= v_date and b.outstanding_paise > 0
          order by b.business_date, b.posting_number
        loop
          exit when v_remaining = 0;
          v_allocation := least(v_remaining, v_bill.room);
          if v_allocation > 0 then
            v_allocations := v_allocations || jsonb_build_object(v_bill.bill_id::text,v_allocation);
            v_remaining := v_remaining - v_allocation;
          end if;
        end loop;
      end if;
      if v_remaining > 0 and v_kind = 'apply_advance' then
        raise exception 'The full advance application must be allocated' using errcode = '23514';
      end if;
      v_needs_advance_confirmation := v_remaining > 0
        and not coalesce((p_payload->>'allow_advance')::boolean, false);
      v_due := -(v_total - v_remaining);
      v_advance := case when v_kind = 'apply_advance' then -v_total else v_remaining end;
    end if;
  end if;

  if v_kind = 'reversal' then
    select coalesce(jsonb_object_agg(item_id, -delta_thousandths), '{}'::jsonb)
      into v_deltas from public.financial_stock_movements
      where business_id = p_business and transaction_id = v_original.id;
    select coalesce(jsonb_object_agg(bill_id, -delta_paise), '{}'::jsonb)
      into v_allocations from public.financial_allocations
      where business_id = p_business and transaction_id = v_original.id;
    select coalesce(jsonb_agg(to_jsonb(l) - 'business_id' - 'transaction_id' order by l.line_number), '[]'::jsonb)
      into v_lines from public.financial_lines l
      where l.business_id = p_business and l.transaction_id = v_original.id;
    if v_party_id is not null then
      select -due_delta_paise, -advance_delta_paise into strict v_due, v_advance
        from public.financial_party_entries where business_id = p_business and transaction_id = v_original.id;
      select * into strict v_party from public.parties where business_id = p_business and id = v_party_id;
    end if;
  else
    select coalesce(jsonb_object_agg(item_id, delta), '{}'::jsonb) into v_deltas
    from (
      select line->>'item_id' as item_id,
             sum((line->>'quantity_thousandths')::bigint) * case when v_kind = 'sale' then -1 else 1 end as delta
      from jsonb_array_elements(v_lines) as lines(line)
      group by line->>'item_id'
    ) movement;
  end if;

  -- Exact monetary and quantity values on the wire are strings. Include all
  -- rendered draft values and the computed effects in the confirmation digest.
  select coalesce(jsonb_agg(line || jsonb_build_object(
    'quantity_thousandths', line->>'quantity_thousandths', 'unit_paise', line->>'unit_paise',
    'discount_value', line->>'discount_value', 'discount_paise', line->>'discount_paise',
    'tax_paise', line->>'tax_paise', 'total_paise', line->>'total_paise'
  ) order by position), '[]'::jsonb)
  into v_review_lines from jsonb_array_elements(v_lines) with ordinality as listed(line, position);

  v_quote := jsonb_build_object(
    'kind', v_kind, 'business_date', v_date, 'note', v_note, 'payment_method', v_method,
    'party_id', v_party_id, 'party_name', v_party.name,
    'total_paise', v_total::text, 'paid_paise', v_paid::text,
    'pending_paise', (case when v_kind in ('sale','purchase','opening_balance') then v_due else 0 end)::text,
    'cash_delta_paise', v_cash::text, 'advance_delta_paise', v_advance::text,
    'advance_amount_paise', (case when v_kind in ('collection','payment') then v_advance else 0 end)::text,
    'requires_advance_confirmation', v_needs_advance_confirmation,
    'party_balances', kural_private.financial_party_quote(p_business, v_party_id, v_date, v_due, v_advance),
    'lines', v_review_lines, 'stock', kural_private.financial_stock_quote(p_business, v_date, v_deltas),
    'allocations', coalesce((select jsonb_agg(jsonb_build_object(
      'bill_id', b.id, 'reference', 'KB-' || b.posting_number::text, 'amount_paise', a.value
    ) order by b.business_date, b.posting_number)
    from jsonb_each_text(v_allocations) a
    join public.financial_transactions b on b.business_id = p_business and b.id = a.key::uuid), '[]'::jsonb)
  );
  v_confirmation := encode(sha256(convert_to(
    jsonb_build_array('v0.15a-review-1', p_business, v_actor, p_payload, v_quote)::text, 'UTF8'
  )), 'hex');
  if p_preview then
    return v_quote || jsonb_build_object('confirmation', v_confirmation);
  end if;
  if v_needs_advance_confirmation or v_confirmation <> p_confirmation then
    raise exception 'Review required' using errcode = 'PT409';
  end if;

  insert into public.financial_transactions (
    business_id, posting_number, kind, business_date, party_id, total_paise, paid_paise,
    cash_delta_paise, payment_method, expense_category, note, reverses_id, advance_source_id, created_by
  ) values (
    p_business, v_number, v_kind, v_date, v_party_id, v_total, v_paid,
    v_cash, v_method, v_category, v_note, v_original.id, v_source_id, v_actor
  ) returning id into v_id;

  if v_kind = 'reversal' then
    -- Original lines stay in place. Reversal links supply the historical price snapshot.
    insert into public.financial_party_entries
      select business_id, v_id, party_id, -due_delta_paise, -advance_delta_paise
      from public.financial_party_entries where business_id = p_business and transaction_id = v_original.id;
    insert into public.financial_allocations
      select business_id, v_id, bill_id, -delta_paise
      from public.financial_allocations where business_id = p_business and transaction_id = v_original.id;
    insert into public.financial_stock_movements
      select business_id, v_id, item_id, -delta_thousandths
      from public.financial_stock_movements where business_id = p_business and transaction_id = v_original.id;
  else
    insert into public.financial_lines (
      business_id, transaction_id, line_number, item_id, item_name, unit, quantity_thousandths,
      unit_paise, tax_mode, tax_bps, discount_mode, discount_value, discount_paise, tax_paise, total_paise
    )
    select p_business, v_id, ordinal, (line->>'item_id')::uuid, line->>'item_name', line->>'unit',
      (line->>'quantity_thousandths')::bigint, (line->>'unit_paise')::bigint, line->>'tax_mode', (line->>'tax_bps')::integer,
      line->>'discount_mode', (line->>'discount_value')::bigint, (line->>'discount_paise')::bigint,
      (line->>'tax_paise')::bigint, (line->>'total_paise')::bigint
    from jsonb_array_elements(v_lines) with ordinality as staged(line, ordinal);

    insert into public.financial_stock_movements
      select p_business, v_id, item_id, sum(quantity_thousandths) * case when v_kind = 'sale' then -1 else 1 end
      from public.financial_lines where business_id = p_business and transaction_id = v_id group by item_id;

    insert into public.financial_allocations
      select p_business, v_id, key::uuid, value::bigint from jsonb_each_text(v_allocations);

    if v_party_id is not null then
      insert into public.financial_party_entries values (p_business, v_id, v_party_id, v_due, v_advance);
      update public.parties set has_transactions = true
        where business_id = p_business and id = v_party_id and not has_transactions;
    end if;
  end if;

  update public.items set has_stock_movements = true
    where business_id = p_business and not has_stock_movements and v_deltas ? id::text;
  insert into public.financial_audit_events (business_id,transaction_id,actor_id,action)
    values (p_business,v_id,v_actor,case when v_kind = 'reversal' then 'reverse' else 'post' end);
  insert into kural_private.financial_requests values (p_business,p_request,v_id,v_fingerprint,v_actor);
  return kural_private.financial_result(p_business, v_id);
end;
$$;

-- STABLE makes the public preview compatible with a read-only transaction.
-- The private shared function has no writes or row locks on that path.
create function public.preview_financial_transaction(p_business uuid, p_payload jsonb)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select kural_private.financial_process(p_business, null, p_payload, null, true)
$$;

create function public.post_financial_transaction(
  p_business uuid, p_request uuid, p_payload jsonb, p_confirmation text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  return kural_private.financial_process(p_business, p_request, p_payload, p_confirmation, false);
exception when check_violation then
  raise exception 'Review required' using errcode = 'PT409';
when invalid_parameter_value then
  -- Keep conflicting idempotency keys distinct. A previously reviewable
  -- draft can become invalid if a party is archived or a reference changes.
  if sqlerrm = 'Posting request already used by a different input or actor' then raise; end if;
  raise exception 'Review required' using errcode = 'PT409';
end;
$$;

revoke all on function kural_private.financial_immutable(),
  kural_private.guard_item_unit(),
  kural_private.financial_uint(text,bigint,bigint),
  kural_private.financial_result(uuid,uuid),
  kural_private.financial_stock_quote(uuid,date,jsonb),
  kural_private.financial_party_quote(uuid,uuid,date,bigint,bigint),
  kural_private.financial_bill_room(uuid,uuid,date),
  kural_private.financial_advance_room(uuid,uuid,date),
  kural_private.financial_process(uuid,uuid,jsonb,text,boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.preview_financial_transaction(uuid,jsonb),
  public.post_financial_transaction(uuid,uuid,jsonb,text) from public, anon, authenticated, service_role;
grant execute on function public.preview_financial_transaction(uuid,jsonb),
  public.post_financial_transaction(uuid,uuid,jsonb,text) to authenticated;

insert into supabase_migrations.schema_migrations(version,name,statements)
values ('20261203000300','financial_engine',array[$kural_20261203000300$
-- These composite keys make tenant consistency a database invariant.
alter table public.parties add constraint parties_business_id_id_key unique (business_id, id);
alter table public.items add constraint items_business_id_id_key unique (business_id, id);

-- Catalogue column grants exclude the marker. Updating the item row on its
-- first movement also makes a waiting unit change observe the protection.
alter table public.items add column has_stock_movements boolean not null default false;
create function kural_private.guard_item_unit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.has_stock_movements and (new.unit is distinct from old.unit or not new.has_stock_movements) then
    raise exception 'Item unit is locked after stock activity' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger items_guard_unit before update on public.items
  for each row execute function kural_private.guard_item_unit();


create table public.financial_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  posting_number bigint not null check (posting_number > 0),
  kind text not null check (kind in ('sale','purchase','collection','payment','opening_balance','opening_stock','expense','apply_advance','reversal')),
  business_date date not null,
  party_id uuid,
  total_paise bigint not null check (total_paise between 0 and 1000000000000),
  paid_paise bigint not null check (paid_paise between 0 and total_paise),
  cash_delta_paise bigint not null check (cash_delta_paise between -1000000000000 and 1000000000000),
  payment_method text check (payment_method in ('cash','upi','bank','card','other')),
  expense_category text check (expense_category in ('rent','electricity','transport','salary','maintenance','other')),
  note text check (char_length(note) <= 500),
  reverses_id uuid,
  advance_source_id uuid,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default statement_timestamp(),
  unique (business_id, id),
  unique (business_id, posting_number),
  unique (business_id, reverses_id),
  foreign key (business_id, party_id) references public.parties(business_id, id),
  foreign key (business_id, reverses_id) references public.financial_transactions(business_id, id),
  foreign key (business_id, advance_source_id) references public.financial_transactions(business_id, id),
  check ((kind = 'reversal') = (reverses_id is not null)),
  check ((kind = 'apply_advance') = (advance_source_id is not null))
);
create index financial_transactions_order on public.financial_transactions(business_id, business_date, posting_number);
create index financial_transactions_party on public.financial_transactions(business_id, party_id, business_date);
create index financial_transactions_advance on public.financial_transactions(business_id, advance_source_id)
  where advance_source_id is not null;

create table public.financial_lines (
  business_id uuid not null,
  transaction_id uuid not null,
  line_number smallint not null check (line_number between 1 and 100),
  item_id uuid not null,
  item_name text not null,
  unit text not null,
  quantity_thousandths bigint not null check (quantity_thousandths between 1 and 1000000000),
  unit_paise bigint not null check (unit_paise between 0 and 1000000000000),
  tax_mode text not null check (tax_mode in ('inclusive','exclusive')),
  tax_bps integer not null check (tax_bps between 0 and 10000),
  discount_mode text not null check (discount_mode in ('fixed','percent')),
  discount_value bigint not null check (discount_value >= 0),
  discount_paise bigint not null check (discount_paise between 0 and 1000000000000),
  tax_paise bigint not null check (tax_paise between 0 and total_paise),
  total_paise bigint not null check (total_paise between 0 and 1000000000000),
  primary key (business_id, transaction_id, line_number),
  foreign key (business_id, transaction_id) references public.financial_transactions(business_id, id),
  foreign key (business_id, item_id) references public.items(business_id, id)
);

create table public.financial_party_entries (
  business_id uuid not null,
  transaction_id uuid not null,
  party_id uuid not null,
  due_delta_paise bigint not null check (due_delta_paise between -1000000000000 and 1000000000000),
  advance_delta_paise bigint not null check (advance_delta_paise between -1000000000000 and 1000000000000),
  primary key (business_id, transaction_id),
  foreign key (business_id, transaction_id) references public.financial_transactions(business_id, id),
  foreign key (business_id, party_id) references public.parties(business_id, id)
);
create index financial_entries_party on public.financial_party_entries(business_id, party_id);

create table public.financial_allocations (
  business_id uuid not null,
  transaction_id uuid not null,
  bill_id uuid not null,
  delta_paise bigint not null check (delta_paise between -1000000000000 and 1000000000000 and delta_paise <> 0),
  primary key (business_id, transaction_id, bill_id),
  foreign key (business_id, transaction_id) references public.financial_transactions(business_id, id),
  foreign key (business_id, bill_id) references public.financial_transactions(business_id, id),
  check (transaction_id <> bill_id)
);
create index financial_allocations_bill on public.financial_allocations(business_id, bill_id);

create table public.financial_stock_movements (
  business_id uuid not null,
  transaction_id uuid not null,
  item_id uuid not null,
  delta_thousandths bigint not null check (
    delta_thousandths between -100000000000 and 100000000000 and delta_thousandths <> 0
  ),
  primary key (business_id, transaction_id, item_id),
  foreign key (business_id, transaction_id) references public.financial_transactions(business_id, id),
  foreign key (business_id, item_id) references public.items(business_id, id)
);
create index financial_stock_item on public.financial_stock_movements(business_id, item_id);

create table public.financial_audit_events (
  business_id uuid not null,
  transaction_id uuid not null,
  actor_id uuid not null references auth.users(id),
  action text not null check (action in ('post','reverse')),
  occurred_at timestamptz not null default statement_timestamp(),
  primary key (business_id, transaction_id),
  foreign key (business_id, transaction_id) references public.financial_transactions(business_id, id)
);

-- Internal writer state. Updating the counter both serializes postings and
-- forces serialization failures for stale repeatable-read writers.
create table kural_private.financial_counters (
  business_id uuid primary key references public.businesses(id),
  last_number bigint not null check (last_number > 0)
);
create table kural_private.financial_requests (
  business_id uuid not null,
  request_id uuid not null,
  transaction_id uuid not null,
  fingerprint bytea not null,
  actor_id uuid not null references auth.users(id),
  primary key (business_id, request_id),
  unique (business_id, transaction_id),
  foreign key (business_id, transaction_id) references public.financial_transactions(business_id, id)
);

create function kural_private.financial_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Posted financial records are immutable' using errcode = '42501';
end;
$$;

do $$
declare
  target text;
begin
  foreach target in array array['financial_transactions','financial_lines','financial_party_entries',
    'financial_allocations','financial_stock_movements','financial_audit_events']
  loop
    execute format('alter table public.%I enable row level security', target);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', target);
    execute format('grant select on public.%I to authenticated', target);
    execute format('create policy financial_member_read on public.%1$I for select to authenticated using (
      exists (select 1 from public.business_members m where m.business_id = %1$I.business_id
        and m.user_id = (select auth.uid()) and m.active))', target);
    execute format('create trigger financial_immutable before update or delete or truncate on public.%I
      for each statement execute function kural_private.financial_immutable()', target);
  end loop;
end;
$$;

create view public.financial_bill_balances with (security_invoker = true) as
select t.business_id, t.id as bill_id, t.party_id, t.business_date, t.posting_number,
       t.total_paise, t.paid_paise,
       coalesce(a.allocated_paise, 0) as allocated_paise,
       t.total_paise - t.paid_paise - coalesce(a.allocated_paise, 0) as outstanding_paise
from public.financial_transactions t
left join (
  select business_id, bill_id, sum(delta_paise) as allocated_paise
  from public.financial_allocations group by business_id, bill_id
) a on a.business_id = t.business_id and a.bill_id = t.id
where t.kind in ('sale','purchase','opening_balance') and t.party_id is not null
  and not exists (select 1 from public.financial_transactions r where r.business_id = t.business_id and r.reverses_id = t.id);

create view public.financial_party_balances with (security_invoker = true) as
select business_id, party_id, sum(due_delta_paise) as due_paise, sum(advance_delta_paise) as advance_paise
from public.financial_party_entries group by business_id, party_id;

create view public.financial_inventory_balances with (security_invoker = true) as
select business_id, item_id, sum(delta_thousandths) as quantity_thousandths
from public.financial_stock_movements group by business_id, item_id;

revoke all on public.financial_bill_balances, public.financial_party_balances, public.financial_inventory_balances
  from public, anon, authenticated, service_role;
grant select on public.financial_bill_balances, public.financial_party_balances, public.financial_inventory_balances to authenticated;
revoke all on kural_private.financial_counters, kural_private.financial_requests from public, anon, authenticated, service_role;

-- Accept only bounded integer strings/numbers. Reject missing, fractional,
-- negative and oversized values before casting to bigint.
create function kural_private.financial_uint(p_value text, p_max bigint, p_min bigint default 0)
returns bigint language plpgsql immutable set search_path = '' as $$
declare
  v_value bigint;
begin
  if p_value is null or p_value !~ '^(0|[1-9][0-9]{0,12})$' then
    raise exception 'Invalid financial integer' using errcode = '22023';
  end if;
  v_value := p_value::bigint;
  if v_value < p_min or v_value > p_max then
    raise exception 'Financial value outside supported bounds' using errcode = '22023';
  end if;
  return v_value;
end;
$$;

create function kural_private.financial_result(p_business uuid, p_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', id, 'reference', 'KB-' || posting_number::text,
    'kind', kind, 'business_date', business_date,
    'total_paise', total_paise::text, 'paid_paise', paid_paise::text,
    'cash_delta_paise', cash_delta_paise::text
  ) from public.financial_transactions where business_id = p_business and id = p_id
$$;

-- Proposed movements are ordered after existing entries on the same day.
-- Both the preview and locked posting path use this read-only simulation.
create function kural_private.financial_stock_quote(
  p_business uuid, p_date date, p_deltas jsonb
) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_result jsonb;
  v_invalid boolean;
begin
  with proposed as (
    select key::uuid as item_id, value::bigint as delta
    from jsonb_each_text(p_deltas)
  ), events as (
    select m.item_id, t.business_date, t.posting_number, m.delta_thousandths as delta
    from public.financial_stock_movements m
    join public.financial_transactions t on t.business_id = m.business_id and t.id = m.transaction_id
    join proposed p on p.item_id = m.item_id
    where m.business_id = p_business
    union all
    select item_id, p_date, null::bigint, delta from proposed
  ), history as (
    select item_id, posting_number, delta,
      sum(delta) over (partition by item_id order by business_date, posting_number nulls last
        rows between unbounded preceding and current row) as balance
    from events
  ), item_checks as (
    select item_id,
      coalesce(sum(delta) filter (where posting_number is not null), 0) as current_before,
      max(balance - delta) filter (where posting_number is null) as before_on_date,
      max(balance) filter (where posting_number is null) as after_on_date,
      sum(delta) as current_after,
      min(balance) as min_balance, max(balance) as max_balance
    from history group by item_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'item_id', item_id, 'before_thousandths', current_before::text,
    'before_on_date_thousandths', before_on_date::text,
    'after_on_date_thousandths', after_on_date::text,
    'after_thousandths', current_after::text
  ) order by item_id), '[]'::jsonb),
    coalesce(bool_or(min_balance < 0 or max_balance > 1000000000000000), false)
  into v_result, v_invalid from item_checks;
  if v_invalid then raise exception 'Invalid historical stock balance' using errcode = '23514'; end if;
  return v_result;
end;
$$;

create function kural_private.financial_party_quote(
  p_business uuid, p_party uuid, p_date date, p_due bigint, p_advance bigint
) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_result jsonb;
  v_invalid boolean;
begin
  if p_party is null then return null; end if;
  with events as (
    select t.business_date, t.posting_number,
      e.due_delta_paise as due_delta, e.advance_delta_paise as advance_delta
    from public.financial_party_entries e join public.financial_transactions t
      on t.business_id = e.business_id and t.id = e.transaction_id
    where e.business_id = p_business and e.party_id = p_party
    union all
    select p_date, null::bigint, p_due, p_advance
  ), history as (
    select posting_number, due_delta, advance_delta,
      sum(due_delta) over ordered as due, sum(advance_delta) over ordered as advance
    from events
    window ordered as (order by business_date, posting_number nulls last
      rows between unbounded preceding and current row)
  )
  select jsonb_build_object(
    'due_before_paise', (sum(due_delta) - p_due)::text,
    'due_after_paise', sum(due_delta)::text,
    'due_after_on_date_paise', (max(due) filter (where posting_number is null))::text,
    'advance_before_paise', (sum(advance_delta) - p_advance)::text,
    'advance_after_paise', sum(advance_delta)::text,
    'advance_after_on_date_paise', (max(advance) filter (where posting_number is null))::text
  ), bool_or(due not between 0 and 1000000000000000 or advance not between 0 and 1000000000000000)
  into v_result, v_invalid from history;
  if v_invalid then raise exception 'Historical party balance outside supported bounds' using errcode = '23514'; end if;
  return v_result;
end;
$$;

-- The smallest room left from the requested date onwards. Keeping earlier
-- allocations intact prevents a backdated payment from displacing payments
-- that were already posted later.
create function kural_private.financial_bill_room(p_business uuid, p_bill uuid, p_date date)
returns bigint language sql stable set search_path = '' as $$
  with history as (
    select tx.business_date, tx.posting_number, sum(a.delta_paise) over (
      order by tx.business_date, tx.posting_number rows between unbounded preceding and current row
    ) as running
    from public.financial_allocations a join public.financial_transactions tx
      on tx.business_id = a.business_id and tx.id = a.transaction_id
    where a.business_id = p_business and a.bill_id = p_bill
  )
  select (t.total_paise - t.paid_paise - greatest(
    coalesce((select running from history where business_date <= p_date order by business_date desc, posting_number desc limit 1), 0),
    coalesce((select max(running) from history where business_date > p_date), 0)
  ))::bigint
  from public.financial_transactions t
  where t.business_id = p_business and t.id = p_bill
$$;

create function kural_private.financial_advance_room(p_business uuid, p_source uuid, p_date date)
returns bigint language sql stable set search_path = '' as $$
  with history as (
    select t.business_date, t.posting_number, sum(-e.advance_delta_paise) over (
      order by t.business_date, t.posting_number rows between unbounded preceding and current row
    ) as used
    from public.financial_party_entries e join public.financial_transactions t
      on t.business_id = e.business_id and t.id = e.transaction_id
    left join public.financial_transactions original
      on original.business_id = t.business_id and original.id = t.reverses_id
    where t.business_id = p_business and coalesce(t.advance_source_id, original.advance_source_id) = p_source
  )
  select (source.advance_delta_paise - greatest(
    coalesce((select used from history where business_date <= p_date order by business_date desc, posting_number desc limit 1), 0),
    coalesce((select max(used) from history where business_date > p_date), 0)
  ))::bigint
  from public.financial_party_entries source
  where source.business_id = p_business and source.transaction_id = p_source
$$;

create function kural_private.financial_process(
  p_business uuid, p_request uuid, p_payload jsonb, p_confirmation text, p_preview boolean
)
returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_fingerprint bytea;
  v_request kural_private.financial_requests%rowtype;
  v_party public.parties%rowtype;
  v_item public.items%rowtype;
  v_original public.financial_transactions%rowtype;
  v_id uuid;
  v_party_id uuid;
  v_source_id uuid;
  v_number bigint;
  v_kind text;
  v_date date;
  v_note text;
  v_method text;
  v_category text;
  v_allowed text[];
  v_total bigint := 0;
  v_paid bigint := 0;
  v_cash bigint := 0;
  v_due bigint := 0;
  v_advance bigint := 0;
  v_remaining bigint;
  v_allocations jsonb := '{}'::jsonb;
  v_line jsonb;
  v_lines jsonb := '[]'::jsonb;
  v_quantity bigint;
  v_unit_paise bigint;
  v_tax_bps bigint;
  v_discount_value bigint;
  v_discount_mode text;
  v_tax_mode text;
  v_unit_discount bigint;
  v_gross bigint;
  v_line_total bigint;
  v_line_tax bigint;
  v_line_discount bigint;
  v_bill record;
  v_bill_id uuid;
  v_allocation bigint;
  v_input jsonb;
  v_deltas jsonb;
  v_quote jsonb;
  v_confirmation text;
  v_needs_advance_confirmation boolean := false;
  v_review_lines jsonb;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  -- The preview uses a snapshot, without any row lock. For posting, lock
  -- the membership and business writer state before reading financial data.
  if p_preview then
    perform 1 from public.business_members
      where business_id = p_business and user_id = v_actor and active and role in ('owner','manager');
  else
    perform 1 from public.business_members
      where business_id = p_business and user_id = v_actor and active and role in ('owner','manager')
      for share;
  end if;
  if not found then
    raise exception 'Active owner or manager required' using errcode = '42501';
  end if;
  if (not p_preview and p_request is null) or jsonb_typeof(p_payload) is distinct from 'object'
     or octet_length(p_payload::text) > 65536 then
    raise exception 'Invalid posting request' using errcode = '22023';
  end if;

  if not p_preview then
    if p_confirmation is null or p_confirmation !~ '^[0-9a-f]{64}$' then
      raise exception 'Review required' using errcode = 'PT409';
    end if;
    v_fingerprint := sha256(convert_to(jsonb_build_array(p_payload, p_confirmation)::text, 'UTF8'));
    insert into kural_private.financial_counters(business_id, last_number) values (p_business, 1)
    on conflict (business_id) do update set last_number = financial_counters.last_number + 1
    returning last_number into v_number;

    select * into v_request from kural_private.financial_requests
      where business_id = p_business and request_id = p_request;
    if found then
      if v_request.fingerprint <> v_fingerprint or v_request.actor_id <> v_actor then
        raise exception 'Posting request already used by a different input or actor' using errcode = '22023';
      end if;
      return kural_private.financial_result(p_business, v_request.transaction_id);
    end if;
  end if;

  v_kind := p_payload->>'kind';
  v_allowed := case v_kind
    when 'sale' then array['party_id','lines','amount_paise','paid_paise','paid_in_full','payment_method','expected_total_paise']
    when 'purchase' then array['party_id','lines','paid_paise','paid_in_full','payment_method','expected_total_paise']
    when 'collection' then array['party_id','amount_paise','payment_method','allocations','allow_advance']
    when 'payment' then array['party_id','amount_paise','payment_method','allocations','allow_advance']
    when 'apply_advance' then array['party_id','advance_source_id','amount_paise','allocations']
    when 'opening_balance' then array['party_id','amount_paise']
    when 'opening_stock' then array['lines']
    when 'expense' then array['amount_paise','payment_method','category']
    when 'reversal' then array['transaction_id']
  end;
  if v_allowed is null or exists (
    select 1 from jsonb_object_keys(p_payload) as k
    where not (k = any(v_allowed || array['kind','business_date','note']))
  ) then raise exception 'Unexpected posting fields' using errcode = '22023'; end if;

  if p_payload->>'business_date' is null or (p_payload->>'business_date') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'Invalid business date' using errcode = '22023';
  end if;
  v_date := (p_payload->>'business_date')::date;
  if v_date > (statement_timestamp() at time zone 'Asia/Kolkata')::date then
    raise exception 'Future posting date' using errcode = '22023';
  end if;
  if p_payload ? 'note' and jsonb_typeof(p_payload->'note') not in ('string','null') then
    raise exception 'Invalid note' using errcode = '22023';
  end if;
  v_note := nullif(btrim(p_payload->>'note'), '');
  if char_length(v_note) > 500 then raise exception 'Note is too long' using errcode = '22023'; end if;
  v_method := p_payload->>'payment_method';
  if v_method is not null and v_method not in ('cash','upi','bank','card','other') then
    raise exception 'Invalid payment method' using errcode = '22023';
  end if;

  v_party_id := (p_payload->>'party_id')::uuid;
  if v_party_id is not null then
    if p_preview then
      select * into v_party from public.parties where business_id = p_business and id = v_party_id;
    else
      select * into v_party from public.parties where business_id = p_business and id = v_party_id for update;
    end if;
    if not found or v_party.archived then raise exception 'Active party required' using errcode = '22023'; end if;
  end if;
  if (v_kind in ('purchase','collection','payment','opening_balance','apply_advance') and v_party_id is null)
     or (v_party_id is not null and v_kind in ('sale','collection') and v_party.kind <> 'customer')
     or (v_party_id is not null and v_kind in ('purchase','payment') and v_party.kind <> 'supplier') then
    raise exception 'Invalid party for transaction' using errcode = '22023';
  end if;

  if v_kind = 'reversal' then
    select * into v_original from public.financial_transactions
      where business_id = p_business and id = (p_payload->>'transaction_id')::uuid;
    if not found or v_original.kind = 'reversal' or v_note is null or v_date < v_original.business_date then
      raise exception 'Original transaction, valid date and reason required' using errcode = '22023';
    end if;
    if exists (select 1 from public.financial_transactions where business_id = p_business and reverses_id = v_original.id) then
      raise exception 'Transaction already reversed' using errcode = '23514';
    end if;
    -- A bill or funding receipt cannot be reversed before all its dependent
    -- allocations have been reversed. Later-dated reversal is not sufficient.
    if exists (
      select 1
      from public.financial_transactions dependent
      where dependent.business_id = p_business
        and (dependent.advance_source_id = v_original.id or exists (
          select 1 from public.financial_allocations a
          where a.business_id = p_business and a.bill_id = v_original.id
            and a.transaction_id = dependent.id and a.delta_paise > 0
        ))
        and not exists (
          select 1 from public.financial_transactions r
          where r.business_id = p_business and r.reverses_id = dependent.id and r.business_date <= v_date
        )
    ) then raise exception 'Reverse dependent allocations first' using errcode = '23514'; end if;
    v_party_id := v_original.party_id;
    v_total := v_original.total_paise;
    v_paid := v_original.paid_paise;
    v_cash := -v_original.cash_delta_paise;
    v_method := v_original.payment_method;
  elsif v_kind in ('sale','purchase','opening_stock') then
    if v_kind = 'sale' and p_payload ? 'amount_paise' then
      if p_payload ? 'lines' then raise exception 'Choose amount or item lines' using errcode = '22023'; end if;
      v_total := kural_private.financial_uint(p_payload->>'amount_paise', 1000000000000, 1);
    else
      if jsonb_typeof(p_payload->'lines') is distinct from 'array' then
        raise exception 'Item lines required' using errcode = '22023';
      end if;
      if jsonb_array_length(p_payload->'lines') not between 1 and 100
         or (v_kind = 'opening_stock' and jsonb_array_length(p_payload->'lines') <> 1) then
        raise exception 'Invalid line count' using errcode = '22023';
      end if;
      for v_line in select value from jsonb_array_elements(p_payload->'lines') loop
        if jsonb_typeof(v_line) <> 'object' then raise exception 'Invalid stock line' using errcode = '22023'; end if;
        if exists (
          select 1 from jsonb_object_keys(v_line) as k
          where not (k = any(case when v_kind = 'opening_stock'
            then array['item_id','quantity_thousandths','unit_paise']
            else array['item_id','quantity_thousandths','unit_paise','tax_mode','tax_bps','discount_mode','discount_value'] end))
        ) then raise exception 'Unexpected item line fields' using errcode = '22023'; end if;
        if p_preview then
          select * into v_item from public.items where business_id = p_business and id = (v_line->>'item_id')::uuid;
        else
          select * into v_item from public.items where business_id = p_business and id = (v_line->>'item_id')::uuid for update;
        end if;
        if not found then raise exception 'Invalid item for business' using errcode = '22023'; end if;
        v_quantity := kural_private.financial_uint(v_line->>'quantity_thousandths', 1000000000, 1);
        v_unit_paise := kural_private.financial_uint(v_line->>'unit_paise', 1000000000000);
        v_tax_mode := coalesce(v_line->>'tax_mode', 'inclusive');
        v_discount_mode := coalesce(v_line->>'discount_mode', 'fixed');
        v_tax_bps := kural_private.financial_uint(coalesce(v_line->>'tax_bps','0'), 10000);
        if v_tax_mode not in ('inclusive','exclusive') or v_discount_mode not in ('fixed','percent') then
          raise exception 'Invalid pricing mode' using errcode = '22023';
        end if;
        v_discount_value := kural_private.financial_uint(coalesce(v_line->>'discount_value','0'),
          case when v_discount_mode = 'fixed' then v_unit_paise else 10000 end);
        v_unit_discount := case when v_discount_mode = 'fixed' then v_discount_value
          else round(v_unit_paise::numeric * v_discount_value / 10000)::bigint end;
        v_gross := v_unit_paise - v_unit_discount;
        if v_tax_mode = 'exclusive' then v_gross := round(v_gross::numeric * (10000 + v_tax_bps) / 10000)::bigint; end if;
        -- Numeric intermediates avoid overflow even for the largest allowed operands.
        if round(v_gross::numeric * v_quantity / 1000) > 1000000000000 then
          raise exception 'Line total exceeds supported limit' using errcode = '22023';
        end if;
        v_line_total := round(v_gross::numeric * v_quantity / 1000)::bigint;
        v_line_tax := case when v_tax_mode = 'inclusive'
          then round(v_line_total::numeric * v_tax_bps / (10000 + v_tax_bps))::bigint
          else v_line_total - round((v_unit_paise - v_unit_discount)::numeric * v_quantity / 1000)::bigint end;
        v_line_discount := round(v_unit_discount::numeric * v_quantity / 1000)::bigint;
        if v_line_discount > 1000000000000 then
          raise exception 'Line discount exceeds supported limit' using errcode = '22023';
        end if;
        if v_kind <> 'opening_stock' and v_line_total = 0 then
          raise exception 'Trade item line must have a positive total' using errcode = '22023';
        end if;

        if v_kind = 'opening_stock' and exists (
          select 1 from public.financial_stock_movements m
          join public.financial_transactions t on t.business_id = m.business_id and t.id = m.transaction_id
          left join public.financial_transactions original on original.business_id = t.business_id and original.id = t.reverses_id
          where m.business_id = p_business and m.item_id = v_item.id
            and (coalesce(original.kind, t.kind) <> 'opening_stock'
              or t.business_date > v_date
              or (t.kind = 'opening_stock' and not exists (
                select 1 from public.financial_transactions r
                where r.business_id = p_business and r.reverses_id = t.id and r.business_date <= v_date
              )))
        ) then raise exception 'Opening stock must precede trading and cannot be duplicated' using errcode = '23514'; end if;

        v_total := v_total + v_line_total;
        if v_total > 1000000000000 then raise exception 'Transaction total exceeds supported limit' using errcode = '22023'; end if;
        v_lines := v_lines || jsonb_build_array(jsonb_build_object(
          'item_id', v_item.id, 'item_name', v_item.name, 'unit', v_item.unit,
          'quantity_thousandths', v_quantity, 'unit_paise', v_unit_paise, 'tax_mode', v_tax_mode,
          'tax_bps', v_tax_bps, 'discount_mode', v_discount_mode, 'discount_value', v_discount_value,
          'discount_paise', v_line_discount, 'tax_paise', v_line_tax, 'total_paise', v_line_total
        ));
      end loop;
    end if;

    if v_kind <> 'opening_stock' then
      if p_payload ? 'expected_total_paise'
         and kural_private.financial_uint(p_payload->>'expected_total_paise', 1000000000000, 1) <> v_total then
        raise exception 'Reviewed total changed' using errcode = '23514';
      end if;
      if p_payload ? 'paid_in_full' then
        if (p_payload->'paid_in_full') is distinct from 'true'::jsonb or p_payload ? 'paid_paise' then
          raise exception 'Choose a paid amount or full payment' using errcode = '22023';
        end if;
        v_paid := v_total;
      else
        v_paid := kural_private.financial_uint(p_payload->>'paid_paise', v_total);
      end if;
      if v_paid > 0 and v_method is null then raise exception 'Payment method required' using errcode = '22023'; end if;
      if v_party_id is null and v_paid <> v_total then
        raise exception 'An unpaid sale requires a customer' using errcode = '22023';
      end if;
      v_due := v_total - v_paid;
      v_cash := case when v_kind = 'sale' then v_paid else -v_paid end;
    end if;
  else
    v_total := kural_private.financial_uint(p_payload->>'amount_paise', 1000000000000, 1);
    if v_kind = 'opening_balance' then
      if exists (
        select 1 from public.financial_party_entries e
        join public.financial_transactions t on t.business_id = e.business_id and t.id = e.transaction_id
        left join public.financial_transactions original on original.business_id = t.business_id and original.id = t.reverses_id
        where e.business_id = p_business and e.party_id = v_party_id
          and ((coalesce(original.kind,t.kind) <> 'opening_balance' and t.business_date <= v_date)
            or (t.kind = 'reversal' and original.kind = 'opening_balance' and t.business_date > v_date)
            or (t.kind = 'opening_balance' and not exists (
              select 1 from public.financial_transactions r
              where r.business_id = p_business and r.reverses_id = t.id and r.business_date <= v_date
            )))
      ) then raise exception 'Opening balance would duplicate or follow prior activity' using errcode = '23514'; end if;
      v_due := v_total;
    elsif v_kind = 'expense' then
      v_category := p_payload->>'category';
      if v_method is null or v_category is null or v_category not in ('rent','electricity','transport','salary','maintenance','other') then
        raise exception 'Expense category and payment method required' using errcode = '22023';
      end if;
      v_paid := v_total;
      v_cash := -v_total;
    else
      if v_kind = 'apply_advance' then
        v_source_id := (p_payload->>'advance_source_id')::uuid;
        if not exists (
          select 1 from public.financial_transactions t
          where t.business_id = p_business and t.id = v_source_id and t.party_id = v_party_id
            and t.kind in ('collection','payment') and t.business_date <= v_date
            and not exists (select 1 from public.financial_transactions r where r.business_id = p_business and r.reverses_id = t.id)
        ) or coalesce(kural_private.financial_advance_room(p_business, v_source_id, v_date), 0) < v_total then
          raise exception 'Insufficient eligible advance' using errcode = '23514';
        end if;
      else
        if v_method is null then raise exception 'Payment method required' using errcode = '22023'; end if;
        if p_payload ? 'allow_advance' and jsonb_typeof(p_payload->'allow_advance') <> 'boolean' then
          raise exception 'Invalid advance confirmation' using errcode = '22023';
        end if;
        v_paid := v_total;
        v_cash := case when v_kind = 'collection' then v_total else -v_total end;
      end if;

      v_remaining := v_total;
      if p_payload ? 'allocations' then
        if jsonb_typeof(p_payload->'allocations') <> 'array'
           or jsonb_array_length(p_payload->'allocations') > 100 then
          raise exception 'Invalid manual allocation list' using errcode = '22023';
        end if;
        for v_input in select value from jsonb_array_elements(p_payload->'allocations') loop
          if jsonb_typeof(v_input) <> 'object' then raise exception 'Invalid allocation' using errcode = '22023'; end if;
          if exists (select 1 from jsonb_object_keys(v_input) k where k not in ('bill_id','amount_paise')) then
            raise exception 'Unexpected allocation fields' using errcode = '22023';
          end if;
          v_bill_id := (v_input->>'bill_id')::uuid;
          v_allocation := kural_private.financial_uint(v_input->>'amount_paise', v_remaining, 1);
          if not exists (
            select 1 from public.financial_bill_balances b
            where b.business_id = p_business and b.bill_id = v_bill_id and b.party_id = v_party_id and b.business_date <= v_date
          ) or v_allocations ? v_bill_id::text
            or v_allocation > kural_private.financial_bill_room(p_business, v_bill_id, v_date) then
            raise exception 'Ineligible bill, duplicate bill or excessive allocation' using errcode = '23514';
          end if;
          v_allocations := v_allocations || jsonb_build_object(v_bill_id::text,v_allocation);
          v_remaining := v_remaining - v_allocation;
        end loop;
      else
        for v_bill in
          select b.bill_id, kural_private.financial_bill_room(p_business,b.bill_id,v_date) as room
          from public.financial_bill_balances b
          where b.business_id = p_business and b.party_id = v_party_id and b.business_date <= v_date and b.outstanding_paise > 0
          order by b.business_date, b.posting_number
        loop
          exit when v_remaining = 0;
          v_allocation := least(v_remaining, v_bill.room);
          if v_allocation > 0 then
            v_allocations := v_allocations || jsonb_build_object(v_bill.bill_id::text,v_allocation);
            v_remaining := v_remaining - v_allocation;
          end if;
        end loop;
      end if;
      if v_remaining > 0 and v_kind = 'apply_advance' then
        raise exception 'The full advance application must be allocated' using errcode = '23514';
      end if;
      v_needs_advance_confirmation := v_remaining > 0
        and not coalesce((p_payload->>'allow_advance')::boolean, false);
      v_due := -(v_total - v_remaining);
      v_advance := case when v_kind = 'apply_advance' then -v_total else v_remaining end;
    end if;
  end if;

  if v_kind = 'reversal' then
    select coalesce(jsonb_object_agg(item_id, -delta_thousandths), '{}'::jsonb)
      into v_deltas from public.financial_stock_movements
      where business_id = p_business and transaction_id = v_original.id;
    select coalesce(jsonb_object_agg(bill_id, -delta_paise), '{}'::jsonb)
      into v_allocations from public.financial_allocations
      where business_id = p_business and transaction_id = v_original.id;
    select coalesce(jsonb_agg(to_jsonb(l) - 'business_id' - 'transaction_id' order by l.line_number), '[]'::jsonb)
      into v_lines from public.financial_lines l
      where l.business_id = p_business and l.transaction_id = v_original.id;
    if v_party_id is not null then
      select -due_delta_paise, -advance_delta_paise into strict v_due, v_advance
        from public.financial_party_entries where business_id = p_business and transaction_id = v_original.id;
      select * into strict v_party from public.parties where business_id = p_business and id = v_party_id;
    end if;
  else
    select coalesce(jsonb_object_agg(item_id, delta), '{}'::jsonb) into v_deltas
    from (
      select line->>'item_id' as item_id,
             sum((line->>'quantity_thousandths')::bigint) * case when v_kind = 'sale' then -1 else 1 end as delta
      from jsonb_array_elements(v_lines) as lines(line)
      group by line->>'item_id'
    ) movement;
  end if;

  -- Exact monetary and quantity values on the wire are strings. Include all
  -- rendered draft values and the computed effects in the confirmation digest.
  select coalesce(jsonb_agg(line || jsonb_build_object(
    'quantity_thousandths', line->>'quantity_thousandths', 'unit_paise', line->>'unit_paise',
    'discount_value', line->>'discount_value', 'discount_paise', line->>'discount_paise',
    'tax_paise', line->>'tax_paise', 'total_paise', line->>'total_paise'
  ) order by position), '[]'::jsonb)
  into v_review_lines from jsonb_array_elements(v_lines) with ordinality as listed(line, position);

  v_quote := jsonb_build_object(
    'kind', v_kind, 'business_date', v_date, 'note', v_note, 'payment_method', v_method,
    'party_id', v_party_id, 'party_name', v_party.name,
    'total_paise', v_total::text, 'paid_paise', v_paid::text,
    'pending_paise', (case when v_kind in ('sale','purchase','opening_balance') then v_due else 0 end)::text,
    'cash_delta_paise', v_cash::text, 'advance_delta_paise', v_advance::text,
    'advance_amount_paise', (case when v_kind in ('collection','payment') then v_advance else 0 end)::text,
    'requires_advance_confirmation', v_needs_advance_confirmation,
    'party_balances', kural_private.financial_party_quote(p_business, v_party_id, v_date, v_due, v_advance),
    'lines', v_review_lines, 'stock', kural_private.financial_stock_quote(p_business, v_date, v_deltas),
    'allocations', coalesce((select jsonb_agg(jsonb_build_object(
      'bill_id', b.id, 'reference', 'KB-' || b.posting_number::text, 'amount_paise', a.value
    ) order by b.business_date, b.posting_number)
    from jsonb_each_text(v_allocations) a
    join public.financial_transactions b on b.business_id = p_business and b.id = a.key::uuid), '[]'::jsonb)
  );
  v_confirmation := encode(sha256(convert_to(
    jsonb_build_array('v0.15a-review-1', p_business, v_actor, p_payload, v_quote)::text, 'UTF8'
  )), 'hex');
  if p_preview then
    return v_quote || jsonb_build_object('confirmation', v_confirmation);
  end if;
  if v_needs_advance_confirmation or v_confirmation <> p_confirmation then
    raise exception 'Review required' using errcode = 'PT409';
  end if;

  insert into public.financial_transactions (
    business_id, posting_number, kind, business_date, party_id, total_paise, paid_paise,
    cash_delta_paise, payment_method, expense_category, note, reverses_id, advance_source_id, created_by
  ) values (
    p_business, v_number, v_kind, v_date, v_party_id, v_total, v_paid,
    v_cash, v_method, v_category, v_note, v_original.id, v_source_id, v_actor
  ) returning id into v_id;

  if v_kind = 'reversal' then
    -- Original lines stay in place. Reversal links supply the historical price snapshot.
    insert into public.financial_party_entries
      select business_id, v_id, party_id, -due_delta_paise, -advance_delta_paise
      from public.financial_party_entries where business_id = p_business and transaction_id = v_original.id;
    insert into public.financial_allocations
      select business_id, v_id, bill_id, -delta_paise
      from public.financial_allocations where business_id = p_business and transaction_id = v_original.id;
    insert into public.financial_stock_movements
      select business_id, v_id, item_id, -delta_thousandths
      from public.financial_stock_movements where business_id = p_business and transaction_id = v_original.id;
  else
    insert into public.financial_lines (
      business_id, transaction_id, line_number, item_id, item_name, unit, quantity_thousandths,
      unit_paise, tax_mode, tax_bps, discount_mode, discount_value, discount_paise, tax_paise, total_paise
    )
    select p_business, v_id, ordinal, (line->>'item_id')::uuid, line->>'item_name', line->>'unit',
      (line->>'quantity_thousandths')::bigint, (line->>'unit_paise')::bigint, line->>'tax_mode', (line->>'tax_bps')::integer,
      line->>'discount_mode', (line->>'discount_value')::bigint, (line->>'discount_paise')::bigint,
      (line->>'tax_paise')::bigint, (line->>'total_paise')::bigint
    from jsonb_array_elements(v_lines) with ordinality as staged(line, ordinal);

    insert into public.financial_stock_movements
      select p_business, v_id, item_id, sum(quantity_thousandths) * case when v_kind = 'sale' then -1 else 1 end
      from public.financial_lines where business_id = p_business and transaction_id = v_id group by item_id;

    insert into public.financial_allocations
      select p_business, v_id, key::uuid, value::bigint from jsonb_each_text(v_allocations);

    if v_party_id is not null then
      insert into public.financial_party_entries values (p_business, v_id, v_party_id, v_due, v_advance);
      update public.parties set has_transactions = true
        where business_id = p_business and id = v_party_id and not has_transactions;
    end if;
  end if;

  update public.items set has_stock_movements = true
    where business_id = p_business and not has_stock_movements and v_deltas ? id::text;
  insert into public.financial_audit_events (business_id,transaction_id,actor_id,action)
    values (p_business,v_id,v_actor,case when v_kind = 'reversal' then 'reverse' else 'post' end);
  insert into kural_private.financial_requests values (p_business,p_request,v_id,v_fingerprint,v_actor);
  return kural_private.financial_result(p_business, v_id);
end;
$$;

-- STABLE makes the public preview compatible with a read-only transaction.
-- The private shared function has no writes or row locks on that path.
create function public.preview_financial_transaction(p_business uuid, p_payload jsonb)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select kural_private.financial_process(p_business, null, p_payload, null, true)
$$;

create function public.post_financial_transaction(
  p_business uuid, p_request uuid, p_payload jsonb, p_confirmation text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  return kural_private.financial_process(p_business, p_request, p_payload, p_confirmation, false);
exception when check_violation then
  raise exception 'Review required' using errcode = 'PT409';
when invalid_parameter_value then
  -- Keep conflicting idempotency keys distinct. A previously reviewable
  -- draft can become invalid if a party is archived or a reference changes.
  if sqlerrm = 'Posting request already used by a different input or actor' then raise; end if;
  raise exception 'Review required' using errcode = 'PT409';
end;
$$;

revoke all on function kural_private.financial_immutable(),
  kural_private.guard_item_unit(),
  kural_private.financial_uint(text,bigint,bigint),
  kural_private.financial_result(uuid,uuid),
  kural_private.financial_stock_quote(uuid,date,jsonb),
  kural_private.financial_party_quote(uuid,uuid,date,bigint,bigint),
  kural_private.financial_bill_room(uuid,uuid,date),
  kural_private.financial_advance_room(uuid,uuid,date),
  kural_private.financial_process(uuid,uuid,jsonb,text,boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.preview_financial_transaction(uuid,jsonb),
  public.post_financial_transaction(uuid,uuid,jsonb,text) from public, anon, authenticated, service_role;
grant execute on function public.preview_financial_transaction(uuid,jsonb),
  public.post_financial_transaction(uuid,uuid,jsonb,text) to authenticated;
$kural_20261203000300$]::text[]);

-- 20261203000400_financial_read_models.sql
-- Keep the browser-facing reporting views subject to the underlying tenant RLS.
create view public.financial_activity with (security_invoker = true) as
select t.business_id, t.id, t.kind, t.business_date, t.posting_number, t.party_id,
       p.name as party_name, t.total_paise, t.paid_paise as original_paid_paise,
       case when active_bill.bill_id is not null then t.total_paise - active_bill.outstanding_paise
         else t.paid_paise end::bigint as paid_paise,
       active_bill.outstanding_paise::bigint as outstanding_paise,
       t.note, t.payment_method, t.cash_delta_paise, t.reverses_id, r.id as reversed_by,
       case
         when r.id is not null then 'reversed'
         when active_bill.bill_id is not null and active_bill.outstanding_paise = 0 then 'paid'
         when active_bill.bill_id is not null and active_bill.outstanding_paise = t.total_paise then 'unpaid'
         when active_bill.bill_id is not null then 'partial'
         when t.kind = 'sale' then 'paid'
         else 'posted'
       end as status,
       t.expense_category
from public.financial_transactions t
left join public.parties p on (p.business_id,p.id)=(t.business_id,t.party_id)
left join public.financial_bill_balances active_bill on (active_bill.business_id,active_bill.bill_id)=(t.business_id,t.id)
left join public.financial_transactions r on (r.business_id,r.reverses_id)=(t.business_id,t.id);

create view public.financial_available_advances with (security_invoker = true) as
with usage as (
  select t.business_id, coalesce(t.advance_source_id, original.advance_source_id) as source_id,
         sum(e.advance_delta_paise) as delta
  from public.financial_party_entries e
  join public.financial_transactions t on (t.business_id,t.id)=(e.business_id,e.transaction_id)
  left join public.financial_transactions original on (original.business_id,original.id)=(t.business_id,t.reverses_id)
  where coalesce(t.advance_source_id, original.advance_source_id) is not null
  group by 1,2
)
select e.business_id, t.id as source_id, e.party_id, t.business_date, t.posting_number,
       (e.advance_delta_paise + coalesce(u.delta,0))::bigint as available_paise
from public.financial_party_entries e
join public.financial_transactions t on (t.business_id,t.id)=(e.business_id,e.transaction_id)
left join usage u on (u.business_id,u.source_id)=(t.business_id,t.id)
where t.kind in ('collection','payment')
  and e.advance_delta_paise + coalesce(u.delta,0) > 0
  and not exists (
    select 1 from public.financial_transactions r
    where (r.business_id,r.reverses_id)=(t.business_id,t.id)
  );

revoke all on public.financial_activity, public.financial_available_advances from public, anon, authenticated, service_role;
grant select on public.financial_activity, public.financial_available_advances to authenticated;

insert into supabase_migrations.schema_migrations(version,name,statements)
values ('20261203000400','financial_read_models',array[$kural_20261203000400$
-- Keep the browser-facing reporting views subject to the underlying tenant RLS.
create view public.financial_activity with (security_invoker = true) as
select t.business_id, t.id, t.kind, t.business_date, t.posting_number, t.party_id,
       p.name as party_name, t.total_paise, t.paid_paise as original_paid_paise,
       case when active_bill.bill_id is not null then t.total_paise - active_bill.outstanding_paise
         else t.paid_paise end::bigint as paid_paise,
       active_bill.outstanding_paise::bigint as outstanding_paise,
       t.note, t.payment_method, t.cash_delta_paise, t.reverses_id, r.id as reversed_by,
       case
         when r.id is not null then 'reversed'
         when active_bill.bill_id is not null and active_bill.outstanding_paise = 0 then 'paid'
         when active_bill.bill_id is not null and active_bill.outstanding_paise = t.total_paise then 'unpaid'
         when active_bill.bill_id is not null then 'partial'
         when t.kind = 'sale' then 'paid'
         else 'posted'
       end as status,
       t.expense_category
from public.financial_transactions t
left join public.parties p on (p.business_id,p.id)=(t.business_id,t.party_id)
left join public.financial_bill_balances active_bill on (active_bill.business_id,active_bill.bill_id)=(t.business_id,t.id)
left join public.financial_transactions r on (r.business_id,r.reverses_id)=(t.business_id,t.id);

create view public.financial_available_advances with (security_invoker = true) as
with usage as (
  select t.business_id, coalesce(t.advance_source_id, original.advance_source_id) as source_id,
         sum(e.advance_delta_paise) as delta
  from public.financial_party_entries e
  join public.financial_transactions t on (t.business_id,t.id)=(e.business_id,e.transaction_id)
  left join public.financial_transactions original on (original.business_id,original.id)=(t.business_id,t.reverses_id)
  where coalesce(t.advance_source_id, original.advance_source_id) is not null
  group by 1,2
)
select e.business_id, t.id as source_id, e.party_id, t.business_date, t.posting_number,
       (e.advance_delta_paise + coalesce(u.delta,0))::bigint as available_paise
from public.financial_party_entries e
join public.financial_transactions t on (t.business_id,t.id)=(e.business_id,e.transaction_id)
left join usage u on (u.business_id,u.source_id)=(t.business_id,t.id)
where t.kind in ('collection','payment')
  and e.advance_delta_paise + coalesce(u.delta,0) > 0
  and not exists (
    select 1 from public.financial_transactions r
    where (r.business_id,r.reverses_id)=(t.business_id,t.id)
  );

revoke all on public.financial_activity, public.financial_available_advances from public, anon, authenticated, service_role;
grant select on public.financial_activity, public.financial_available_advances to authenticated;
$kural_20261203000400$]::text[]);

-- 20261203000500_financial_workspace.sql
-- Only the staged wrapper's owner may call the posting primitive.
alter function public.post_financial_transaction(uuid,uuid,jsonb,text) set schema kural_private;
revoke all on function kural_private.post_financial_transaction(uuid,uuid,jsonb,text)
  from public, anon, authenticated, service_role;

-- Pending submissions are private operational state. The posting journal stays immutable.
create table kural_private.financial_pending (
  business_id uuid not null references public.businesses(id),
  actor_id uuid not null references auth.users(id),
  request_id uuid not null,
  payload jsonb,
  confirmation text,
  state text not null default 'pending',
  primary key (business_id, actor_id),
  check (state in ('pending', 'review_required', 'posted', 'idle')),
  check ((payload is null) = (state in ('posted','idle'))),
  check ((confirmation is not null) = (state = 'pending'))
);
alter table kural_private.financial_pending enable row level security;
revoke all on kural_private.financial_pending from public, anon, authenticated, service_role;

create function kural_private.financial_recovery_actor(p_business uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  perform 1 from public.business_members
    where business_id = p_business and user_id = actor and active and role in ('owner','manager')
    for share;
  if not found then
    raise exception 'Active owner or manager required' using errcode = '42501';
  end if;
  return actor;
end;
$$;

create function public.financial_submission_status(p_business uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := kural_private.financial_recovery_actor(p_business);
  pending kural_private.financial_pending%rowtype;
  transaction_id uuid;
begin
  select * into pending from kural_private.financial_pending
    where business_id = p_business and actor_id = actor;
  if not found then return jsonb_build_object('state','none','generation',null); end if;
  if pending.state = 'idle' then
    return jsonb_build_object('state','none','generation',pending.request_id);
  end if;
  select r.transaction_id into transaction_id from kural_private.financial_requests r
    where r.business_id = p_business and r.actor_id = actor and r.request_id = pending.request_id;
  if transaction_id is not null then
    return jsonb_build_object('state','posted','request',pending.request_id,
      'result',kural_private.financial_result(p_business,transaction_id));
  end if;
  return jsonb_build_object('state',pending.state,'request',pending.request_id)
    || case when pending.state = 'review_required' then jsonb_build_object('payload',pending.payload)
      else '{}'::jsonb end;
end;
$$;

create function public.stage_financial_submission(p_business uuid, p_request uuid, p_payload jsonb, p_confirmation text, p_generation uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := kural_private.financial_recovery_actor(p_business);
  receipt kural_private.financial_requests%rowtype;
begin
  if p_request is null or p_confirmation is null or p_confirmation !~ '^[0-9a-f]{64}$'
     or jsonb_typeof(p_payload) is distinct from 'object' or octet_length(p_payload::text) > 65536 then
    raise exception 'Invalid reviewed submission' using errcode = '22023';
  end if;
  select * into receipt from kural_private.financial_requests
    where business_id = p_business and actor_id = actor and request_id = p_request;
  if found then
    if receipt.fingerprint <> sha256(convert_to(jsonb_build_array(p_payload,p_confirmation)::text,'UTF8')) then
      raise exception 'Posting request already used by a different input' using errcode = '22023';
    end if;
    return jsonb_build_object('state','posted','request',p_request,
      'result',kural_private.financial_result(p_business,receipt.transaction_id));
  end if;
  -- An unresolved or unacknowledged submission occupies the actor's slot.
  -- Competing tabs never replace it or make a second posting from that slot.
  if p_generation is null then
    insert into kural_private.financial_pending(business_id, actor_id, request_id, payload, confirmation)
      values (p_business, actor, p_request, p_payload, p_confirmation)
      on conflict (business_id, actor_id) do nothing;
  else
    update kural_private.financial_pending set request_id = p_request, payload = p_payload,
      confirmation = p_confirmation, state = 'pending'
      where business_id = p_business and actor_id = actor and state = 'idle'
        and request_id = p_generation and p_request <> p_generation;
  end if;
  select * into receipt from kural_private.financial_requests
    where business_id = p_business and actor_id = actor and request_id = p_request;
  if found then
    if receipt.fingerprint <> sha256(convert_to(jsonb_build_array(p_payload,p_confirmation)::text,'UTF8')) then
      raise exception 'Posting request already used by a different input' using errcode = '22023';
    end if;
    update kural_private.financial_pending set state = 'posted', payload = null, confirmation = null
      where business_id = p_business and actor_id = actor and request_id = p_request and state = 'pending';
    return jsonb_build_object('state','posted','request',p_request,
      'result',kural_private.financial_result(p_business,receipt.transaction_id));
  end if;
  return public.financial_submission_status(p_business);
end;
$$;

create function public.submit_staged_financial_transaction(p_business uuid, p_request uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := kural_private.financial_recovery_actor(p_business);
  pending kural_private.financial_pending%rowtype;
  receipt uuid;
begin
  select * into pending from kural_private.financial_pending
    where business_id = p_business and actor_id = actor and request_id = p_request for update;
  if not found or pending.state = 'idle' then
    select transaction_id into receipt from kural_private.financial_requests
      where business_id = p_business and actor_id = actor and request_id = p_request;
    if receipt is not null then
      return jsonb_build_object('state','posted','request',p_request,
        'result',kural_private.financial_result(p_business,receipt));
    end if;
    return public.financial_submission_status(p_business);
  end if;
  if pending.state = 'pending' then
    begin
      perform kural_private.post_financial_transaction(p_business,p_request,pending.payload,pending.confirmation);
      update kural_private.financial_pending set state = 'posted', payload = null, confirmation = null
        where business_id = p_business and actor_id = actor;
    exception when sqlstate 'PT409' then
      update kural_private.financial_pending set state = 'review_required', confirmation = null
        where business_id = p_business and actor_id = actor;
    end;
  end if;
  return public.financial_submission_status(p_business);
end;
$$;

create function public.acknowledge_financial_submission(p_business uuid, p_request uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor uuid := kural_private.financial_recovery_actor(p_business);
begin
  update kural_private.financial_pending set state = 'idle', payload = null, confirmation = null
    where business_id = p_business and actor_id = actor and request_id = p_request
      and state in ('posted', 'review_required');
  return found;
end;
$$;

-- These reports inherit the underlying table policies.
create view public.financial_stock_history with (security_invoker = true) as
select m.business_id, m.item_id, t.id, t.business_date, t.posting_number, t.kind,
       m.delta_thousandths,
       (sum(m.delta_thousandths) over (partition by m.business_id,m.item_id
          order by t.business_date,t.posting_number rows unbounded preceding))::bigint as balance_thousandths
from public.financial_stock_movements m
join public.financial_transactions t on (t.business_id,t.id)=(m.business_id,m.transaction_id);

create view public.financial_ledger_history with (security_invoker = true) as
select e.business_id, e.party_id, t.id, t.business_date, t.posting_number, t.kind,
       e.due_delta_paise, e.advance_delta_paise,
       (sum(e.due_delta_paise) over w)::bigint as due_paise,
       (sum(e.advance_delta_paise) over w)::bigint as advance_paise
from public.financial_party_entries e
join public.financial_transactions t on (t.business_id,t.id)=(e.business_id,e.transaction_id)
window w as (partition by e.business_id,e.party_id
  order by t.business_date,t.posting_number rows unbounded preceding);

create view public.financial_summary with (security_invoker = true) as
select b.id as business_id,
       (select coalesce(sum(a.due_paise),0)::text from public.financial_party_balances a
        join public.parties p on (p.business_id,p.id)=(a.business_id,a.party_id)
        where a.business_id=b.id and p.kind='customer') as receivable_paise,
       (select coalesce(sum(a.due_paise),0)::text from public.financial_party_balances a
        join public.parties p on (p.business_id,p.id)=(a.business_id,a.party_id)
        where a.business_id=b.id and p.kind='supplier') as payable_paise,
       (select coalesce(sum(t.cash_delta_paise),0)::text from public.financial_transactions t
        where t.business_id=b.id) as cash_movement_paise,
       (select coalesce(sum(a.total_paise),0)::text from public.financial_activity a
        where a.business_id=b.id and a.kind='expense' and a.status <> 'reversed') as expense_paise,
       (select count(*) from public.financial_inventory_balances i
        where i.business_id=b.id and i.quantity_thousandths > 0) as stocked_items
from public.businesses b;

revoke all on function kural_private.financial_recovery_actor(uuid) from public, anon, authenticated, service_role;
revoke all on function public.financial_submission_status(uuid), public.stage_financial_submission(uuid,uuid,jsonb,text,uuid),
  public.submit_staged_financial_transaction(uuid,uuid), public.acknowledge_financial_submission(uuid,uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.financial_submission_status(uuid), public.stage_financial_submission(uuid,uuid,jsonb,text,uuid),
  public.submit_staged_financial_transaction(uuid,uuid), public.acknowledge_financial_submission(uuid,uuid) to authenticated;
revoke all on public.financial_stock_history, public.financial_ledger_history, public.financial_summary from public, anon, authenticated, service_role;
grant select on public.financial_stock_history, public.financial_ledger_history, public.financial_summary to authenticated;

insert into supabase_migrations.schema_migrations(version,name,statements)
values ('20261203000500','financial_workspace',array[$kural_20261203000500$
-- Only the staged wrapper's owner may call the posting primitive.
alter function public.post_financial_transaction(uuid,uuid,jsonb,text) set schema kural_private;
revoke all on function kural_private.post_financial_transaction(uuid,uuid,jsonb,text)
  from public, anon, authenticated, service_role;

-- Pending submissions are private operational state. The posting journal stays immutable.
create table kural_private.financial_pending (
  business_id uuid not null references public.businesses(id),
  actor_id uuid not null references auth.users(id),
  request_id uuid not null,
  payload jsonb,
  confirmation text,
  state text not null default 'pending',
  primary key (business_id, actor_id),
  check (state in ('pending', 'review_required', 'posted', 'idle')),
  check ((payload is null) = (state in ('posted','idle'))),
  check ((confirmation is not null) = (state = 'pending'))
);
alter table kural_private.financial_pending enable row level security;
revoke all on kural_private.financial_pending from public, anon, authenticated, service_role;

create function kural_private.financial_recovery_actor(p_business uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  perform 1 from public.business_members
    where business_id = p_business and user_id = actor and active and role in ('owner','manager')
    for share;
  if not found then
    raise exception 'Active owner or manager required' using errcode = '42501';
  end if;
  return actor;
end;
$$;

create function public.financial_submission_status(p_business uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := kural_private.financial_recovery_actor(p_business);
  pending kural_private.financial_pending%rowtype;
  transaction_id uuid;
begin
  select * into pending from kural_private.financial_pending
    where business_id = p_business and actor_id = actor;
  if not found then return jsonb_build_object('state','none','generation',null); end if;
  if pending.state = 'idle' then
    return jsonb_build_object('state','none','generation',pending.request_id);
  end if;
  select r.transaction_id into transaction_id from kural_private.financial_requests r
    where r.business_id = p_business and r.actor_id = actor and r.request_id = pending.request_id;
  if transaction_id is not null then
    return jsonb_build_object('state','posted','request',pending.request_id,
      'result',kural_private.financial_result(p_business,transaction_id));
  end if;
  return jsonb_build_object('state',pending.state,'request',pending.request_id)
    || case when pending.state = 'review_required' then jsonb_build_object('payload',pending.payload)
      else '{}'::jsonb end;
end;
$$;

create function public.stage_financial_submission(p_business uuid, p_request uuid, p_payload jsonb, p_confirmation text, p_generation uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := kural_private.financial_recovery_actor(p_business);
  receipt kural_private.financial_requests%rowtype;
begin
  if p_request is null or p_confirmation is null or p_confirmation !~ '^[0-9a-f]{64}$'
     or jsonb_typeof(p_payload) is distinct from 'object' or octet_length(p_payload::text) > 65536 then
    raise exception 'Invalid reviewed submission' using errcode = '22023';
  end if;
  select * into receipt from kural_private.financial_requests
    where business_id = p_business and actor_id = actor and request_id = p_request;
  if found then
    if receipt.fingerprint <> sha256(convert_to(jsonb_build_array(p_payload,p_confirmation)::text,'UTF8')) then
      raise exception 'Posting request already used by a different input' using errcode = '22023';
    end if;
    return jsonb_build_object('state','posted','request',p_request,
      'result',kural_private.financial_result(p_business,receipt.transaction_id));
  end if;
  -- An unresolved or unacknowledged submission occupies the actor's slot.
  -- Competing tabs never replace it or make a second posting from that slot.
  if p_generation is null then
    insert into kural_private.financial_pending(business_id, actor_id, request_id, payload, confirmation)
      values (p_business, actor, p_request, p_payload, p_confirmation)
      on conflict (business_id, actor_id) do nothing;
  else
    update kural_private.financial_pending set request_id = p_request, payload = p_payload,
      confirmation = p_confirmation, state = 'pending'
      where business_id = p_business and actor_id = actor and state = 'idle'
        and request_id = p_generation and p_request <> p_generation;
  end if;
  select * into receipt from kural_private.financial_requests
    where business_id = p_business and actor_id = actor and request_id = p_request;
  if found then
    if receipt.fingerprint <> sha256(convert_to(jsonb_build_array(p_payload,p_confirmation)::text,'UTF8')) then
      raise exception 'Posting request already used by a different input' using errcode = '22023';
    end if;
    update kural_private.financial_pending set state = 'posted', payload = null, confirmation = null
      where business_id = p_business and actor_id = actor and request_id = p_request and state = 'pending';
    return jsonb_build_object('state','posted','request',p_request,
      'result',kural_private.financial_result(p_business,receipt.transaction_id));
  end if;
  return public.financial_submission_status(p_business);
end;
$$;

create function public.submit_staged_financial_transaction(p_business uuid, p_request uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := kural_private.financial_recovery_actor(p_business);
  pending kural_private.financial_pending%rowtype;
  receipt uuid;
begin
  select * into pending from kural_private.financial_pending
    where business_id = p_business and actor_id = actor and request_id = p_request for update;
  if not found or pending.state = 'idle' then
    select transaction_id into receipt from kural_private.financial_requests
      where business_id = p_business and actor_id = actor and request_id = p_request;
    if receipt is not null then
      return jsonb_build_object('state','posted','request',p_request,
        'result',kural_private.financial_result(p_business,receipt));
    end if;
    return public.financial_submission_status(p_business);
  end if;
  if pending.state = 'pending' then
    begin
      perform kural_private.post_financial_transaction(p_business,p_request,pending.payload,pending.confirmation);
      update kural_private.financial_pending set state = 'posted', payload = null, confirmation = null
        where business_id = p_business and actor_id = actor;
    exception when sqlstate 'PT409' then
      update kural_private.financial_pending set state = 'review_required', confirmation = null
        where business_id = p_business and actor_id = actor;
    end;
  end if;
  return public.financial_submission_status(p_business);
end;
$$;

create function public.acknowledge_financial_submission(p_business uuid, p_request uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor uuid := kural_private.financial_recovery_actor(p_business);
begin
  update kural_private.financial_pending set state = 'idle', payload = null, confirmation = null
    where business_id = p_business and actor_id = actor and request_id = p_request
      and state in ('posted', 'review_required');
  return found;
end;
$$;

-- These reports inherit the underlying table policies.
create view public.financial_stock_history with (security_invoker = true) as
select m.business_id, m.item_id, t.id, t.business_date, t.posting_number, t.kind,
       m.delta_thousandths,
       (sum(m.delta_thousandths) over (partition by m.business_id,m.item_id
          order by t.business_date,t.posting_number rows unbounded preceding))::bigint as balance_thousandths
from public.financial_stock_movements m
join public.financial_transactions t on (t.business_id,t.id)=(m.business_id,m.transaction_id);

create view public.financial_ledger_history with (security_invoker = true) as
select e.business_id, e.party_id, t.id, t.business_date, t.posting_number, t.kind,
       e.due_delta_paise, e.advance_delta_paise,
       (sum(e.due_delta_paise) over w)::bigint as due_paise,
       (sum(e.advance_delta_paise) over w)::bigint as advance_paise
from public.financial_party_entries e
join public.financial_transactions t on (t.business_id,t.id)=(e.business_id,e.transaction_id)
window w as (partition by e.business_id,e.party_id
  order by t.business_date,t.posting_number rows unbounded preceding);

create view public.financial_summary with (security_invoker = true) as
select b.id as business_id,
       (select coalesce(sum(a.due_paise),0)::text from public.financial_party_balances a
        join public.parties p on (p.business_id,p.id)=(a.business_id,a.party_id)
        where a.business_id=b.id and p.kind='customer') as receivable_paise,
       (select coalesce(sum(a.due_paise),0)::text from public.financial_party_balances a
        join public.parties p on (p.business_id,p.id)=(a.business_id,a.party_id)
        where a.business_id=b.id and p.kind='supplier') as payable_paise,
       (select coalesce(sum(t.cash_delta_paise),0)::text from public.financial_transactions t
        where t.business_id=b.id) as cash_movement_paise,
       (select coalesce(sum(a.total_paise),0)::text from public.financial_activity a
        where a.business_id=b.id and a.kind='expense' and a.status <> 'reversed') as expense_paise,
       (select count(*) from public.financial_inventory_balances i
        where i.business_id=b.id and i.quantity_thousandths > 0) as stocked_items
from public.businesses b;

revoke all on function kural_private.financial_recovery_actor(uuid) from public, anon, authenticated, service_role;
revoke all on function public.financial_submission_status(uuid), public.stage_financial_submission(uuid,uuid,jsonb,text,uuid),
  public.submit_staged_financial_transaction(uuid,uuid), public.acknowledge_financial_submission(uuid,uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.financial_submission_status(uuid), public.stage_financial_submission(uuid,uuid,jsonb,text,uuid),
  public.submit_staged_financial_transaction(uuid,uuid), public.acknowledge_financial_submission(uuid,uuid) to authenticated;
revoke all on public.financial_stock_history, public.financial_ledger_history, public.financial_summary from public, anon, authenticated, service_role;
grant select on public.financial_stock_history, public.financial_ledger_history, public.financial_summary to authenticated;
$kural_20261203000500$]::text[]);

do $release_check$
declare failed text;
begin
with expected_tables(name) as (
  values ('financial_transactions'), ('financial_lines'), ('financial_party_entries'),
    ('financial_allocations'), ('financial_stock_movements'), ('financial_audit_events')
), expected_views(name) as (
  values ('financial_bill_balances'), ('financial_party_balances'), ('financial_inventory_balances'),
    ('financial_activity'), ('financial_available_advances'), ('financial_stock_history'),
    ('financial_ledger_history'), ('financial_summary')
), expected_rpcs(signature) as (
  values ('preview_financial_transaction(uuid,jsonb)'), ('financial_submission_status(uuid)'),
    ('stage_financial_submission(uuid,uuid,jsonb,text,uuid)'), ('submit_staged_financial_transaction(uuid,uuid)'),
    ('acknowledge_financial_submission(uuid,uuid)')
), checks(check_name, ok) as (
  select 'Financial tables, read policies, immutable writes and grants', count(*) = 6 and coalesce(bool_and(
    c.relrowsecurity
    and has_table_privilege('authenticated', c.oid, 'SELECT')
    and not has_table_privilege('authenticated', c.oid, 'INSERT,UPDATE,DELETE,TRUNCATE')
    and not has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
    and exists (select 1 from pg_policies p where p.schemaname='public' and p.tablename=t.name
      and p.policyname='financial_member_read' and p.cmd='SELECT' and p.roles=array['authenticated']::name[])
    and (select count(*) from pg_policies p where p.schemaname='public' and p.tablename=t.name)=1
    and exists (select 1 from pg_trigger g where g.tgrelid=c.oid and g.tgname='financial_immutable'
      and g.tgenabled='O')
  ),false)
  from expected_tables t join pg_class c on c.oid=to_regclass('public.'||t.name)
  union all
  select 'Invoker views and read-only grants', count(*)=8 and coalesce(bool_and(
    'security_invoker=true'=any(c.reloptions)
    and has_table_privilege('authenticated',c.oid,'SELECT')
    and not has_table_privilege('authenticated',c.oid,'INSERT,UPDATE,DELETE,TRUNCATE')
    and not has_table_privilege('anon',c.oid,'SELECT')),false)
  from expected_views v join pg_class c on c.oid=to_regclass('public.'||v.name) and c.relkind='v'
  union all
  select 'Only authenticated users can call the approved RPCs', count(*)=5 and coalesce(bool_and(
    has_function_privilege('authenticated',p.oid,'EXECUTE')
    and not has_function_privilege('anon',p.oid,'EXECUTE')
    and not has_function_privilege('service_role',p.oid,'EXECUTE')),false)
  from expected_rpcs r join pg_proc p on p.oid=to_regprocedure('public.'||r.signature)
  union all
  select 'Direct posting unavailable to browser and service roles',
    to_regprocedure('public.post_financial_transaction(uuid,uuid,jsonb,text)') is null
    and to_regprocedure('kural_private.post_financial_transaction(uuid,uuid,jsonb,text)') is not null
    and not has_function_privilege('authenticated','kural_private.post_financial_transaction(uuid,uuid,jsonb,text)','EXECUTE')
    and not has_function_privilege('anon','kural_private.post_financial_transaction(uuid,uuid,jsonb,text)','EXECUTE')
    and not has_function_privilege('service_role','kural_private.post_financial_transaction(uuid,uuid,jsonb,text)','EXECUTE')
  union all
  select 'Recovery state is private and protected',
    exists (select 1 from pg_class where oid=to_regclass('kural_private.financial_pending') and relrowsecurity)
    and not has_table_privilege('authenticated','kural_private.financial_pending','SELECT,INSERT,UPDATE,DELETE')
    and not has_table_privilege('anon','kural_private.financial_pending','SELECT,INSERT,UPDATE,DELETE')
  union all
  select 'History recorded for V0.13 through V0.15', count(*)=5
  from supabase_migrations.schema_migrations
  where version in ('20261203000100','20261203000200','20261203000300','20261203000400','20261203000500')
  union all
  select 'Transaction, audit and receipt coverage', not exists (
    select 1 from public.financial_transactions t
    left join public.financial_audit_events a on (a.business_id,a.transaction_id)=(t.business_id,t.id)
    left join kural_private.financial_requests r on (r.business_id,r.transaction_id)=(t.business_id,t.id)
    where a.transaction_id is null or r.transaction_id is null or a.actor_id <> r.actor_id)
  union all
  select 'Historical stock and party limits', not exists (
    select 1 from public.financial_stock_history where balance_thousandths not between 0 and 1000000000000000)
    and not exists (select 1 from public.financial_ledger_history
      where due_paise < 0 or advance_paise < 0)
  union all
  select 'Bill allocations and receivables reconcile', not exists (
    select 1 from public.financial_bill_balances where outstanding_paise < 0)
    and not exists (
      select 1 from public.financial_party_balances p
      left join (select business_id,party_id,sum(outstanding_paise) due from public.financial_bill_balances
        group by business_id,party_id) b using(business_id,party_id)
      where p.due_paise <> coalesce(b.due,0))
  union all
  select 'Inventory and movement history reconcile', not exists (
    select 1 from public.financial_inventory_balances i
    join (select distinct on (business_id,item_id) business_id,item_id,balance_thousandths
      from public.financial_stock_history order by business_id,item_id,business_date desc,posting_number desc) m
    using(business_id,item_id) where i.quantity_thousandths <> m.balance_thousandths)
)
select string_agg(check_name, ', ' order by check_name) into failed
from checks where ok is distinct from true;
if failed is not null then
  raise exception 'V0.15 stopped: %', failed;
end if;
end;
$release_check$;

rollback;
