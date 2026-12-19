create sequence if not exists public.order_sequence_seq start with 1;

alter table public.orders
  add column if not exists order_sequence bigint;

with orders_to_number as (
  select
    id,
    coalesce((select max(order_sequence) from public.orders), 0)
      + row_number() over (order by created_at, id) as next_order_sequence
  from public.orders
  where order_sequence is null
)
update public.orders
set order_sequence = orders_to_number.next_order_sequence
from orders_to_number
where orders.id = orders_to_number.id;

select setval(
  'public.order_sequence_seq'::regclass,
  coalesce((select max(order_sequence) from public.orders), 0) + 1,
  false
);

alter table public.orders
  alter column order_sequence set default nextval('public.order_sequence_seq'::regclass),
  alter column order_sequence set not null;

alter sequence public.order_sequence_seq
  owned by public.orders.order_sequence;

create unique index if not exists orders_order_sequence_key
  on public.orders (order_sequence);
