begin;

create function public.financial_dashboard(p_business uuid, p_from date default null, p_to date default null)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with shop as (
    select b.id, (statement_timestamp() at time zone b.timezone)::date as today, s.currency
    from public.businesses b
    join public.business_settings s on s.business_id = b.id
    where b.id = p_business
  ), periods as (
    select 'today' as period, today as starts, today as ends from shop
    union all select 'week', today - (extract(isodow from today)::int - 1), today from shop
    union all select 'month', date_trunc('month',today::timestamp)::date, today from shop
    union all select 'custom', p_from, p_to from shop
      where p_from is not null and p_to is not null and p_from <= p_to
  ), totals as (
    select p.period, p.starts, p.ends,
      coalesce(sum((case when t.kind='reversal' then -t.total_paise else t.total_paise end))
        filter (where coalesce(o.kind,t.kind)='sale'),0)::text as sales,
      coalesce(sum((case when t.kind='reversal' then -t.total_paise else t.total_paise end))
        filter (where coalesce(o.kind,t.kind)='purchase'),0)::text as purchases,
      coalesce(sum((case when t.kind='reversal' then -t.total_paise else t.total_paise end))
        filter (where coalesce(o.kind,t.kind)='expense'),0)::text as expenses,
      coalesce(sum((case when t.kind='reversal' then -t.total_paise else t.total_paise end))
        filter (where coalesce(o.kind,t.kind)='collection'),0)::text as collections,
      coalesce(sum((case when t.kind='reversal' then -t.total_paise else t.total_paise end))
        filter (where coalesce(o.kind,t.kind)='payment'),0)::text as supplier_payments,
      coalesce(sum(t.cash_delta_paise) filter (where t.cash_delta_paise>0),0)::text as inflow,
      coalesce(-sum(t.cash_delta_paise) filter (where t.cash_delta_paise<0),0)::text as outflow,
      count(t.id) filter (where t.kind='reversal') as reversals
    from periods p
    left join public.financial_transactions t on t.business_id=p_business and t.business_date between p.starts and p.ends
    left join public.financial_transactions o on o.business_id=t.business_id and o.id=t.reverses_id
    group by p.period,p.starts,p.ends
  ), outstanding as (
    select coalesce(sum(b.due_paise) filter (where p.kind='customer'),0)::text as receivable,
      coalesce(sum(b.due_paise) filter (where p.kind='supplier'),0)::text as payable
    from public.financial_party_balances b
    join public.parties p on p.business_id=b.business_id and p.id=b.party_id
    where b.business_id=p_business
  ), recent as (
    select id, posting_number, kind, business_date, total_paise::text as total
    from public.financial_transactions where business_id=p_business
    order by business_date desc,posting_number desc limit 5
  )
  select jsonb_build_object('currency',shop.currency,'today',shop.today,
    'periods',(select jsonb_object_agg(period,to_jsonb(t)-'period') from totals t),
    'receivable',outstanding.receivable,'payable',outstanding.payable,
    'recent',(select coalesce(jsonb_agg(to_jsonb(r) order by business_date desc,posting_number desc),'[]'::jsonb) from recent r))
  from shop cross join outstanding
$$;

revoke all on function public.financial_dashboard(uuid,date,date) from public, anon, authenticated, service_role;
grant execute on function public.financial_dashboard(uuid,date,date) to authenticated;
commit;
