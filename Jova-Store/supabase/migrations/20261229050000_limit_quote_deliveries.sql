-- What a customer takes home cannot be worth more than what they have paid,
-- and $5 always stay in favour of the store until the quote is fully paid.
-- "Delivered" is also kept the same in a sale and in its quote.

-- Each product of a quote now remembers its sale.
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
        'sale_id', id,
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

-- Products that were added to a quote before this change.
do $$
declare
  v_sale record;
  v_position integer;
begin
  for v_sale in
    select id, quote_id, trim(product) as product, price, quantity
    from public.request_sales
    where quote_id is not null
    order by created_at, id
  loop
    if exists (
      select 1 from public.quotes, jsonb_array_elements(items) as item
      where quotes.id = v_sale.quote_id
        and item ->> 'sale_id' = v_sale.id::text
    ) then
      continue;
    end if;

    select position - 1 into v_position
    from public.quotes,
      jsonb_array_elements(items) with ordinality as list (item, position)
    where quotes.id = v_sale.quote_id
      and not item ? 'sale_id'
      and item ->> 'name' = v_sale.product
      and (item ->> 'price')::numeric = v_sale.price
      and (item ->> 'quantity')::integer = v_sale.quantity
    order by position
    limit 1;

    if found then
      update public.quotes
      set items = jsonb_set(
        items, array[v_position::text, 'sale_id'], to_jsonb(v_sale.id)
      )
      where id = v_sale.quote_id;
    end if;
  end loop;
end;
$$;

create or replace function public.quote_items_total(
  p_items jsonb,
  p_only_delivered boolean
)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    sum((item ->> 'price')::numeric * (item ->> 'quantity')::integer), 0
  )
  from jsonb_array_elements(p_items) as item
  where not p_only_delivered or item ->> 'delivered' = 'true';
$$;

create or replace function public.check_quote_deliveries()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_delivered numeric := public.quote_items_total(new.items, true);
  v_total numeric :=
    public.quote_items_total(new.items, false) + new.shipping_cost;
  v_paid numeric;
begin
  -- Correcting a quote is always possible when nothing else is delivered.
  if v_delivered = 0 or (
    tg_op = 'UPDATE'
    and v_delivered <= public.quote_items_total(old.items, true)
  ) then
    return new;
  end if;

  select coalesce(sum((payment ->> 'amount')::numeric), 0) into v_paid
  from jsonb_array_elements(new.payments) as payment;

  -- The same rule is in utils/quotes.ts.
  if v_paid < v_total and v_delivered > v_paid - 5 then
    raise exception
      'Lo entregado sumaría $% y solo puede llegar a $%, porque ha abonado $% y deben quedar $5 a favor',
      to_char(v_delivered, 'FM999999990.00'),
      to_char(greatest(v_paid - 5, 0), 'FM999999990.00'),
      to_char(v_paid, 'FM999999990.00');
  end if;
  return new;
end;
$$;

drop trigger if exists quotes_check_deliveries on public.quotes;
create trigger quotes_check_deliveries
  before insert or update of items on public.quotes
  for each row execute function public.check_quote_deliveries();

-- The two functions below stop at the second level, so a change that comes
-- from the other table does not come back.
create or replace function public.copy_sale_delivery_to_quote()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if pg_trigger_depth() > 1 then
    return null;
  end if;

  update public.quotes
  set items = (
    select jsonb_agg(
      case
        when item ->> 'sale_id' is distinct from new.id::text then item
        when new.status = 'entregado' then item || '{"delivered": true}'
        else item - 'delivered'
      end
      order by position
    )
    from jsonb_array_elements(items) with ordinality as list (item, position)
  )
  where id = new.quote_id;
  return null;
end;
$$;

drop trigger if exists request_sales_copy_delivery on public.request_sales;
create trigger request_sales_copy_delivery
  after update of status on public.request_sales
  for each row
  when (
    new.quote_id is not null
    and (old.status = 'entregado') <> (new.status = 'entregado')
  )
  execute function public.copy_sale_delivery_to_quote();

create or replace function public.copy_quote_deliveries_to_sales()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if pg_trigger_depth() > 1 then
    return null;
  end if;

  -- Only the products whose mark was changed.
  update public.request_sales as sale
  set status = case when changed.delivered then 'entregado' else 'pedido' end
  from (
    select
      new_item ->> 'sale_id' as sale_id,
      coalesce(new_item ->> 'delivered', '') = 'true' as delivered
    from jsonb_array_elements(new.items) as new_item
    join jsonb_array_elements(old.items) as old_item
      on old_item ->> 'sale_id' = new_item ->> 'sale_id'
    where (coalesce(new_item ->> 'delivered', '') = 'true')
      <> (coalesce(old_item ->> 'delivered', '') = 'true')
  ) as changed
  where sale.quote_id = new.id
    and sale.id::text = changed.sale_id
    and (sale.status = 'entregado') <> changed.delivered;
  return null;
end;
$$;

drop trigger if exists quotes_copy_deliveries on public.quotes;
create trigger quotes_copy_deliveries
  after update of items on public.quotes
  for each row execute function public.copy_quote_deliveries_to_sales();

revoke all on function public.quote_items_total(jsonb, boolean) from public, anon;
grant execute on function public.quote_items_total(jsonb, boolean) to authenticated;
revoke all on function public.check_quote_deliveries() from public, anon, authenticated;
revoke all on function public.copy_sale_delivery_to_quote() from public, anon, authenticated;
revoke all on function public.copy_quote_deliveries_to_sales() from public, anon, authenticated;

notify pgrst, 'reload schema';
