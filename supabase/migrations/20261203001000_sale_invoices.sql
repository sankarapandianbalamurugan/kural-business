begin;
alter table public.business_settings add column invoice_footer text not null default ''
  check (char_length(invoice_footer)<=300);
alter table public.business_settings add column invoice_show_logo boolean not null default true;

-- Business-scoped small images are stored in PostgreSQL, with no public bucket.
create table public.business_logos (
  business_id uuid primary key references public.businesses(id),
  mime text not null check (mime in ('image/png','image/jpeg')),
  image_base64 text not null check (
    length(image_base64) between 16 and 349528
    and image_base64 ~ '^[A-Za-z0-9+/]*={0,2}$'
    and case mime when 'image/png' then substring(decode(image_base64,'base64') from 1 for 8)=decode('89504e470d0a1a0a','hex')
      else substring(decode(image_base64,'base64') from 1 for 3)=decode('ffd8ff','hex') end
  )
);
alter table public.business_logos enable row level security;
revoke all on public.business_logos from public,anon,authenticated,service_role;
grant select on public.business_logos to authenticated;
create policy business_logo_read on public.business_logos for select to authenticated
  using (exists(select 1 from public.business_members m where m.business_id=business_logos.business_id
    and m.user_id=(select auth.uid()) and m.active));

create table public.sale_invoices (
  business_id uuid not null,
  sale_id uuid not null,
  invoice_number text not null,
  issued_at timestamptz not null default statement_timestamp(),
  snapshot jsonb not null,
  primary key(business_id,sale_id),
  unique(business_id,invoice_number),
  foreign key (business_id,sale_id) references public.financial_transactions(business_id,id)
);
alter table public.sale_invoices enable row level security;
revoke all on public.sale_invoices from public,anon,authenticated,service_role;
grant select on public.sale_invoices to authenticated;
create policy sale_invoice_read on public.sale_invoices for select to authenticated
  using (exists(select 1 from public.business_members m where m.business_id=sale_invoices.business_id
    and m.user_id=(select auth.uid()) and m.active));
create trigger sale_invoice_immutable before update or delete or truncate on public.sale_invoices
  for each statement execute function kural_private.financial_immutable();

create function public.issue_sale_invoice(p_business uuid,p_sale uuid)
returns text language plpgsql security definer set search_path='' as $$
declare number text;
begin
  perform 1 from public.business_members where business_id=p_business and user_id=auth.uid()
    and active and role in ('owner','manager') for share;
  if not found then raise exception 'Active shop writer required' using errcode='42501'; end if;
  perform 1 from kural_private.financial_counters where business_id=p_business for share;
  select invoice_number into number from public.sale_invoices where business_id=p_business and sale_id=p_sale;
  if found then return number; end if;
  insert into public.sale_invoices(business_id,sale_id,invoice_number,snapshot)
  select a.business_id,a.id,s.receipt_prefix||'/'||a.posting_number,
    jsonb_build_object('shop',b.shop_name,'address',b.address,'email',b.email,'phone',b.phone,'gstin',b.gstin,
      'customer',p.name,'customerPhone',p.phone,'date',a.business_date,'paper',s.receipt_paper,'footer',s.invoice_footer,
      'logo',(case when s.invoice_show_logo and logo.image_base64 is not null
        then 'data:'||logo.mime||';base64,'||logo.image_base64 end),
      'total',a.total_paise::text,'paid',a.paid_paise::text,
      'outstanding',coalesce(a.outstanding_paise,0)::text,
      'lines',coalesce((select jsonb_agg(jsonb_build_object('name',l.item_name,'unit',l.unit,
         'quantity',l.quantity_thousandths::text,'price',l.unit_paise::text,'discount',l.discount_paise::text,
         'tax',l.tax_paise::text,'taxRate',l.tax_bps::text,'total',l.total_paise::text) order by l.line_number)
        from public.financial_lines l where l.business_id=a.business_id and l.transaction_id=a.id),'[]'::jsonb))
  from public.financial_activity a
  join public.businesses b on b.id=a.business_id
  join public.business_settings s on s.business_id=a.business_id
  left join public.parties p on (p.business_id,p.id)=(a.business_id,a.party_id)
  left join public.business_logos logo on logo.business_id=b.id
  where a.business_id=p_business and a.id=p_sale and a.kind='sale' and a.reversed_by is null
  on conflict (business_id,sale_id) do nothing
  returning invoice_number into number;
  if number is null then
    select invoice_number into number from public.sale_invoices where business_id=p_business and sale_id=p_sale;
  end if;
  if number is null then raise exception 'Eligible sale required' using errcode='22023'; end if;
  return number;
end
$$;

create function public.sale_invoice_document(p_business uuid,p_sale uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('number',i.invoice_number,'issuedAt',i.issued_at,'snapshot',i.snapshot,
   'reversed',a.reversed_by is not null,'paid',a.paid_paise::text,
   'outstanding',case when a.reversed_by is null then coalesce(a.outstanding_paise,0)::text end)
 from public.sale_invoices i
 join public.financial_activity a on (a.business_id,a.id)=(i.business_id,i.sale_id)
 where i.business_id=p_business and i.sale_id=p_sale
$$;
revoke all on function public.issue_sale_invoice(uuid,uuid),public.sale_invoice_document(uuid,uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.issue_sale_invoice(uuid,uuid),public.sale_invoice_document(uuid,uuid) to authenticated;
commit;
