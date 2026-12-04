begin;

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

commit;
