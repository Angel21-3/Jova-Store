-- The welcome code is emailed only once the customer has confirmed an account
-- with the subscribed email.
create or replace function public.request_discount_code_email(p_subscriber_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  -- pg_net sends the request after the transaction commits.
  select net.http_post(
    url := 'https://urupggabwrlhiwfcoebr.supabase.co/functions/v1/discount-code-email',
    body := jsonb_build_object('subscriber_id', p_subscriber_id),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 20000
  );
$$;

revoke all on function public.request_discount_code_email(uuid)
  from public, anon, authenticated;

create or replace function public.subscribe_to_offers(p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(p_email));
  v_subscriber_id uuid;
begin
  if v_email is null
     or char_length(v_email) > 254
     or v_email !~ '^[^@[:space:]<>]+@[^@[:space:]<>]+[.][^@[:space:]<>]+$' then
    raise exception 'Escribe un correo válido';
  end if;

  -- The same mailbox sends the order notifications and has a daily limit.
  if (
    select count(*)
    from public.newsletter_subscribers
    where code_requested_at > now() - interval '1 day'
  ) >= 200 then
    raise exception 'Hoy no podemos enviar más códigos. Inténtalo mañana';
  end if;

  -- Someone who lost the email can ask for the same code again after an hour.
  insert into public.newsletter_subscribers as subscriber (email, code)
  values (
    v_email,
    'JOVA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))
  )
  on conflict (email) do update
    set code_requested_at = now(), code_sent_at = null
    where subscriber.code_requested_at < now() - interval '1 hour'
  returning id into v_subscriber_id;

  -- Without a confirmed account, send_code_to_confirmed_account sends it later.
  if v_subscriber_id is not null and exists (
    select 1
    from auth.users
    where lower(email) = v_email
      and email_confirmed_at is not null
  ) then
    perform public.request_discount_code_email(v_subscriber_id);
  end if;
end;
$$;

revoke all on function public.subscribe_to_offers(text) from public;
grant execute on function public.subscribe_to_offers(text) to anon, authenticated;

create or replace function public.send_code_to_confirmed_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.request_discount_code_email(id)
  from public.newsletter_subscribers
  where email = lower(new.email)
    and code_sent_at is null;
  return new;
exception when others then
  -- A problem with the code must never block the account confirmation.
  raise warning 'No se pudo pedir el envío del código: %', sqlerrm;
  return new;
end;
$$;

revoke all on function public.send_code_to_confirmed_account()
  from public, anon, authenticated;

drop trigger if exists on_auth_user_confirmed_send_code on auth.users;
create trigger on_auth_user_confirmed_send_code
  after update on auth.users
  for each row
  when (
    new.email_confirmed_at is not null
    and (
      old.email_confirmed_at is null
      or old.email is distinct from new.email
    )
  )
  execute function public.send_code_to_confirmed_account();
