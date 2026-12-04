begin;

alter table public.items add column low_stock_thousandths bigint
  check (low_stock_thousandths between 0 and 1000000000);
grant insert (low_stock_thousandths), update (low_stock_thousandths) on public.items to authenticated;

create view public.financial_stock_alerts with (security_invoker=true) as
select i.business_id,i.id,i.name,i.unit,coalesce(b.quantity_thousandths,0)::text as quantity,
  i.low_stock_thousandths::text as threshold,
  case when coalesce(b.quantity_thousandths,0)=0 then 'out'
    when coalesce(b.quantity_thousandths,0)<=i.low_stock_thousandths then 'low'
    else 'available' end as status
from public.items i
left join public.financial_inventory_balances b on (b.business_id,b.item_id)=(i.business_id,i.id);
revoke all on public.financial_stock_alerts from public, anon, authenticated, service_role;
grant select on public.financial_stock_alerts to authenticated;

-- All report access runs under the same RLS policies as the source records.
create function public.financial_report_rows(
  p_business uuid, p_report text, p_from date default null, p_to date default null,
  p_party uuid default null, p_item uuid default null, p_kind text default null,
  p_offset integer default 0, p_export boolean default false
) returns table (
  reference text, business_date date, transaction_type text, name text, unit text,
  quantity_thousandths text, total_paise text, paid_paise text, outstanding_paise text,
  cash_paise text, status text, tax_paise text, discount_paise text
)
language sql stable security invoker set search_path = ''
as $$
  with rows as (
    select a.posting_number sort, a.id key, 'KB-'||a.posting_number as reference,
      a.business_date,a.kind as transaction_type,a.party_name as name,case when p_item is not null then l.unit end as unit,
      case when p_item is not null then l.quantity end as quantity_thousandths,
      ((case when a.kind='reversal' then -1 else 1 end) *
        (case when p_item is not null then l.total else a.total_paise end))::text as total_paise,
      case when p_item is null and a.kind<>'reversal' then a.paid_paise::text end as paid_paise,
      case when p_item is null and a.kind<>'reversal' then a.outstanding_paise::text end as outstanding_paise,
      case when p_item is null then a.cash_delta_paise::text end as cash_paise,
      a.status,
      ((case when a.kind='reversal' then -1 else 1 end) * l.tax)::text as tax_paise,
      ((case when a.kind='reversal' then -1 else 1 end) * l.discount)::text as discount_paise
    from public.financial_activity a
    left join public.financial_transactions original on original.business_id=a.business_id and original.id=a.reverses_id
    left join lateral (
      select sum(f.quantity_thousandths)::text quantity,min(f.unit) unit,sum(f.total_paise) total,
        sum(f.tax_paise) tax,sum(f.discount_paise) discount
      from public.financial_lines f
      where f.business_id=a.business_id and f.transaction_id=a.id and (p_item is null or f.item_id=p_item)
    ) l on true
    where a.business_id=p_business and (p_from is null or a.business_date>=p_from)
      and (p_to is null or a.business_date<=p_to) and (p_party is null or a.party_id=p_party)
      and (p_kind is null or a.kind=p_kind)
      and (p_item is null or l.total is not null)
      and ((p_report in ('sale','purchase','collection','payment','expense') and coalesce(original.kind,a.kind)=p_report)
        or (p_report='cash' and a.cash_delta_paise<>0)
        or (p_report='cash_in' and a.cash_delta_paise>0)
        or (p_report='cash_out' and a.cash_delta_paise<0) or (p_report='reversal' and a.kind='reversal'))
    union all
    select 0,p.id,null,null,p.kind,p.name,null,null,null,null,coalesce(b.due_paise,0)::text,null,
      case when p.archived then 'archived' else 'active' end,null,null
    from public.parties p
    left join public.financial_party_balances b on (b.business_id,b.party_id)=(p.business_id,p.id)
    where p.business_id=p_business and (p_party is null or p.id=p_party)
      and ((p_report='receivable' and p.kind='customer') or (p_report='payable' and p.kind='supplier'))
    union all
    select 0,s.id,null,null,null,s.name,s.unit,s.quantity,null,null,null,null,s.status,null,null
    from public.financial_stock_alerts s
    where s.business_id=p_business and p_report in ('stock','alerts')
      and (p_item is null or s.id=p_item) and (p_report='stock' or s.status in ('low','out'))
    union all
    select h.posting_number,h.id,'KB-'||h.posting_number,h.business_date,h.kind,i.name,i.unit,
      h.delta_thousandths::text,null,null,null,null,h.balance_thousandths::text,null,null
    from public.financial_stock_history h
    join public.items i on (i.business_id,i.id)=(h.business_id,h.item_id)
    where h.business_id=p_business and p_report='movement' and (p_item is null or h.item_id=p_item)
      and (p_from is null or h.business_date>=p_from) and (p_to is null or h.business_date<=p_to)
      and (p_kind is null or h.kind=p_kind)
  )
  select r.reference,r.business_date,r.transaction_type,r.name,r.unit,r.quantity_thousandths,
    r.total_paise,r.paid_paise,r.outstanding_paise,r.cash_paise,r.status,r.tax_paise,r.discount_paise
  from rows r
  order by r.business_date desc nulls last,r.sort desc,r.name,r.key
  limit case when p_export then 25001 else 51 end
  offset case when p_export then 0 else greatest(p_offset,0) end
$$;
revoke all on function public.financial_report_rows(uuid,text,date,date,uuid,uuid,text,integer,boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.financial_report_rows(uuid,text,date,date,uuid,uuid,text,integer,boolean) to authenticated;

-- Package the export inside one response to keep a consistent snapshot and avoid
-- the PostgREST row cap. Oversize responses return a status rather than partial CSV.
create function public.financial_report_export(p_business uuid,p_report text,p_from date,p_to date,p_party uuid,p_item uuid,p_kind text)
returns jsonb language sql stable security invoker set search_path=''
as $$
  select case when count(*)>25000 then jsonb_build_object('too_large',true)
    else jsonb_build_object('rows',coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb)) end
  from public.financial_report_rows($1,$2,$3,$4,$5,$6,$7,0,true) r
$$;
revoke all on function public.financial_report_export(uuid,text,date,date,uuid,uuid,text)
  from public, anon, authenticated, service_role;
grant execute on function public.financial_report_export(uuid,text,date,date,uuid,uuid,text) to authenticated;
commit;
