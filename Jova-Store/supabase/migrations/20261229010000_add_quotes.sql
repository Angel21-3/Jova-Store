-- Quotes ("proformas") for products on request, with the partial payments of
-- each customer. Only administrators can see them.
create table if not exists public.quotes (
  id uuid primary key default gen_random_uuid(),
  quote_number bigint generated always as identity unique,
  customer_name text not null
    check (char_length(trim(customer_name)) between 2 and 120),
  customer_phone text check (char_length(customer_phone) <= 30),
  quote_date date not null default current_date,
  -- [{ name, description, quantity, price }]
  items jsonb not null
    check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 100),
  -- [{ date, detail, amount }]
  payments jsonb not null default '[]'
    check (jsonb_typeof(payments) = 'array' and jsonb_array_length(payments) <= 100),
  shipping_cost numeric(12, 2) not null default 0 check (shipping_cost >= 0),
  notes text check (char_length(notes) <= 500),
  created_at timestamptz not null default now()
);

alter table public.quotes enable row level security;

revoke all on public.quotes from anon, authenticated;
grant select, insert, update, delete on public.quotes to authenticated;

drop policy if exists "Admins manage quotes" on public.quotes;
create policy "Admins manage quotes"
  on public.quotes for all to authenticated
  using (public.is_store_admin())
  with check (public.is_store_admin());

notify pgrst, 'reload schema';
