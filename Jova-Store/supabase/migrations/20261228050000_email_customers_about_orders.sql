-- Emails the customer when their order is received, confirmed or cancelled. The
-- function order-customer-email reads the order and sends the message.
alter table public.orders
  -- Last status the customer was told about.
  add column if not exists customer_notified_status text;

create or replace function public.notify_order_customer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- pg_net sends the request after the transaction commits, so the order
  -- items are already saved.
  perform net.http_post(
    url := 'https://urupggabwrlhiwfcoebr.supabase.co/functions/v1/order-customer-email',
    body := jsonb_build_object('order_id', new.id),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 20000
  );
  return new;
exception when others then
  -- A failed notification must never block a sale or its review.
  raise warning 'No se pudo avisar al cliente del pedido %: %', new.id, sqlerrm;
  return new;
end;
$$;

revoke all on function public.notify_order_customer()
  from public, anon, authenticated;

drop trigger if exists notify_order_customer_received on public.orders;
create trigger notify_order_customer_received
  after insert on public.orders
  for each row
  when (new.status = 'pendiente')
  execute function public.notify_order_customer();

drop trigger if exists notify_order_customer_reviewed on public.orders;
create trigger notify_order_customer_reviewed
  after update of status on public.orders
  for each row
  when (
    new.status in ('aprobado', 'rechazado')
    and old.status is distinct from new.status
  )
  execute function public.notify_order_customer();
