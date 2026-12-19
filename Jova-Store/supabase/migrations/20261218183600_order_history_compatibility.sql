alter table public.orders
  add column if not exists customer_name text;

update public.orders
set customer_name = coalesce(
  nullif(trim(concat_ws(' ', first_name, last_name)), ''),
  'Cliente'
)
where customer_name is null or trim(customer_name) = '';

alter table public.orders
  alter column customer_name set not null;

create or replace function public.fill_order_customer_name()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.customer_name is null or trim(new.customer_name) = '' then
    new.customer_name := coalesce(
      nullif(trim(concat_ws(' ', new.first_name, new.last_name)), ''),
      'Cliente'
    );
  end if;
  return new;
end;
$$;

drop trigger if exists fill_order_customer_name on public.orders;
create trigger fill_order_customer_name
  before insert on public.orders
  for each row execute function public.fill_order_customer_name();

alter table public.order_items
  add column if not exists image_url text;

update public.order_items as item
set image_url = product.image_url
from public.products as product
where item.product_id = product.id
  and item.image_url is null;

create or replace function public.fill_order_item_image()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.image_url is null and new.product_id is not null then
    select products.image_url
    into new.image_url
    from public.products
    where products.id = new.product_id;
  end if;
  return new;
end;
$$;

drop trigger if exists fill_order_item_image on public.order_items;
create trigger fill_order_item_image
  before insert on public.order_items
  for each row execute function public.fill_order_item_image();
