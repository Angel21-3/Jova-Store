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

  new.shipping_cost := case
    when coalesce(new.total, 0) >= 99 then 0
    else 7
  end;
  new.total := coalesce(new.total, 0) + new.shipping_cost;
  return new;
end;
$$;
