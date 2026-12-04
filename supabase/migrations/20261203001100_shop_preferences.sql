begin;
alter table public.business_settings add column new_item_tax_inclusive boolean not null default true;
alter table public.business_settings add column invoice_whatsapp_enabled boolean not null default true;

create function public.save_shop_profile(p_business uuid,p_name text,p_owner text,p_category text,p_phone text,
  p_email text,p_address text,p_gstin text,p_prefix text,p_paper text,p_footer text,p_show_logo boolean,
  p_tax_inclusive boolean,p_whatsapp boolean,p_logo_action text,p_mime text,p_image text)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.business_members where business_id=p_business and user_id=auth.uid()
    and active and role='owner' for share;
  if not found then raise exception 'Active shop owner required' using errcode='42501'; end if;
  if p_logo_action is null or p_logo_action not in ('keep','remove','replace') then
    raise exception 'Invalid logo action' using errcode='22023';
  end if;
  update public.businesses set shop_name=btrim(p_name), owner_name=btrim(p_owner),category=p_category,
    phone=nullif(btrim(p_phone),''), email=nullif(btrim(p_email),''),
    address=nullif(btrim(p_address),''), gstin=nullif(upper(btrim(p_gstin)),'')
    where id=p_business;
  update public.business_settings set receipt_prefix=btrim(p_prefix),receipt_paper=p_paper,
    invoice_footer=btrim(p_footer),invoice_show_logo=p_show_logo,
    new_item_tax_inclusive=p_tax_inclusive,invoice_whatsapp_enabled=p_whatsapp
    where business_id=p_business;
  if p_logo_action='remove' then delete from public.business_logos where business_id=p_business;
  elsif p_logo_action='replace' then
    insert into public.business_logos(business_id,mime,image_base64) values(p_business,p_mime,p_image)
      on conflict(business_id) do update set mime=excluded.mime,image_base64=excluded.image_base64;
  end if;
end
$$;
revoke all on function public.save_shop_profile(uuid,text,text,text,text,text,text,text,text,text,text,boolean,boolean,boolean,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function public.save_shop_profile(uuid,text,text,text,text,text,text,text,text,text,text,boolean,boolean,boolean,text,text,text)
  to authenticated;
commit;
