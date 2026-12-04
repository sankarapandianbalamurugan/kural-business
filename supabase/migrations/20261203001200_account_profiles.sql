begin;
create table public.account_closure_requests (
  user_id uuid primary key references auth.users(id),
  requested_at timestamptz not null default statement_timestamp(),
  status text not null default 'requested' check (status in ('requested','withdrawn'))
);
alter table public.account_closure_requests enable row level security;
revoke all on public.account_closure_requests from public,anon,authenticated,service_role;
grant select on public.account_closure_requests to authenticated;
create policy account_closure_self on public.account_closure_requests for select to authenticated
  using (user_id=(select auth.uid()));

create function public.save_account_profile(p_name text,p_language text)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 if actor is null then raise exception 'Sign-in required' using errcode='42501'; end if;
 insert into public.profiles(id,display_name,preferred_language) values(actor,btrim(p_name),p_language)
 on conflict(id) do update set display_name=excluded.display_name,preferred_language=excluded.preferred_language;
end
$$;

-- This records intent for an operator review. It never removes a user,
-- transfers a business, disables a membership or modifies finance records.
create function public.set_account_closure_request(p_requested boolean)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 if actor is null then raise exception 'Sign-in required' using errcode='42501'; end if;
 if p_requested then
   insert into public.account_closure_requests(user_id) values(actor)
     on conflict(user_id) do update set status='requested',requested_at=statement_timestamp()
     where account_closure_requests.status='withdrawn';
 else
   update public.account_closure_requests set status='withdrawn' where user_id=actor and status='requested';
 end if;
end
$$;
revoke all on function public.save_account_profile(text,text),public.set_account_closure_request(boolean)
 from public,anon,authenticated,service_role;
grant execute on function public.save_account_profile(text,text),public.set_account_closure_request(boolean) to authenticated;
commit;
