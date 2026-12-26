-- Any signed-in customer could change products, categories and photos through
-- the API. Only administrators should. Reading stays public.
drop policy if exists "Usuarios autorizados pueden agregar" on public.products;
drop policy if exists "Usuarios autorizados pueden editar" on public.products;
drop policy if exists "Usuarios autorizados pueden eliminar" on public.products;
drop policy if exists "Admins manage products" on public.products;
create policy "Admins manage products"
  on public.products for all to authenticated
  using (public.is_store_admin())
  with check (public.is_store_admin());

drop policy if exists "Usuarios autorizados pueden agregar categorias" on public.categories;
drop policy if exists "Usuarios autorizados pueden editar categorias" on public.categories;
drop policy if exists "Usuarios autorizados pueden eliminar categorias" on public.categories;
drop policy if exists "Admins delete categories" on public.categories;
drop policy if exists "Admins manage categories" on public.categories;
create policy "Admins manage categories"
  on public.categories for all to authenticated
  using (public.is_store_admin())
  with check (public.is_store_admin());

drop policy if exists "Usuarios autorizados pueden subir fotos" on storage.objects;
drop policy if exists "Usuarios autorizados pueden actualizar fotos" on storage.objects;
drop policy if exists "Usuarios autorizados pueden eliminar fotos" on storage.objects;
drop policy if exists "Admins manage product photos" on storage.objects;
create policy "Admins manage product photos"
  on storage.objects for all to authenticated
  using (bucket_id = 'product-images' and public.is_store_admin())
  with check (bucket_id = 'product-images' and public.is_store_admin());
