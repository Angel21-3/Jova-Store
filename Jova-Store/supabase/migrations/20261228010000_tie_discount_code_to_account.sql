-- A welcome code only works in the account of the email that received it.
-- check_discount_code (cart) and place_order both call this function.
create or replace function public.discount_code_percent(
  p_code text,
  p_user_id uuid
)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_subscriber_email text;
begin
  if p_user_id is null then
    raise exception 'Para usar tu código, entra con la cuenta del correo donde lo recibiste';
  end if;

  select email
  into v_subscriber_email
  from public.newsletter_subscribers
  where code = p_code;

  if v_subscriber_email is null then
    raise exception 'Este código no es válido';
  end if;

  if not exists (
    select 1
    from auth.users
    where id = p_user_id
      and lower(email) = lower(v_subscriber_email)
      and email_confirmed_at is not null
  ) then
    raise exception 'Este código es de otro correo. Entra con la cuenta del correo donde lo recibiste';
  end if;

  if exists (
    select 1
    from public.orders
    where discount_code = p_code
      and status <> 'rechazado'
  ) then
    raise exception 'Este código ya se usó';
  end if;

  if exists (
    select 1
    from public.orders
    where user_id = p_user_id
      and status <> 'rechazado'
  ) then
    raise exception 'Este código solo sirve para tu primera compra';
  end if;

  return 10;
end;
$$;

revoke all on function public.discount_code_percent(text, uuid)
  from public, anon, authenticated;
