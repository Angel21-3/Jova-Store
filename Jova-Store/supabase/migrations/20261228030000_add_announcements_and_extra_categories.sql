-- Messages of the bar at the top of the store, managed from the admin panel.
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  icon text not null default 'camion'
    check (icon in ('camion', 'regalo', 'descuento', 'estrella', 'aviso')),
  text text not null check (char_length(trim(text)) between 2 and 80),
  detail text check (char_length(detail) <= 100),
  -- Without a label there is no button.
  button_label text check (char_length(button_label) <= 30),
  -- Same targets as banners, or a link that starts with https://
  target text not null default 'catalogo' check (char_length(target) <= 500),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.announcements enable row level security;
revoke all on public.announcements from anon, authenticated;
grant select on public.announcements to anon, authenticated;
grant insert, update, delete on public.announcements to authenticated;

drop policy if exists "Everyone reads active announcements" on public.announcements;
create policy "Everyone reads active announcements"
  on public.announcements for select to anon, authenticated
  using (active or public.is_store_admin());

drop policy if exists "Admins manage announcements" on public.announcements;
create policy "Admins manage announcements"
  on public.announcements for all to authenticated
  using (public.is_store_admin())
  with check (public.is_store_admin());

insert into public.announcements (icon, text, detail, button_label, target)
select
  'camion',
  'Envío gratis en pedidos desde $99',
  'Servientrega $7 en pedidos menores',
  'Ver productos',
  'catalogo'
where not exists (select 1 from public.announcements);

-- products.category stays as the main one, shown on the product card.
alter table public.products
  add column if not exists extra_categories text[] not null default '{}';

-- Same function as before; a category discount also reaches the products that
-- have it as an extra category. utils/promotions.ts shows the same price.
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
      or promotion.category = any (p_product.extra_categories)
      or p_product.id = any (promotion.product_ids)
    );
$$;

revoke all on function public.product_sale_price(public.products, integer)
  from public, anon, authenticated;

-- Deletes a category and takes it off its products in one transaction. A
-- product keeps its other categories, or moves to Otros when it has none.
create or replace function public.delete_category(p_category_id text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_name text;
begin
  if not public.is_store_admin() then
    raise exception 'Solo un administrador puede eliminar categorías';
  end if;

  select name into v_name from public.categories where id::text = p_category_id;
  if v_name is null then
    raise exception 'La categoría ya no existe';
  end if;
  if v_name = 'Otros' then
    raise exception 'La categoría Otros no se puede eliminar';
  end if;

  update public.products
  set
    category = case
      when category = v_name
        then coalesce((array_remove(extra_categories, v_name))[1], 'Otros')
      else category
    end,
    extra_categories = case
      when category = v_name then (array_remove(extra_categories, v_name))[2:]
      else array_remove(extra_categories, v_name)
    end
  where category = v_name or v_name = any (extra_categories);

  delete from public.categories where id::text = p_category_id;
  if not found then
    raise exception 'No se pudo eliminar la categoría';
  end if;
end;
$$;

revoke all on function public.delete_category(text) from public, anon;
grant execute on function public.delete_category(text) to authenticated;
