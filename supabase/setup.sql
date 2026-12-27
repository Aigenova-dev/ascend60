-- Ascend 60: run once in the Supabase SQL Editor. Safe to run again.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- One row per day, transaction, or settings document. Client writes, newest wins.
create table if not exists public.records (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('config','progress','day','tx')),
  id text not null check (length(id) <= 64),
  data jsonb not null,
  updated_at timestamptz not null,
  primary key (user_id, kind, id)
);
create table if not exists public.push_subs (
  endpoint text primary key check (endpoint like 'https://%'),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  p256dh text not null, auth text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.sent_reminders (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null, key text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, day, key)
);
create table if not exists public.app_private (key text primary key, value text not null);

alter table public.records enable row level security;
alter table public.push_subs enable row level security;
alter table public.sent_reminders enable row level security;
alter table public.app_private enable row level security;

drop policy if exists own_records on public.records;
create policy own_records on public.records for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists own_subs on public.push_subs;
create policy own_subs on public.push_subs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.records, public.push_subs, public.sent_reminders, public.app_private from anon, authenticated;
grant select, insert, update, delete on public.records, public.push_subs to authenticated;
grant select, insert, update, delete on public.records, public.push_subs, public.sent_reminders, public.app_private to service_role;

-- An old offline copy can never overwrite something newer.
create or replace function public.keep_newest() returns trigger language plpgsql set search_path = '' as $$
begin if new.updated_at < old.updated_at then return null; end if; return new; end $$;
drop trigger if exists keep_newest on public.records;
create trigger keep_newest before update on public.records for each row execute function public.keep_newest();

insert into public.app_private values ('cron_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict do nothing;

-- The app calls this when you turn reminders on. It checks for due reminders every 5 minutes.
create or replace function public.enable_reminders(project_url text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  if project_url !~ '^https://[a-z0-9]+\.supabase\.co$' then raise exception 'unexpected project url'; end if;
  perform cron.schedule('ascend60-reminders', '*/5 * * * *', format(
    $job$select net.http_post(url := %L, headers := jsonb_build_object('content-type','application/json','x-cron-secret',(select value from public.app_private where key = 'cron_secret')), body := '{}'::jsonb, timeout_milliseconds := 20000)$job$,
    project_url || '/functions/v1/remind'));
end $$;
revoke all on function public.enable_reminders(text) from public, anon;
grant execute on function public.enable_reminders(text) to authenticated;

-- Flat views for Power BI or SQL.
create or replace view public.v_days with (security_invoker = true) as
select user_id, id::date as day,
  (select count(*) from jsonb_each_text(coalesce(data->'prayers','{}')) p where p.value = 'true') as prayers,
  coalesce((data->>'tahajjud')::boolean, false) as tahajjud, coalesce((data->>'wake')::boolean, false) as up_at_5,
  coalesce((data->>'bed')::boolean, false) as bed_on_time, coalesce((data->>'stretch')::boolean, false) as stretch,
  coalesce((data->>'walk')::boolean, false) as walk, coalesce((data->>'gym')::boolean, false) as gym,
  coalesce((data->>'clean')::boolean, false) as clean_food, (data->>'sleepH')::numeric as sleep_hours,
  (data->>'uber')::numeric as uber, (data->'hours'->>'visa')::numeric as visa_hours,
  (data->'hours'->>'derma')::numeric as derma_hours, (data->'hours'->>'coursera')::numeric as coursera_hours,
  (data->'hours'->>'youtube')::numeric as youtube_hours, (data->'hours'->>'vermit')::numeric as vermit_hours
from public.records where kind = 'day';
create or replace view public.v_transactions with (security_invoker = true) as
select user_id, (data->>'date')::date as day, data->>'cat' as category, (data->>'amount')::numeric as amount,
  data->>'account' as account, coalesce((data->>'takeout')::boolean, false) as takeaway, data->>'note' as note
from public.records where kind = 'tx' and coalesce((data->>'deleted')::boolean, false) = false;
revoke all on public.v_days, public.v_transactions from anon;
grant select on public.v_days, public.v_transactions to authenticated;
