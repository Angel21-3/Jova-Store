-- Adds sales to a quote that already exists or, without one, to a new quote.
-- Returns the number of the quote. It runs with the permissions of who calls
-- it, so only administrators can use it.
create or replace function public.add_sales_to_quote(
  p_sale_ids uuid[],
  p_quote_id uuid default null
)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_customer text;
  v_items jsonb;
  v_old_items jsonb := '[]';
  v_count integer;
  v_quote_id uuid := p_quote_id;
  v_quote_number bigint;
begin
  -- Two clicks at the same time must not add the products twice.
  perform 1 from public.request_sales
    where id = any (p_sale_ids) order by id for update;

  select
    min(trim(customer_name)),
    count(*),
    jsonb_agg(
      jsonb_build_object(
        'name', trim(product),
        'description', trim(detail),
        'quantity', quantity,
        'price', price
      ) || case when status = 'entregado'
        then '{"delivered": true}'::jsonb else '{}'::jsonb end
      order by sale_date, created_at, id
    )
  into v_customer, v_count, v_items
  from public.request_sales
  where id = any (p_sale_ids) and quote_id is null and status <> 'agotado';

  if v_count = 0 or v_count <> cardinality(p_sale_ids) then
    raise exception 'La lista cambió. Recarga la página y vuelve a intentarlo';
  end if;

  if p_quote_id is not null then
    select items, quote_number into v_old_items, v_quote_number
    from public.quotes where id = p_quote_id for update;
    if not found then
      raise exception 'Esa proforma ya no existe. Recarga la página y elige otra';
    end if;
  end if;
  if jsonb_array_length(v_old_items) + v_count > 100 then
    raise exception 'Una proforma puede tener hasta 100 productos';
  end if;

  if p_quote_id is null then
    insert into public.quotes (customer_name, items)
    values (v_customer, v_items)
    returning id, quote_number into v_quote_id, v_quote_number;
  else
    update public.quotes set items = v_old_items || v_items
    where id = p_quote_id;
  end if;

  update public.request_sales set quote_id = v_quote_id
  where id = any (p_sale_ids);

  return v_quote_number;
end;
$$;

revoke all on function public.add_sales_to_quote(uuid[], uuid) from public, anon;
grant execute on function public.add_sales_to_quote(uuid[], uuid) to authenticated;

-- Pages that were already open still call this one.
create or replace function public.create_quote_from_sales(p_sale_ids uuid[])
returns bigint
language sql
security invoker
set search_path = ''
as $$
  select public.add_sales_to_quote(p_sale_ids, null);
$$;

notify pgrst, 'reload schema';
