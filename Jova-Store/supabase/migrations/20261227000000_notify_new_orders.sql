-- Emails the store owner when an order is created, through the
-- new-order-email Edge Function.
create extension if not exists pg_net;

alter table public.orders
  add column if not exists admin_notified_at timestamptz;

create or replace function public.notify_new_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- pg_net sends the request after the transaction commits, so the order
  -- items and the receipt are already saved.
  perform net.http_post(
    url := 'https://urupggabwrlhiwfcoebr.supabase.co/functions/v1/new-order-email',
    body := jsonb_build_object('order_id', new.id),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 20000
  );
  return new;
exception when others then
  -- A failed notification must never block a sale.
  raise warning 'No se pudo avisar del pedido %: %', new.id, sqlerrm;
  return new;
end;
$$;

revoke all on function public.notify_new_order() from public, anon, authenticated;

drop trigger if exists notify_new_order on public.orders;
create trigger notify_new_order
  after insert on public.orders
  for each row execute function public.notify_new_order();
