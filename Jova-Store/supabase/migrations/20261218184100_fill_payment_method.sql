alter table public.orders
  add column if not exists payment_method text;

update public.orders
set payment_method = 'Transferencia'
where payment_method is null or trim(payment_method) = '';

alter table public.orders
  alter column payment_method set default 'Transferencia',
  alter column payment_method set not null;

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

  return new;
end;
$$;
