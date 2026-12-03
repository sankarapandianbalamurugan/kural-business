begin;

create schema if not exists kural_private;
revoke all on schema kural_private from public, anon, authenticated;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 100),
  preferred_language text not null default 'en' check (preferred_language in ('en', 'ta')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id),
  onboarding_request_id uuid not null,
  shop_name text not null check (char_length(btrim(shop_name)) between 1 and 120),
  owner_name text not null check (char_length(btrim(owner_name)) between 1 and 100),
  category text not null check (category in ('hardware', 'grocery', 'electrical', 'wholesale', 'retail', 'other')),
  phone text check (phone ~ '^\+91[6-9][0-9]{9}$'),
  address text check (char_length(address) <= 300),
  email text check (char_length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  gstin text check (gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  timezone text not null default 'Asia/Kolkata',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (created_by, onboarding_request_id)
);

create table public.business_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id),
  role text not null check (role in ('owner', 'manager', 'staff', 'viewer')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, user_id)
);

create unique index business_single_active_owner
  on public.business_members (business_id) where active and role = 'owner';
create index business_members_active_user
  on public.business_members (user_id, business_id) where active;

create table public.business_settings (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  currency text not null default 'INR' check (currency = 'INR'),
  receipt_prefix text not null default 'KB-' check (receipt_prefix ~ '^[A-Za-z0-9-]{1,12}$'),
  receipt_paper text not null default '80mm' check (receipt_paper in ('A4', 'A5', '58mm', '80mm')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create function kural_private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function kural_private.touch_updated_at() from public, anon, authenticated;

create trigger profiles_touch before update on public.profiles for each row execute function kural_private.touch_updated_at();
create trigger businesses_touch before update on public.businesses for each row execute function kural_private.touch_updated_at();
create trigger business_members_touch before update on public.business_members for each row execute function kural_private.touch_updated_at();
create trigger business_settings_touch before update on public.business_settings for each row execute function kural_private.touch_updated_at();

alter table public.profiles enable row level security;
alter table public.businesses enable row level security;
alter table public.business_members enable row level security;
alter table public.business_settings enable row level security;

-- Make privileges explicit even on projects with broad default grants.
revoke all on public.profiles, public.businesses, public.business_members, public.business_settings
  from public, anon, authenticated;
grant select on public.profiles, public.businesses, public.business_members, public.business_settings to authenticated;
grant update (preferred_language) on public.profiles to authenticated;

create policy profiles_read_self on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy memberships_read_active_self on public.business_members for select to authenticated
  using (active and user_id = (select auth.uid()));
create policy businesses_read_active_members on public.businesses for select to authenticated using (
  exists (select 1 from public.business_members m where m.business_id = businesses.id and m.active and m.user_id = (select auth.uid()))
);
create policy settings_read_active_members on public.business_settings for select to authenticated using (
  exists (select 1 from public.business_members m where m.business_id = business_settings.business_id and m.active and m.user_id = (select auth.uid()))
);

create function public.create_business(
  p_request_id uuid, p_shop_name text, p_owner_name text, p_category text,
  p_phone text default null, p_address text default null, p_email text default null,
  p_gstin text default null, p_language text default 'en'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
  v_existing public.businesses%rowtype;
  v_shop text := pg_catalog.btrim(p_shop_name);
  v_owner text := pg_catalog.btrim(p_owner_name);
  v_phone text := nullif(pg_catalog.btrim(p_phone), '');
  v_address text := nullif(pg_catalog.btrim(p_address), '');
  v_email text := nullif(pg_catalog.btrim(p_email), '');
  v_gstin text := nullif(pg_catalog.upper(pg_catalog.btrim(p_gstin)), '');
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_request_id is null or p_language is null or p_language not in ('en', 'ta') then
    raise exception 'Invalid onboarding request' using errcode = '22023';
  end if;

  insert into public.businesses (created_by, onboarding_request_id, shop_name, owner_name, category, phone, address, email, gstin)
  values (v_user, p_request_id, v_shop, v_owner, p_category, v_phone, v_address, v_email, v_gstin)
  on conflict (created_by, onboarding_request_id) do nothing
  returning id into v_id;

  if v_id is null then
    select * into strict v_existing from public.businesses where created_by = v_user and onboarding_request_id = p_request_id;
    if not exists (select 1 from public.business_members where business_id = v_existing.id and user_id = v_user and active and role = 'owner') then
      raise exception 'Active owner membership required' using errcode = '42501';
    end if;
    if row(v_existing.shop_name, v_existing.owner_name, v_existing.category, v_existing.phone, v_existing.address, v_existing.email, v_existing.gstin)
        is distinct from row(v_shop, v_owner, p_category, v_phone, v_address, v_email, v_gstin) then
      raise exception 'Onboarding request already used' using errcode = '22023';
    end if;
    return v_existing.id;
  end if;

  insert into public.profiles (id, display_name, preferred_language)
  values (v_user, v_owner, p_language) on conflict (id) do nothing;
  insert into public.business_members (business_id, user_id, role) values (v_id, v_user, 'owner');
  insert into public.business_settings (business_id) values (v_id);
  return v_id;
end;
$$;

revoke all on function public.create_business(uuid, text, text, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.create_business(uuid, text, text, text, text, text, text, text, text)
  to authenticated;

commit;
