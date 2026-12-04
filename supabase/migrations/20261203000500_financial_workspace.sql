begin;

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
commit;
