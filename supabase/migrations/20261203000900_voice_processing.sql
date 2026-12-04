begin;
alter table public.business_settings
  add column voice_enabled boolean not null default false,
  add column voice_match_items boolean not null default true,
  add column voice_ask_customer boolean not null default true;
create table kural_private.voice_requests (
  business_id uuid not null references public.businesses(id),
  request_id uuid not null,
  actor_id uuid not null references auth.users(id),
  created_at timestamptz not null default statement_timestamp(),
  primary key(business_id,request_id)
);
create index voice_requests_budget on kural_private.voice_requests(business_id,created_at);
alter table kural_private.voice_requests enable row level security;
revoke all on kural_private.voice_requests from public,anon,authenticated,service_role;

create function public.voice_preferences(p_business uuid,p_enabled boolean,p_match boolean,p_ask boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.business_members where business_id=p_business and user_id=auth.uid()
    and active and role='owner' for share;
  if not found then raise exception 'Owner required' using errcode='42501'; end if;
  update public.business_settings set voice_enabled=p_enabled,voice_match_items=p_match,voice_ask_customer=p_ask
    where business_id=p_business;
end
$$;
-- Only the Edge Function may reserve provider usage. It verifies the presented
-- user credential first and passes the resulting actor id, not a client id.
create function public.reserve_voice_request(p_business uuid,p_actor uuid,p_request uuid,p_daily_limit integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare shop_timezone text;
begin
  perform 1 from public.business_members where business_id=p_business and user_id=p_actor
    and active and role in ('owner','manager') for share;
  if not found then raise exception 'Active writer required' using errcode='42501'; end if;
  select b.timezone into shop_timezone
    from public.business_settings s join public.businesses b on b.id=s.business_id
    where s.business_id=p_business and s.voice_enabled for update of s;
  if not found then raise exception 'Voice disabled' using errcode='42501'; end if;
  delete from kural_private.voice_requests where business_id=p_business and created_at<statement_timestamp()-interval '30 days';
  if exists(select 1 from kural_private.voice_requests where business_id=p_business and request_id=p_request) then
    raise exception 'Request already used' using errcode='PT409';
  end if;
  if (select count(*) from kural_private.voice_requests where business_id=p_business
      and created_at >= statement_timestamp()-interval '1 day') >= least(greatest(p_daily_limit,1),250)
    then raise exception 'Voice usage limit' using errcode='PT429'; end if;
  insert into kural_private.voice_requests(business_id,actor_id,request_id) values(p_business,p_actor,p_request);
  return jsonb_build_object('today',(statement_timestamp() at time zone shop_timezone)::date);
end
$$;
revoke all on function public.reserve_voice_request(uuid,uuid,uuid,integer),public.voice_preferences(uuid,boolean,boolean,boolean)
 from public,anon,authenticated,service_role;
grant execute on function public.reserve_voice_request(uuid,uuid,uuid,integer) to service_role;
grant execute on function public.voice_preferences(uuid,boolean,boolean,boolean) to authenticated;
commit;
