alter table public.orders
  add column if not exists receipt_path text;

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'order-receipts',
  'order-receipts',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "Customers upload own order receipts" on storage.objects;
create policy "Customers upload own order receipts"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'order-receipts'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

drop policy if exists "Customers and admins read order receipts" on storage.objects;
create policy "Customers and admins read order receipts"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'order-receipts'
    and (
      (storage.foldername(name))[1] = (select auth.uid()::text)
      or public.is_store_admin()
    )
  );

drop policy if exists "Customers delete own order receipts" on storage.objects;
create policy "Customers delete own order receipts"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'order-receipts'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

create or replace function public.place_order_with_receipt(
  p_items jsonb,
  p_channel text,
  p_receipt_path text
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

  if p_receipt_path is not null then
    if split_part(p_receipt_path, '/', 1) <> v_user_id::text
       or not exists (
         select 1
         from storage.objects
         where bucket_id = 'order-receipts'
           and name = p_receipt_path
       ) then
      raise exception 'El comprobante no pertenece a esta cuenta';
    end if;
  end if;

  v_order_id := public.place_order(p_items, p_channel);

  if p_receipt_path is not null then
    update public.orders
    set receipt_path = p_receipt_path
    where id = v_order_id
      and user_id = v_user_id;
  end if;

  return v_order_id;
end;
$$;

revoke all on function public.place_order_with_receipt(jsonb, text, text)
  from public, anon;
grant execute on function public.place_order_with_receipt(jsonb, text, text)
  to authenticated;
