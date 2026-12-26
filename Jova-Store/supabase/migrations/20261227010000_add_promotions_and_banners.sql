-- Discounts and home carousel slides, both managed from the admin panel.
create table if not exists public.promotions (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 2 and 80),
  percent integer not null check (percent between 1 and 90),
  -- With neither a category nor products, it applies to the whole store.
  category text,
  product_ids uuid[],
  ends_on date,
  active boolean not null default true,
  show_in_carousel boolean not null default true,
  -- Carousel button. Same targets as banners.
  button_label text check (char_length(button_label) <= 30),
  target text not null default 'ofertas',
  created_at timestamptz not null default now(),
  check (category is null or product_ids is null)
);

create table if not exists public.banners (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 2 and 80),
  subtitle text check (char_length(subtitle) <= 160),
  image_url text not null,
  button_label text check (char_length(button_label) <= 30),
  -- ofertas, bajo-pedido, catalogo, categoria:<name> or producto:<id>
  target text not null default 'catalogo',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.promotions enable row level security;
alter table public.banners enable row level security;

revoke all on public.promotions, public.banners from anon, authenticated;
grant select on public.promotions, public.banners to anon, authenticated;
grant insert, update, delete on public.promotions, public.banners to authenticated;

drop policy if exists "Everyone reads active promotions" on public.promotions;
create policy "Everyone reads active promotions"
  on public.promotions for select to anon, authenticated
  using (active or public.is_store_admin());

drop policy if exists "Admins manage promotions" on public.promotions;
create policy "Admins manage promotions"
  on public.promotions for all to authenticated
  using (public.is_store_admin())
  with check (public.is_store_admin());

drop policy if exists "Everyone reads active banners" on public.banners;
create policy "Everyone reads active banners"
  on public.banners for select to anon, authenticated
  using (active or public.is_store_admin());

drop policy if exists "Admins manage banners" on public.banners;
create policy "Admins manage banners"
  on public.banners for all to authenticated
  using (public.is_store_admin())
  with check (public.is_store_admin());

-- Price charged for a product: the largest current discount applies.
-- utils/promotions.ts shows the same price in the store.
create or replace function public.product_sale_price(p_product public.products)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select round(
    p_product.price * (100 - coalesce(max(promotion.percent), 0)) / 100.0,
    2
  )
  from public.promotions promotion
  where promotion.active
    and (
      promotion.ends_on is null
      or promotion.ends_on >= (now() at time zone 'America/Guayaquil')::date
    )
    and (
      (promotion.category is null and promotion.product_ids is null)
      or promotion.category = p_product.category
      or p_product.id = any (promotion.product_ids)
    );
$$;

revoke all on function public.product_sale_price(public.products)
  from public, anon, authenticated;

-- Same function as before, charging the sale price.
create or replace function public.place_order(p_items jsonb, p_channel text)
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
  v_profile public.customer_profiles%rowtype;
  v_quantity integer;
  v_unit_price numeric(12, 2);
  v_total numeric(12, 2) := 0;
begin
  if v_user_id is null then
    raise exception 'Debes iniciar sesión para realizar un pedido';
  end if;

  if p_channel not in ('web', 'whatsapp') then
    raise exception 'Canal de pedido no válido';
  end if;

  select *
  into v_profile
  from public.customer_profiles
  where user_id = v_user_id;

  if not found
     or length(trim(v_profile.first_name)) = 0
     or length(trim(v_profile.last_name)) = 0
     or trim(v_profile.cedula) !~ '^[0-9]{10}$'
     or length(regexp_replace(coalesce(v_profile.phone, ''), '[^0-9]', '', 'g'))
       not between 7 and 15
     or length(trim(v_profile.city)) = 0
     or length(trim(v_profile.address)) = 0 then
    raise exception 'Completa tu nombre, cédula, teléfono, ciudad y dirección';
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

    v_total := v_total + public.product_sale_price(v_product) * v_quantity;
  end loop;

  insert into public.orders (
    id, user_id, first_name, last_name, cedula, phone, city, address,
    total, status, source
  )
  values (
    v_order_id, v_user_id, v_profile.first_name, v_profile.last_name,
    v_profile.cedula, v_profile.phone, v_profile.city, v_profile.address,
    v_total, 'pendiente', p_channel
  );

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_quantity := (v_item->>'quantity')::integer;

    select *
    into v_product
    from public.products
    where id = (v_item->>'product_id')::uuid;

    v_unit_price := public.product_sale_price(v_product);

    update public.products
    set stock_quantity = stock_quantity - v_quantity
    where id = v_product.id;

    insert into public.order_items (
      order_id, product_id, product_name, quantity, unit_price, subtotal
    )
    values (
      v_order_id, v_product.id, v_product.name, v_quantity,
      v_unit_price, v_unit_price * v_quantity
    );
  end loop;

  return v_order_id;
end;
$$;
