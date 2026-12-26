create or replace function public.update_order_shipping(
  p_order_id uuid,
  p_shipping_status text,
  p_tracking_number text,
  p_tracking_url text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tracking_number text := nullif(trim(p_tracking_number), '');
  v_tracking_url text := nullif(trim(p_tracking_url), '');
begin
  if not public.is_store_admin() then
    raise exception 'Solo un administrador puede actualizar el envío';
  end if;

  if p_shipping_status is null
     or p_shipping_status not in (
       'pedido_recibido',
       'recogido',
       'en_transito',
       'entregado'
     ) then
    raise exception 'Estado de envío no válido';
  end if;

  if v_tracking_url is not null
     and v_tracking_url !~* '^https://[^[:space:]]+$' then
    raise exception 'El enlace de rastreo debe ser una URL HTTPS válida';
  end if;

  if p_shipping_status <> 'pedido_recibido'
     and v_tracking_url is null then
    raise exception 'Ingresa el enlace HTTPS de rastreo';
  end if;

  update public.orders
  set
    shipping_status = p_shipping_status,
    tracking_number = coalesce(v_tracking_number, tracking_number),
    tracking_url = v_tracking_url,
    shipping_updated_at = now()
  where id = p_order_id
    and status = 'aprobado';

  if not found then
    raise exception 'Solo se puede actualizar el envío de pedidos aprobados';
  end if;
end;
$$;

revoke all on function public.update_order_shipping(uuid, text, text, text)
  from public, anon;
grant execute on function public.update_order_shipping(uuid, text, text, text)
  to authenticated;
