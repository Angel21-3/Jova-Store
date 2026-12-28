-- Orders started from WhatsApp are created without delivery details or a
-- receipt: the customer sends them in the chat and the store completes the
-- order before confirming it.
create or replace function public.place_order(
  p_items jsonb,
  p_channel text,
  p_discount_code text default null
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
  v_unit_price numeric(12, 2);
  v_code text := nullif(upper(trim(p_discount_code)), '');
  v_code_percent integer := 0;
  v_total_without_code numeric(12, 2) := 0;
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

  -- WhatsApp orders keep the saved details, if any; the rest comes in the chat.
  if p_channel = 'web' and (
     not found
     or length(trim(v_profile.first_name)) = 0
     or length(trim(v_profile.last_name)) = 0
     or trim(v_profile.cedula) !~ '^[0-9]{10}$'
     or length(regexp_replace(coalesce(v_profile.phone, ''), '[^0-9]', '', 'g'))
       not between 7 and 15
     or length(trim(v_profile.city)) = 0
     or length(trim(v_profile.address)) = 0
  ) then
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

  if v_code is not null then
    -- Two orders at the same time must not both use the code.
    perform 1
    from public.newsletter_subscribers
    where code = v_code
    for update;

    v_code_percent := public.discount_code_percent(v_code, v_user_id);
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

    v_total := v_total
      + public.product_sale_price(v_product, v_code_percent) * v_quantity;
    v_total_without_code := v_total_without_code
      + public.product_sale_price(v_product, 0) * v_quantity;
  end loop;

  insert into public.orders (
    id, user_id, first_name, last_name, cedula, phone, city, address,
    total, status, source, discount_code
  )
  values (
    v_order_id, v_user_id, v_profile.first_name, v_profile.last_name,
    v_profile.cedula, v_profile.phone, v_profile.city, v_profile.address,
    v_total, 'pendiente', p_channel,
    -- A code that did not lower the price stays available.
    case when v_total < v_total_without_code then v_code end
  );

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_quantity := (v_item->>'quantity')::integer;

    select *
    into v_product
    from public.products
    where id = (v_item->>'product_id')::uuid;

    v_unit_price := public.product_sale_price(v_product, v_code_percent);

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

create or replace function public.place_whatsapp_order(
  p_items jsonb,
  p_discount_code text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- These orders reserve units before any payment.
  if (
    select count(*)
    from public.orders
    where user_id = auth.uid()
      and source = 'whatsapp'
      and status = 'pendiente'
      and receipt_path is null
  ) >= 3 then
    raise exception 'Ya tienes 3 pedidos por confirmar. Escríbenos por WhatsApp para terminarlos';
  end if;

  return public.place_order(p_items, 'whatsapp', p_discount_code);
end;
$$;

revoke all on function public.place_whatsapp_order(jsonb, text) from public, anon;
grant execute on function public.place_whatsapp_order(jsonb, text) to authenticated;

-- The store writes here the details it receives in the chat.
create or replace function public.update_order_customer(
  p_order_id uuid,
  p_first_name text,
  p_last_name text,
  p_cedula text,
  p_phone text,
  p_city text,
  p_address text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_store_admin() then
    raise exception 'Solo un administrador puede completar pedidos';
  end if;

  if coalesce(trim(p_first_name), '') = ''
     or coalesce(trim(p_last_name), '') = ''
     or coalesce(trim(p_cedula), '') !~ '^[0-9]{10}$'
     or length(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'))
       not between 7 and 15
     or coalesce(trim(p_city), '') = ''
     or coalesce(trim(p_address), '') = '' then
    raise exception 'Completa el nombre, cédula, teléfono, ciudad y dirección';
  end if;

  update public.orders
  set
    first_name = trim(p_first_name),
    last_name = trim(p_last_name),
    customer_name = trim(p_first_name) || ' ' || trim(p_last_name),
    cedula = trim(p_cedula),
    phone = trim(p_phone),
    customer_phone = trim(p_phone),
    city = trim(p_city),
    address = trim(p_address)
  where id = p_order_id
    and source = 'whatsapp'
    and status in ('pendiente', 'aprobado');

  if not found then
    raise exception 'Solo se pueden completar pedidos de WhatsApp pendientes o aprobados';
  end if;
end;
$$;

revoke all on function public.update_order_customer(uuid, text, text, text, text, text, text)
  from public, anon;
grant execute on function public.update_order_customer(uuid, text, text, text, text, text, text)
  to authenticated;

notify pgrst, 'reload schema';
