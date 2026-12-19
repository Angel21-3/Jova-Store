alter table public.orders
  add column if not exists customer_phone text;

update public.orders
set customer_phone = coalesce(nullif(trim(phone), ''), 'No registrado')
where customer_phone is null or trim(customer_phone) = '';

alter table public.orders
  alter column customer_phone set not null;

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

  return new;
end;
$$;

drop trigger if exists fill_order_customer_name on public.orders;
drop trigger if exists fill_order_customer_fields on public.orders;
create trigger fill_order_customer_fields
  before insert on public.orders
  for each row execute function public.fill_order_customer_fields();
