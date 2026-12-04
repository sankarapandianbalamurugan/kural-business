begin;

-- Internal replay uses invoker privileges and only reads the immutable ledger.
create function public.inventory_cost_events(p_business uuid,p_to date)
returns table (
  item_id uuid, bill_id uuid, event_date date, posting_number bigint,
  quantity bigint, value_paise numeric, cogs_paise numeric, cost_exception boolean
)
language plpgsql stable security invoker set search_path='' set enable_nestloop=off
as $$
declare
  r record;
  current_item uuid;
  stock bigint := 0;
  book numeric := 0;
  acquisition numeric;
  sold_costs jsonb := '{}'::jsonb;
begin
  for r in
    with line_cost as materialized (
      select f.transaction_id,f.item_id,
        sum(f.total_paise) as total,sum(f.tax_paise) as tax,
        sum(f.quantity_thousandths::numeric*f.unit_paise/1000) as opening_value,
        bool_and(f.unit_paise>0) as opening_known
      from public.financial_lines f where f.business_id=p_business
      group by f.transaction_id,f.item_id
    ), reversals as materialized (
      select rev.reverses_id
      from public.financial_transactions rev
      where rev.business_id=p_business and rev.reverses_id is not null and rev.business_date<=p_to
    )
    select m.item_id,m.delta_thousandths as delta,t.id,t.kind,t.business_date,t.posting_number,
      t.reverses_id,o.kind as original_kind,
      rev.reverses_id is not null as has_reversal,
      l.total,l.tax,l.opening_value,l.opening_known
    from public.financial_stock_movements m
    join public.financial_transactions t on t.business_id=m.business_id and t.id=m.transaction_id
    left join public.financial_transactions o on o.business_id=m.business_id and o.id=t.reverses_id
    left join reversals rev on rev.reverses_id=t.id
    left join line_cost l on l.transaction_id=coalesce(t.reverses_id,t.id) and l.item_id=m.item_id
    where m.business_id=p_business and t.business_date<=p_to
    order by m.item_id,t.business_date,t.posting_number
  loop
    if current_item is distinct from r.item_id then
      current_item := r.item_id; stock := 0; book := 0; sold_costs := '{}'::jsonb;
    end if;
    item_id := r.item_id; bill_id := r.id; event_date := r.business_date;
    posting_number := r.posting_number; cogs_paise := null; cost_exception := false;
    if r.kind='sale' then
      if stock>0 and stock+r.delta>=0 then
        cogs_paise := case when stock+r.delta=0 then book else round(book*(-r.delta)/stock,8) end;
      end if;
      book := book-cogs_paise;
      if r.has_reversal then
        sold_costs := sold_costs || jsonb_build_object(r.id::text,cogs_paise);
      end if;
    elsif r.kind='reversal' and r.original_kind='sale' then
      cogs_paise := -(sold_costs->>r.reverses_id::text)::numeric;
      book := book-cogs_paise;
    else
      acquisition := case coalesce(r.original_kind,r.kind)
        when 'opening_stock' then case when r.opening_known then r.opening_value end
        when 'purchase' then case when r.tax=0 and r.total>0 then r.total end
      end;
      if r.kind='reversal' then
        book := book-acquisition;
        if book is null or book<0 or (stock+r.delta=0 and book<>0) then
          cost_exception := true; book := null;
        end if;
      else
        book := book+acquisition;
      end if;
    end if;
    stock := stock+r.delta;
    if stock=0 then book := 0; end if;
    quantity := stock; value_paise := book;
    return next;
  end loop;
end;
$$;

create function public.inventory_cost_report(p_business uuid,p_from date,p_to date)
returns jsonb language sql stable security invoker set search_path='' set enable_nestloop=off
as $$
  with visible as (select 1 from public.businesses where id=p_business),
  events as materialized (
    select e.* from visible cross join lateral public.inventory_cost_events(p_business,p_to) e
  ), latest as (
    select distinct on (item_id) quantity,value_paise
    from events order by item_id,event_date desc,posting_number desc
  ), sale_cost as (
    select bill_id,sum(cogs_paise) as cogs, bool_and(cogs_paise is not null) as covered
    from events group by bill_id
  ), sale_rows as materialized (
    select t.id,t.reverses_id,t.posting_number,t.kind,t.total_paise
    from public.financial_transactions t
    left join public.financial_transactions o on o.business_id=t.business_id and o.id=t.reverses_id
    where t.business_id=p_business and t.business_date between p_from and p_to
      and coalesce(o.kind,t.kind)='sale'
  ), taxes as (
    select f.transaction_id,sum(f.tax_paise) as tax from public.financial_lines f
    join (select distinct coalesce(reverses_id,id) as id from sale_rows) sale on sale.id=f.transaction_id
    where f.business_id=p_business group by f.transaction_id
  ), sales as (
    select 'KB-'||t.posting_number as reference,
      (case when t.kind='reversal' then -1 else 1 end)*(t.total_paise-coalesce(l.tax,0)) as revenue,
      c.cogs,coalesce(c.covered,false) as covered
    from sale_rows t
    left join sale_cost c on c.bill_id=t.id
    left join taxes l on l.transaction_id=coalesce(t.reverses_id,t.id)
  ), result as (
    select count(*) as sales_count,count(*) filter(where covered) as covered_count,
      coalesce(sum(revenue),0) as revenue,
      coalesce(sum(cogs) filter(where covered),0) as cogs
    from sales
  ), inventory as (
    select count(*) filter(where quantity>0 and value_paise is null) as unknown_items,
      coalesce(sum(value_paise),0) as known_value from latest
  )
  select jsonb_build_object('sales_count',sales_count,'covered_count',covered_count,
    'revenue_paise',revenue::text,'covered_cogs_paise',round(cogs)::text,
    'gross_profit_paise',case when sales_count=covered_count and not exists(
      select 1 from events where cost_exception and event_date>=p_from) then round(revenue-cogs)::text end,
    'inventory_paise',case when unknown_items=0 then round(known_value)::text end,
    'unknown_items',unknown_items,
    'cost_exceptions',(select count(*) from events where cost_exception and event_date>=p_from),
    'uncovered_references',(select coalesce(jsonb_agg(reference),'[]'::jsonb) from
      (select reference from sales where not covered order by reference limit 50) missing))
  from visible cross join result cross join inventory
  where p_from is not null and p_to>=p_from
$$;

revoke all on function public.inventory_cost_events(uuid,date),public.inventory_cost_report(uuid,date,date)
  from public, anon, authenticated, service_role;
grant execute on function public.inventory_cost_events(uuid,date),public.inventory_cost_report(uuid,date,date) to authenticated;
commit;
