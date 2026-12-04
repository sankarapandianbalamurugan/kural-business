-- Compare all original row values, allowing new columns with migration defaults.
do $$
declare name text; old_count bigint; new_count bigint; missing bigint;
begin
 foreach name in array array['auth.users','public.profiles','public.businesses','public.business_members','public.business_settings','public.parties','public.items']
 loop
  select count(*) into old_count from upgrade_baseline where tab=name;
  execute format('select count(*) from %s',name) into new_count;
  execute format('select count(*) from upgrade_baseline b where b.tab=%L and not exists(select 1 from %s t where to_jsonb(t) @> b.row)',name,name) into missing;
  if old_count<>new_count or missing<>0 then raise exception 'Original data changed in %',name; end if;
 end loop;
 if exists(select 1 from public.items where has_stock_movements or low_stock_thousandths is not null)
 or exists(select 1 from public.business_settings where voice_enabled or receipt_prefix<>'KB-')
 or exists(select 1 from public.financial_transactions)
 or exists(select 1 from public.sale_invoices)
 then raise exception 'Unexpected defaults or inserted finance data'; end if;
end
$$;
