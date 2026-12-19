do $$
declare
  existing_check text;
begin
  select pg_get_expr(conbin, conrelid)
  into existing_check
  from pg_constraint
  where conrelid = 'public.orders'::regclass
    and conname = 'orders_status_check'
    and contype = 'c';

  if existing_check is null then
    raise exception 'Expected constraint public.orders_status_check was not found';
  end if;

  if position('aprobado' in existing_check) = 0 then
    execute 'alter table public.orders drop constraint orders_status_check';
    execute format(
      'alter table public.orders add constraint orders_status_check check ((%s) or status = %L)',
      existing_check,
      'aprobado'
    );
  end if;
end;
$$;
