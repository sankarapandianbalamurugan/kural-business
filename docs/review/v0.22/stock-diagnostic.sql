-- Run only as an authorized shop operator with a read-only direct connection.
-- Replace both zero UUIDs with the exact shop and item IDs. Keep results private.
begin transaction isolation level repeatable read read only;
set local statement_timeout = '15s';

with target as (
  select id, business_id, unit, has_stock_movements
  from public.items
  where business_id = '00000000-0000-0000-0000-000000000000'::uuid
    and id = '00000000-0000-0000-0000-000000000000'::uuid
), timeline as (
  select h.*, t.created_at as recorded_at, t.reverses_id,
         count(*) over (partition by h.business_id, h.item_id, h.id) as copies
  from target i
  join public.financial_stock_history h on (h.business_id,h.item_id)=(i.business_id,i.id)
  join public.financial_transactions t on (t.business_id,t.id)=(h.business_id,h.id)
)
select h.business_date, h.recorded_at at time zone 'Asia/Kolkata' as recorded_ist,
       h.posting_number, h.kind, original.posting_number as reverses_posting_number,
       i.unit, (h.balance_thousandths-h.delta_thousandths)/1000.0 as previous_stock,
       h.delta_thousandths/1000.0 as movement,
       h.balance_thousandths/1000.0 as resulting_stock, h.copies as rows_per_posting,
       coalesce(b.quantity_thousandths,0)/1000.0 as current_stock,
       i.has_stock_movements
from target i
left join timeline h on (h.business_id,h.item_id)=(i.business_id,i.id)
left join public.financial_transactions original
  on (original.business_id,original.id)=(h.business_id,h.reverses_id)
left join public.financial_inventory_balances b on (b.business_id,b.item_id)=(i.business_id,i.id)
order by h.business_date,h.posting_number;

rollback;
