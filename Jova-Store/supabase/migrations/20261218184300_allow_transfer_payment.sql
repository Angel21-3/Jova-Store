do $$
declare
  v_definition text;
  v_expression text;
begin
  select pg_get_constraintdef(oid)
  into v_definition
  from pg_constraint
  where conrelid = 'public.orders'::regclass
    and conname = 'orders_payment_method_check';

  if v_definition is null then
    return;
  end if;

  v_expression := substring(v_definition from '^CHECK \((.*)\)$');
  if v_expression is null then
    raise exception 'No se pudo interpretar orders_payment_method_check';
  end if;

  execute 'alter table public.orders drop constraint orders_payment_method_check';
  execute format(
    'alter table public.orders add constraint orders_payment_method_check check ((%s) or payment_method = %L)',
    v_expression,
    'Transferencia'
  );
end;
$$;
