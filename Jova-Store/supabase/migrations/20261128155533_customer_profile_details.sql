create table if not exists public.customer_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  first_name text not null default '',
  last_name text not null default '',
  cedula text not null default '',
  phone text not null default '',
  city text not null default '',
  address text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.orders
  add column if not exists first_name text,
  add column if not exists last_name text,
  add column if not exists city text,
  add column if not exists address text;

alter table public.customer_profiles enable row level security;

drop policy if exists "Customers read own profile" on public.customer_profiles;
drop policy if exists "Customers and admins read customer profiles" on public.customer_profiles;
create policy "Customers and admins read customer profiles"
  on public.customer_profiles
  for select
  to authenticated
  using (user_id = auth.uid() or public.is_store_admin());

drop policy if exists "Customers create own profile" on public.customer_profiles;
create policy "Customers create own profile"
  on public.customer_profiles
  for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Customers update own profile" on public.customer_profiles;
create policy "Customers update own profile"
  on public.customer_profiles
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create or replace function public.create_customer_profile_from_auth()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.customer_profiles (
    user_id, first_name, last_name, cedula, phone, city, address
  )
  values (
    new.id,
    trim(coalesce(new.raw_user_meta_data->>'first_name', '')),
    trim(coalesce(new.raw_user_meta_data->>'last_name', '')),
    trim(coalesce(new.raw_user_meta_data->>'cedula', '')),
    trim(coalesce(new.raw_user_meta_data->>'phone', '')),
    trim(coalesce(new.raw_user_meta_data->>'city', '')),
    trim(coalesce(new.raw_user_meta_data->>'address', ''))
  )
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created_customer_profile on auth.users;
create trigger on_auth_user_created_customer_profile
  after insert on auth.users
  for each row execute function public.create_customer_profile_from_auth();

drop function if exists public.place_order(jsonb, text, text, text);

create function public.place_order(
  p_items jsonb,
  p_channel text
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
  v_profile public.customer_profiles%rowtype;
  v_quantity integer;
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

    v_total := v_total + v_product.price * v_quantity;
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

    update public.products
    set stock_quantity = stock_quantity - v_quantity
    where id = v_product.id;

    insert into public.order_items (
      order_id, product_id, product_name, quantity, unit_price, subtotal
    )
    values (
      v_order_id, v_product.id, v_product.name, v_quantity,
      v_product.price, v_product.price * v_quantity
    );
  end loop;

  return v_order_id;
end;
$$;

revoke all on function public.place_order(jsonb, text)
  from public, anon;
grant execute on function public.place_order(jsonb, text)
  to authenticated;
