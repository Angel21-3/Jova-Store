alter table public.products
  add column if not exists stock_quantity integer not null default 1;

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  total numeric(12, 2) not null default 0,
  status text not null default 'nuevo',
  source text not null default 'web',
  created_at timestamptz not null default now()
);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(12, 2) not null,
  subtotal numeric(12, 2) not null,
  created_at timestamptz not null default now()
);

alter table public.orders enable row level security;
alter table public.order_items enable row level security;

drop policy if exists "Public can create orders" on public.orders;
create policy "Public can create orders"
  on public.orders
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Public can create order items" on public.order_items;
create policy "Public can create order items"
  on public.order_items
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Authenticated users read orders" on public.orders;
create policy "Authenticated users read orders"
  on public.orders
  for select
  to authenticated
  using (true);

drop policy if exists "Authenticated users read order items" on public.order_items;
create policy "Authenticated users read order items"
  on public.order_items
  for select
  to authenticated
  using (true);

create or replace function public.place_order(p_items jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id uuid;
  v_item jsonb;
  v_product public.products%rowtype;
  v_quantity integer;
  v_unit_price numeric(12, 2);
begin
  v_order_id := gen_random_uuid();

  insert into public.orders (id, total, status, source)
  values (
    v_order_id,
    (
      select coalesce(sum((item->>'quantity')::integer * (item->>'unit_price')::numeric), 0)
      from jsonb_array_elements(p_items) item
    ),
    'nuevo',
    'web'
  );

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_quantity := (v_item->>'quantity')::integer;
    v_unit_price := (v_item->>'unit_price')::numeric;

    select *
    into v_product
    from public.products
    where id = (v_item->>'product_id')::uuid
    for update;

    if v_product.id is null then
      raise exception 'Producto no encontrado';
    end if;

    if v_product.stock_quantity < v_quantity then
      raise exception 'Stock insuficiente para %', v_product.name;
    end if;

    update public.products
    set stock_quantity = stock_quantity - v_quantity
    where id = v_product.id;

    insert into public.order_items (
      order_id,
      product_id,
      product_name,
      quantity,
      unit_price,
      subtotal
    )
    values (
      v_order_id,
      v_product.id,
      v_product.name,
      v_quantity,
      v_unit_price,
      v_unit_price * v_quantity
    );
  end loop;

  return v_order_id;
end;
$$;

grant execute on function public.place_order(jsonb) to anon, authenticated;
