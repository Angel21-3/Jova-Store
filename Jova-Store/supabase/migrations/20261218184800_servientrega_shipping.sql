alter table public.orders
  add column if not exists shipping_cost numeric(12, 2);

update public.orders
set shipping_cost = 0
where shipping_cost is null;

alter table public.orders
  alter column shipping_cost set default 7,
  alter column shipping_cost set not null;

create or replace function public.fill_order_customer_fields()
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

  if new.customer_phone is null or trim(new.customer_phone) = '' then
    new.customer_phone := coalesce(
      nullif(trim(new.phone), ''),
      'No registrado'
    );
  end if;

  if new.payment_method is null or trim(new.payment_method) = '' then
    new.payment_method := 'Transferencia';
  end if;

  if new.shipping_cost is null then
    new.shipping_cost := 7;
  end if;

  new.total := coalesce(new.total, 0) + new.shipping_cost;
  return new;
end;
$$;
