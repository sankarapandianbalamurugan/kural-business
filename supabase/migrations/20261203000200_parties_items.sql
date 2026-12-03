begin;

create table public.parties (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  kind text not null check (kind in ('customer', 'supplier')),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 120),
  phone text check (phone ~ '^\+91[6-9][0-9]{9}$'),
  archived boolean not null default false,
  -- A future posting function must set this in the same transaction as any
  -- party-linked entry, including an opening balance. Browser roles cannot set it.
  has_transactions boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index parties_business_kind_name on public.parties (business_id, kind, lower(name));
create unique index parties_business_kind_phone on public.parties (business_id, kind, phone) where phone is not null;

create table public.items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 120),
  unit text not null check (unit = btrim(unit) and char_length(unit) between 1 and 30),
  sale_paise bigint not null check (sale_paise between 0 and 1000000000000),
  purchase_paise bigint not null check (purchase_paise between 0 and 1000000000000),
  sale_tax_mode text not null default 'inclusive' check (sale_tax_mode in ('inclusive', 'exclusive')),
  purchase_tax_mode text not null default 'inclusive' check (purchase_tax_mode in ('inclusive', 'exclusive')),
  sale_tax_basis_points integer not null default 0 check (sale_tax_basis_points between 0 and 10000),
  purchase_tax_basis_points integer not null default 0 check (purchase_tax_basis_points between 0 and 10000),
  sale_discount_mode text not null default 'fixed' check (sale_discount_mode in ('fixed', 'percent')),
  purchase_discount_mode text not null default 'fixed' check (purchase_discount_mode in ('fixed', 'percent')),
  sale_discount bigint not null default 0 check (
    sale_discount between 0 and (case sale_discount_mode when 'fixed' then sale_paise else 10000 end)
  ),
  purchase_discount bigint not null default 0 check (
    purchase_discount between 0 and (case purchase_discount_mode when 'fixed' then purchase_paise else 10000 end)
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index items_business_name on public.items (business_id, lower(name));

create function kural_private.guard_party_transactions() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.has_transactions then
      raise exception 'Parties with transactions cannot be deleted' using errcode = '23514';
    end if;
    return old;
  end if;

  if old.has_transactions and (
    not new.has_transactions or
    row(new.name, new.phone, new.kind, new.business_id) is distinct from
    row(old.name, old.phone, old.kind, old.business_id)
  ) then
    raise exception 'Parties with transactions cannot be edited' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function kural_private.guard_party_transactions() from public, anon, authenticated;
create trigger parties_guard_transactions before update or delete on public.parties
  for each row execute function kural_private.guard_party_transactions();
create trigger parties_touch before update on public.parties for each row execute function kural_private.touch_updated_at();
create trigger items_touch before update on public.items for each row execute function kural_private.touch_updated_at();

alter table public.parties enable row level security;
alter table public.items enable row level security;
revoke all on public.parties, public.items from public, anon, authenticated;
grant select on public.parties, public.items to authenticated;
grant insert (business_id, kind, name, phone), update (name, phone, archived) on public.parties to authenticated;
grant delete on public.parties to authenticated;
grant insert (business_id, name, unit, sale_paise, purchase_paise, sale_tax_mode, purchase_tax_mode,
  sale_tax_basis_points, purchase_tax_basis_points, sale_discount_mode, purchase_discount_mode, sale_discount, purchase_discount)
  on public.items to authenticated;
grant update (name, unit, sale_paise, purchase_paise, sale_tax_mode, purchase_tax_mode,
  sale_tax_basis_points, purchase_tax_basis_points, sale_discount_mode, purchase_discount_mode, sale_discount, purchase_discount)
  on public.items to authenticated;

-- Policies read the caller's active membership through V0.13 membership RLS.
create policy parties_member_read on public.parties for select to authenticated using (
  exists (select 1 from public.business_members m where m.business_id = parties.business_id and m.user_id = (select auth.uid()) and m.active)
);
create policy parties_manager_insert on public.parties for insert to authenticated with check (
  exists (select 1 from public.business_members m where m.business_id = parties.business_id and m.user_id = (select auth.uid()) and m.active and m.role in ('owner','manager'))
);
create policy parties_manager_update on public.parties for update to authenticated using (
  exists (select 1 from public.business_members m where m.business_id = parties.business_id and m.user_id = (select auth.uid()) and m.active and m.role in ('owner','manager'))
) with check (
  exists (select 1 from public.business_members m where m.business_id = parties.business_id and m.user_id = (select auth.uid()) and m.active and m.role in ('owner','manager'))
);
create policy parties_manager_delete on public.parties for delete to authenticated using (
  not has_transactions and exists (
    select 1 from public.business_members m where m.business_id = parties.business_id and m.user_id = (select auth.uid()) and m.active and m.role in ('owner','manager')
  )
);
create policy items_member_read on public.items for select to authenticated using (
  exists (select 1 from public.business_members m where m.business_id = items.business_id and m.user_id = (select auth.uid()) and m.active)
);
create policy items_manager_insert on public.items for insert to authenticated with check (
  exists (select 1 from public.business_members m where m.business_id = items.business_id and m.user_id = (select auth.uid()) and m.active and m.role in ('owner','manager'))
);
create policy items_manager_update on public.items for update to authenticated using (
  exists (select 1 from public.business_members m where m.business_id = items.business_id and m.user_id = (select auth.uid()) and m.active and m.role in ('owner','manager'))
) with check (
  exists (select 1 from public.business_members m where m.business_id = items.business_id and m.user_id = (select auth.uid()) and m.active and m.role in ('owner','manager'))
);

commit;
