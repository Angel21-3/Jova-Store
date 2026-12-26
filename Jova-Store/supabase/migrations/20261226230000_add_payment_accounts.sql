-- Bank accounts live in the database, not in this repository, because they
-- include personal data. Only signed-in customers can read them.
create table if not exists public.payment_accounts (
  id uuid primary key default gen_random_uuid(),
  bank_name text not null check (char_length(trim(bank_name)) between 2 and 60),
  account_type text not null check (char_length(trim(account_type)) between 2 and 60),
  account_number text not null check (account_number ~ '^[0-9-]{5,30}$'),
  holder_name text not null check (char_length(trim(holder_name)) between 3 and 100),
  holder_document text not null check (holder_document ~ '^[0-9]{10,13}$'),
  swift_code text check (swift_code is null or swift_code ~ '^[A-Z0-9]{8,11}$'),
  created_at timestamptz not null default now()
);

alter table public.payment_accounts enable row level security;

revoke all on public.payment_accounts from anon, authenticated;
grant select, insert, update, delete on public.payment_accounts to authenticated;

drop policy if exists "Signed-in customers read payment accounts" on public.payment_accounts;
create policy "Signed-in customers read payment accounts"
  on public.payment_accounts for select to authenticated
  using (true);

drop policy if exists "Admins create payment accounts" on public.payment_accounts;
create policy "Admins create payment accounts"
  on public.payment_accounts for insert to authenticated
  with check (public.is_store_admin());

drop policy if exists "Admins update payment accounts" on public.payment_accounts;
create policy "Admins update payment accounts"
  on public.payment_accounts for update to authenticated
  using (public.is_store_admin())
  with check (public.is_store_admin());

drop policy if exists "Admins delete payment accounts" on public.payment_accounts;
create policy "Admins delete payment accounts"
  on public.payment_accounts for delete to authenticated
  using (public.is_store_admin());

-- Lets administrators delete categories from the admin panel.
drop policy if exists "Admins delete categories" on public.categories;
create policy "Admins delete categories"
  on public.categories for delete to authenticated
  using (public.is_store_admin());
