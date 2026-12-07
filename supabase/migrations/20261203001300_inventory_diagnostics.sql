begin;

-- Preserve posting outcomes and quote digests. Add diagnostics only on rejection.
create or replace function kural_private.financial_stock_quote(
  p_business uuid, p_date date, p_deltas jsonb
) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_result jsonb;
  v_invalid boolean;
  v_shortfall jsonb;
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
    select item_id, business_date, posting_number, delta,
      sum(delta) over (partition by item_id order by business_date, posting_number nulls last
        rows between unbounded preceding and current row) as balance
    from events
  ), item_checks as (
    select item_id,
      coalesce(sum(delta) filter (where posting_number is not null), 0) as current_before,
      max(balance - delta) filter (where posting_number is null) as before_on_date,
      max(balance) filter (where posting_number is null) as after_on_date,
      sum(delta) as current_after,
      min(balance) as min_balance, max(balance) as max_balance,
      min(balance) filter (where posting_number is null or business_date > p_date) as min_from_date,
      max(delta) filter (where posting_number is null) as proposed_delta
    from history group by item_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'item_id', item_id, 'before_thousandths', current_before::text,
    'before_on_date_thousandths', before_on_date::text,
    'after_on_date_thousandths', after_on_date::text,
    'after_thousandths', current_after::text
  ) order by item_id), '[]'::jsonb),
    coalesce(bool_or(min_balance < 0 or max_balance > 1000000000000000), false),
    (jsonb_agg(jsonb_build_object(
      'item_id', item_id,
      'on_date_thousandths', before_on_date::text,
      'safe_thousandths', greatest(0, min_from_date - proposed_delta)::text
    ) order by item_id) filter (where proposed_delta < 0 and min_from_date < 0))->0
  into v_result, v_invalid, v_shortfall from item_checks;
  if v_invalid then
    raise exception 'Invalid historical stock balance'
      using errcode = '23514', detail = coalesce(v_shortfall::text, '');
  end if;
  return v_result;
end;
$$;

create or replace view public.financial_stock_history with (security_invoker = true) as
select m.business_id, m.item_id, t.id, t.business_date, t.posting_number, t.kind,
       m.delta_thousandths,
       (sum(m.delta_thousandths) over (partition by m.business_id,m.item_id
          order by t.business_date,t.posting_number rows unbounded preceding))::bigint as balance_thousandths,
       t.created_at
from public.financial_stock_movements m
join public.financial_transactions t on (t.business_id,t.id)=(m.business_id,m.transaction_id);

commit;
