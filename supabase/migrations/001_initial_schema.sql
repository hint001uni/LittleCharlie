-- Baby Tracker Supabase Schema + Strict Authenticated-Only RLS
-- Designed for zero-friction private family setup:
-- 1. Create 1 private family user in Supabase Auth (Authentication > Users > Add User)
-- 2. Disable public signups (Authentication > Providers > Email > Allow new users to sign up = OFF)
-- 3. Parents unlock the app once per phone with the single Family Passphrase.

create table if not exists sync_records (
  id text primary key,
  household_id text not null,
  record_type text not null,
  payload jsonb not null,
  deleted boolean not null default false,
  updated_at timestamptz not null default now()
);

create index if not exists idx_sync_records_household_updated
  on sync_records (household_id, updated_at desc);

create index if not exists idx_sync_records_type
  on sync_records (household_id, record_type);

alter table sync_records enable row level security;

-- Only authenticated family accounts in this private Supabase project can read/write sync_records.
drop policy if exists "Authenticated family access" on sync_records;
create policy "Authenticated family access" on sync_records
  for all to authenticated
  using (true)
  with check (true);

-- Enable Realtime broadcasts for live timer and log sync across iPhone 16 + S26 Ultra
alter publication supabase_realtime add table sync_records;
