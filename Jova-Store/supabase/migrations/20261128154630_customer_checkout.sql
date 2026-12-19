alter table public.orders
  add column if not exists user_id uuid references auth.users(id) on delete set null,
  add column if not exists cedula text,
  add column if not exists phone text;

alter table public.order_items
  add column if not exists product_name text not null default 'Producto',
  add column if not exists quantity integer not null default 1,
  add column if not exists unit_price numeric(12, 2) not null default 0,
  add column if not exists subtotal numeric(12, 2) not null default 0;

update public.orders
set status = 'pendiente'
where status = 'nuevo';

drop policy if exists "Public can create orders" on public.orders;
drop policy if exists "Public can create order items" on public.order_items;
drop policy if exists "Authenticated users read orders" on public.orders;
drop policy if exists "Authenticated users read order items" on public.order_items;
drop policy if exists "Customers read own orders" on public.orders;
drop policy if exists "Customers read own order items" on public.order_items;
drop policy if exists "Admins read all orders" on public.orders;
drop policy if exists "Admins read all order items" on public.order_items;

create or replace function public.is_store_admin()
returns boolean
language sql
stable
as $$
  select coalesce(auth.jwt()->'app_metadata'->>'role' = 'admin', false);
$$;

create policy "Customers and admins read orders"
  on public.orders
  for select
  to authenticated
  using (user_id = auth.uid() or public.is_store_admin());

create policy "Customers and admins read order items"
  on public.order_items
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.orders
      where orders.id = order_items.order_id
        and (orders.user_id = auth.uid() or public.is_store_admin())
    )
  );

create index if not exists orders_user_id_created_at_idx
  on public.orders (user_id, created_at desc);
create index if not exists order_items_order_id_idx
  on public.order_items (order_id);

drop function if exists public.place_order(jsonb);

create function public.place_order(
  p_items jsonb,
  p_channel text,
  p_cedula text,
  p_phone text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_order_id uuid := gen_random_uuid();
  v_item jsonb;
  v_product public.products%rowtype;
  v_quantity integer;
  v_total numeric(12, 2) := 0;
begin
  if v_user_id is null then
    raise exception 'Debes iniciar sesión para realizar un pedido';
  end if;

  if p_channel not in ('web', 'whatsapp') then
    raise exception 'Canal de pedido no válido';
  end if;

  if trim(coalesce(p_cedula, '')) !~ '^[0-9]{10}$'
     or length(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'))
       not between 7 and 15 then
    raise exception 'Ingresa una cédula y un teléfono válidos';
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'El carrito está vacío';
  end if;

  if exists (
    select item->>'product_id'
    from jsonb_array_elements(p_items) item
    group by item->>'product_id'
    having count(*) > 1
  ) then
    raise exception 'El carrito contiene productos duplicados';
  end if;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_quantity := (v_item->>'quantity')::integer;
    if v_quantity < 1 then
      raise exception 'La cantidad solicitada no es válida';
    end if;

    select *
    into v_product
    from public.products
    where id = (v_item->>'product_id')::uuid
      and visible = true
      and status <> 'Bajo pedido'
    for update;

    if not found then
      raise exception 'El producto ya no está disponible para compra';
    end if;

    if v_product.stock_quantity < v_quantity then
      raise exception 'Stock insuficiente para %', v_product.name;
    end if;

    v_total := v_total + v_product.price * v_quantity;
  end loop;

  insert into public.orders (
    id, user_id, cedula, phone, total, status, source
  )
  values (
    v_order_id,
    v_user_id,
    trim(p_cedula),
    trim(p_phone),
    v_total,
    'pendiente',
    p_channel
  );

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_quantity := (v_item->>'quantity')::integer;

    select *
    into v_product
    from public.products
    where id = (v_item->>'product_id')::uuid
    for update;

    update public.products
    set stock_quantity = stock_quantity - v_quantity
    where id = v_product.id;

    insert into public.order_items (
      order_id, product_id, product_name, quantity, unit_price, subtotal
    )
    values (
      v_order_id,
      v_product.id,
      v_product.name,
      v_quantity,
      v_product.price,
      v_product.price * v_quantity
    );
  end loop;

  return v_order_id;
end;
$$;

create or replace function public.review_order(p_order_id uuid, p_decision text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_item record;
begin
  if not public.is_store_admin() then
    raise exception 'Solo un administrador puede revisar pedidos';
  end if;

  if p_decision not in ('aprobado', 'rechazado') then
    raise exception 'Decisión no válida';
  end if;

  select *
  into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found or v_order.status <> 'pendiente' then
    raise exception 'El pedido ya fue revisado o no existe';
  end if;

  if p_decision = 'rechazado' then
    for v_item in
      select product_id, quantity
      from public.order_items
      where order_id = p_order_id and product_id is not null
    loop
      update public.products
      set stock_quantity = stock_quantity + v_item.quantity
      where id = v_item.product_id;
    end loop;
  end if;

  update public.orders
  set status = p_decision
  where id = p_order_id;
end;
$$;

revoke all on function public.place_order(jsonb, text, text, text)
  from public, anon;
revoke all on function public.review_order(uuid, text)
  from public, anon;
grant execute on function public.place_order(jsonb, text, text, text)
  to authenticated;
grant execute on function public.review_order(uuid, text)
  to authenticated;
