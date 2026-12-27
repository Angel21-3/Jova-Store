-- Optional photo chosen by the store. Without it, the catalog shows the photo
-- of the newest product in the category.
alter table public.categories add column if not exists image_url text;
