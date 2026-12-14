-- LittleCharlie Background Web Push schema
-- Run this once in Supabase SQL Editor.

create table if not exists push_subscriptions (
  endpoint text primary key,
  household_id text not null,
  p256dh text not null,
  auth text not null,
  prefs jsonb not null default '{"medsDue":true,"nextNap":true,"healthAlerts":true,"priceDrops":false,"partnerUpdates":false}'::jsonb,
  timezone text not null default 'Australia/Adelaide',
  quiet_start text not null default '21:00',
  quiet_end text not null default '07:00',
  updated_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_household
  on push_subscriptions (household_id);

alter table push_subscriptions enable row level security;

drop policy if exists "Authenticated family push subscriptions" on push_subscriptions;
create policy "Authenticated family push subscriptions" on push_subscriptions
  for all to authenticated
  using (true)
  with check (true);

create table if not exists push_reminders (
  id text primary key,
  household_id text not null,
  category text not null,
  urgent boolean not null default false,
  due_at timestamptz not null,
  title text not null,
  body text not null,
  sent_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists idx_push_reminders_due
  on push_reminders (due_at)
  where sent_at is null;

alter table push_reminders enable row level security;

drop policy if exists "Authenticated family push reminders" on push_reminders;
create policy "Authenticated family push reminders" on push_reminders
  for all to authenticated
  using (true)
  with check (true);
