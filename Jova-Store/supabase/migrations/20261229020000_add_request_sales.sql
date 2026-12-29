-- Sales that the store writes down, of products on request or of the catalog, one
-- row per product, until they are delivered. They do not change the stock. Only administrators can see them.
create table if not exists public.request_sales (
  id uuid primary key default gen_random_uuid(),
  sale_date date not null default current_date,
  source text not null default 'bajo_pedido'
    check (source in ('bajo_pedido', 'catalogo')),
  -- The same limits as the quotes, because a sale can become one.
  customer_name text not null
    check (char_length(trim(customer_name)) between 2 and 120),
  product text not null check (char_length(trim(product)) between 1 and 120),
  detail text not null default '' check (char_length(detail) <= 300),
  store text not null default '' check (char_length(store) <= 60),
  quantity integer not null default 1 check (quantity between 1 and 999),
  -- Both are the values of one unit.
  price numeric(12, 2) not null check (price >= 0),
  cost numeric(12, 2) check (cost >= 0),
  note text not null default '' check (char_length(note) <= 200),
  status text not null default 'por_pedir'
    check (status in ('por_pedir', 'pedido', 'entregado', 'agotado')),
  quote_id uuid references public.quotes (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists request_sales_quote_id_idx
  on public.request_sales (quote_id);

alter table public.request_sales enable row level security;

revoke all on public.request_sales from anon, authenticated;
grant select, insert, update, delete on public.request_sales to authenticated;

drop policy if exists "Admins manage request sales" on public.request_sales;
create policy "Admins manage request sales"
  on public.request_sales for all to authenticated
  using (public.is_store_admin())
  with check (public.is_store_admin());

-- Creates one quote with the given sales of a customer and returns its number.
-- It runs with the permissions of who calls it, so the policies above apply.
create or replace function public.create_quote_from_sales(p_sale_ids uuid[])
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_customer text;
  v_items jsonb;
  v_count integer;
  v_quote_id uuid;
  v_quote_number bigint;
begin
  -- Two clicks at the same time must not create two quotes.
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
  if v_count > 100 then
    raise exception 'Una proforma puede tener hasta 100 productos';
  end if;

  insert into public.quotes (customer_name, items)
  values (v_customer, v_items)
  returning id, quote_number into v_quote_id, v_quote_number;

  update public.request_sales set quote_id = v_quote_id
  where id = any (p_sale_ids);

  return v_quote_number;
end;
$$;

revoke all on function public.create_quote_from_sales(uuid[]) from public, anon;
grant execute on function public.create_quote_from_sales(uuid[]) to authenticated;

notify pgrst, 'reload schema';
