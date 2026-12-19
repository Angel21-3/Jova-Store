alter table public.orders
  add column if not exists source text not null default 'web';
