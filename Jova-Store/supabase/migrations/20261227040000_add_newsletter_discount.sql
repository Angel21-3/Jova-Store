-- Subscribers receive a single-use code by email, through the
-- discount-code-email Edge Function: 10% off their first purchase.
create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique
    check (email = lower(email) and char_length(email) <= 254),
  code text not null unique,
  created_at timestamptz not null default now(),
  code_requested_at timestamptz not null default now(),
  code_sent_at timestamptz
);

alter table public.newsletter_subscribers enable row level security;
revoke all on public.newsletter_subscribers from anon, authenticated;
grant select, delete on public.newsletter_subscribers to authenticated;

drop policy if exists "Admins manage subscribers" on public.newsletter_subscribers;
create policy "Admins manage subscribers"
  on public.newsletter_subscribers for all to authenticated
  using (public.is_store_admin())
  with check (public.is_store_admin());

alter table public.orders add column if not exists discount_code text;
create index if not exists orders_discount_code_idx
  on public.orders (discount_code) where discount_code is not null;

-- Visitors subscribe through this function, which never reveals whether an
-- email was already on the list.
create or replace function public.subscribe_to_offers(p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(p_email));
  v_subscriber_id uuid;
begin
  if v_email is null
     or char_length(v_email) > 254
     or v_email !~ '^[^@[:space:]<>]+@[^@[:space:]<>]+[.][^@[:space:]<>]+$' then
    raise exception 'Escribe un correo válido';
  end if;

  -- The same mailbox sends the order notifications and has a daily limit.
  if (
    select count(*)
    from public.newsletter_subscribers
    where code_requested_at > now() - interval '1 day'
  ) >= 200 then
    raise exception 'Hoy no podemos enviar más códigos. Inténtalo mañana';
  end if;

  -- Someone who lost the email can ask for the same code again after an hour.
  insert into public.newsletter_subscribers as subscriber (email, code)
  values (
    v_email,
    'JOVA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))
  )
  on conflict (email) do update
    set code_requested_at = now(), code_sent_at = null
    where subscriber.code_requested_at < now() - interval '1 hour'
  returning id into v_subscriber_id;

  if v_subscriber_id is not null then
    -- pg_net sends the request after the transaction commits.
    perform net.http_post(
      url := 'https://urupggabwrlhiwfcoebr.supabase.co/functions/v1/discount-code-email',
      body := jsonb_build_object('subscriber_id', v_subscriber_id),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 20000
    );
  end if;
end;
$$;

revoke all on function public.subscribe_to_offers(text) from public;
grant execute on function public.subscribe_to_offers(text) to anon, authenticated;

-- Returns the percent of a valid code, or explains why it cannot be used.
-- The code of a rejected order can be used again.
create or replace function public.discount_code_percent(
  p_code text,
  p_user_id uuid
)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.newsletter_subscribers where code = p_code
  ) then
    raise exception 'Este código no es válido';
  end if;

  if exists (
    select 1
    from public.orders
    where discount_code = p_code
      and status <> 'rechazado'
  ) then
    raise exception 'Este código ya se usó';
  end if;

  if exists (
    select 1
    from public.orders
    where user_id = p_user_id
      and status <> 'rechazado'
  ) then
    raise exception 'Este código solo sirve para tu primera compra';
  end if;

  return 10;
end;
$$;

revoke all on function public.discount_code_percent(text, uuid)
  from public, anon, authenticated;

-- The cart uses this to show the price that will be charged.
create or replace function public.check_discount_code(p_code text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select public.discount_code_percent(upper(trim(p_code)), auth.uid());
$$;

revoke all on function public.check_discount_code(text) from public;
grant execute on function public.check_discount_code(text) to anon, authenticated;

-- Discounts are not added up: the largest one applies.
-- utils/promotions.ts shows the same price in the store.
create or replace function public.product_sale_price(
  p_product public.products,
  p_minimum_percent integer
)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select round(
    p_product.price
      * (100 - greatest(coalesce(max(promotion.percent), 0), p_minimum_percent))
      / 100.0,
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

revoke all on function public.product_sale_price(public.products, integer)
  from public, anon, authenticated;

-- Same functions as before, accepting one discount code per order. The old
-- versions are dropped so that calls without a code are not ambiguous.
drop function if exists public.place_order(jsonb, text);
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

revoke all on function public.place_order(jsonb, text, text) from public, anon;
grant execute on function public.place_order(jsonb, text, text) to authenticated;

drop function if exists public.place_order_with_receipt(jsonb, text, text);
create or replace function public.place_order_with_receipt(
  p_items jsonb,
  p_channel text,
  p_receipt_path text,
  p_discount_code text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_order_id uuid;
begin
  if v_user_id is null then
    raise exception 'Debes iniciar sesión para realizar un pedido';
  end if;

  if p_receipt_path is not null then
    if split_part(p_receipt_path, '/', 1) <> v_user_id::text
       or not exists (
         select 1
         from storage.objects
         where bucket_id = 'order-receipts'
           and name = p_receipt_path
       ) then
      raise exception 'El comprobante no pertenece a esta cuenta';
    end if;
  end if;

  v_order_id := public.place_order(p_items, p_channel, p_discount_code);

  if p_receipt_path is not null then
    update public.orders
    set receipt_path = p_receipt_path
    where id = v_order_id
      and user_id = v_user_id;
  end if;

  return v_order_id;
end;
$$;

revoke all on function public.place_order_with_receipt(jsonb, text, text, text)
  from public, anon;
grant execute on function public.place_order_with_receipt(jsonb, text, text, text)
  to authenticated;

-- Replaced by the version with the minimum percent.
drop function if exists public.product_sale_price(public.products);

notify pgrst, 'reload schema';
