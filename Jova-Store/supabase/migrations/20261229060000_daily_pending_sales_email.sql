-- Emails the store owner every day at 8:00 in Ecuador with the sales that are
-- still to be ordered, through the pending-sales-email Edge Function.
create extension if not exists pg_net;
create extension if not exists pg_cron;

-- One row for each email of a day, so it is never sent twice.
create table if not exists public.pending_sales_emails (
  sent_on date not null,
  recipient text not null,
  primary key (sent_on, recipient)
);
alter table public.pending_sales_emails enable row level security;
revoke all on public.pending_sales_emails from anon, authenticated;
grant select, insert, delete on public.pending_sales_emails to service_role;
grant select on public.request_sales, public.quotes to service_role;

-- 13:00 UTC is 8:00 in Ecuador. The second call only sends the email when the
-- first one could not. The same name replaces an earlier schedule.
select cron.schedule(
  'pending-sales-email',
  '0,30 13 * * *',
  $$
  select net.http_post(
    url := 'https://urupggabwrlhiwfcoebr.supabase.co/functions/v1/pending-sales-email',
    body := '{}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 20000
  );
  $$
);
