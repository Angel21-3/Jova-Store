-- Optional carousel photo. Without it, the slide shows the discounted products.
alter table public.promotions add column if not exists image_url text;
