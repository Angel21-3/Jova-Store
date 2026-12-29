-- A sale of a catalog product takes its units from the stock, and gives them
-- back when it is deleted, corrected or marked as not available.
alter table public.request_sales
  add column if not exists product_id uuid
    references public.products (id) on delete set null;

create index if not exists request_sales_product_id_idx
  on public.request_sales (product_id);

-- It runs with the permissions of the administrator who changes the sale.
create or replace function public.update_stock_from_sale()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old_product uuid;
  v_new_product uuid;
  v_old_quantity integer := 0;
  v_new_quantity integer := 0;
  v_stock integer;
begin
  if tg_op <> 'INSERT' and old.status <> 'agotado' then
    v_old_product := old.product_id;
    v_old_quantity := old.quantity;
  end if;
  if tg_op <> 'DELETE' and new.status <> 'agotado' then
    v_new_product := new.product_id;
    v_new_quantity := new.quantity;
  end if;

  -- Only the difference changes when it is still the same product.
  if v_old_product = v_new_product then
    v_new_quantity := v_new_quantity - v_old_quantity;
    v_old_quantity := 0;
  end if;

  -- A product that was deleted from the store has no stock to give back to.
  if v_old_product is not null and v_old_quantity > 0 then
    update public.products
    set stock_quantity = stock_quantity + v_old_quantity
    where id = v_old_product;
  end if;

  if v_new_product is not null and v_new_quantity <> 0 then
    update public.products
    set stock_quantity = stock_quantity - v_new_quantity
    where id = v_new_product
      and (v_new_quantity < 0 or stock_quantity >= v_new_quantity);

    if not found and v_new_quantity > 0 then
      select greatest(stock_quantity, 0) into v_stock
      from public.products where id = v_new_product;
      raise exception 'No hay suficiente stock de %: quedan %',
        new.product, coalesce(v_stock, 0);
    end if;
  end if;

  return null;
end;
$$;

revoke all on function public.update_stock_from_sale()
  from public, anon, authenticated;

drop trigger if exists request_sales_update_stock on public.request_sales;
create trigger request_sales_update_stock
  after insert or delete or update of product_id, quantity, status
  on public.request_sales
  for each row execute function public.update_stock_from_sale();

notify pgrst, 'reload schema';
