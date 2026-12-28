-- The store explains why it rejects an order. The customer reads it in the
-- email and in their orders.
alter table public.orders
  add column if not exists rejection_reason text
  check (char_length(rejection_reason) <= 500);

create or replace function public.reject_order(p_order_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := trim(coalesce(p_reason, ''));
begin
  if v_reason = '' then
    raise exception 'Escribe por qué rechazas el pedido';
  end if;
  if char_length(v_reason) > 500 then
    raise exception 'El motivo no puede pasar de 500 letras';
  end if;

  -- Checks that an administrator is asking and that the order is pending.
  perform public.review_order(p_order_id, 'rechazado');

  update public.orders
  set rejection_reason = v_reason
  where id = p_order_id;
end;
$$;

revoke all on function public.reject_order(uuid, text) from public, anon;
grant execute on function public.reject_order(uuid, text) to authenticated;

notify pgrst, 'reload schema';
