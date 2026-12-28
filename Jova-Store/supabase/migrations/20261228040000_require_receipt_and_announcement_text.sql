-- Every order needs the photo of its payment receipt.
create or replace function public.place_order_with_receipt(
  p_items jsonb,
  p_channel text,
  p_receipt_path text,
  p_discount_code text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_order_id uuid;
begin
  if v_user_id is null then
    raise exception 'Debes iniciar sesión para realizar un pedido';
  end if;

  if coalesce(trim(p_receipt_path), '') = '' then
    raise exception 'Adjunta la foto del comprobante para confirmar tu pedido';
  end if;

  if split_part(p_receipt_path, '/', 1) <> v_user_id::text
     or not exists (
       select 1
       from storage.objects
       where bucket_id = 'order-receipts'
         and name = p_receipt_path
     ) then
    raise exception 'El comprobante no pertenece a esta cuenta';
  end if;

  v_order_id := public.place_order(p_items, p_channel, p_discount_code);

  update public.orders
  set receipt_path = p_receipt_path
  where id = v_order_id
    and user_id = v_user_id;

  return v_order_id;
end;
$$;

-- Customers can only order through the function above, which checks the receipt.
revoke execute on function public.place_order(jsonb, text, text)
  from authenticated;

-- Short explanation of a message of the top bar, opened with "Ver más".
alter table public.announcements
  add column if not exists more_text text check (char_length(more_text) <= 300);

-- review_order saves 'rechazado', which this check did not allow, so an order
-- could never be rejected. The other values stay the same.
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check check (
  status in (
    'pendiente', 'comprobante_recibido', 'pago_confirmado', 'en_preparacion',
    'enviado', 'entregado', 'cancelado', 'aprobado', 'rechazado'
  )
);

notify pgrst, 'reload schema';
