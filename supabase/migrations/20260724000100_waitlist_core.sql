create extension if not exists pgcrypto;

create type public.waitlist_member_status as enum (
  'active',
  'blocked',
  'removed'
);

create type public.referral_status as enum (
  'qualified',
  'rejected',
  'reversed'
);

create type public.reward_entry_type as enum (
  'signup',
  'referral',
  'adjustment'
);

create type public.reward_entry_status as enum (
  'promised',
  'earned',
  'paid',
  'void'
);

create table public.reward_policies (
  country_code text primary key check (country_code ~ '^[A-Z]{2}$'),
  country_name text not null,
  currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
  signup_amount bigint not null check (signup_amount >= 0),
  referral_amount bigint not null check (referral_amount >= 0),
  version integer not null default 1 check (version > 0),
  active boolean not null default true,
  effective_from timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.waitlist_members (
  id uuid primary key default gen_random_uuid(),
  queue_number bigint generated always as identity unique,
  phone_e164 text not null unique check (phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  phone_hash text not null unique,
  country_code text not null check (country_code ~ '^[A-Z]{2}$'),
  referral_code text not null unique check (referral_code ~ '^FT-[A-Z0-9]{6,12}$'),
  referred_by_member_id uuid references public.waitlist_members(id) on delete set null,
  preferred_username text,
  language_code text,
  reward_currency text check (reward_currency is null or reward_currency ~ '^[A-Z]{3}$'),
  signup_reward_amount bigint not null default 0 check (signup_reward_amount >= 0),
  referral_reward_amount bigint not null default 0 check (referral_reward_amount >= 0),
  reward_policy_version integer,
  qualified_referral_count integer not null default 0 check (qualified_referral_count >= 0),
  share_count integer not null default 0 check (share_count >= 0),
  priority_points integer not null default 0,
  status public.waitlist_member_status not null default 'active',
  acquisition_source text,
  acquisition_medium text,
  acquisition_campaign text,
  acquisition_content text,
  acquisition_term text,
  landing_path text,
  browser_language text,
  consent_version text,
  consented_at timestamptz,
  last_seen_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (referred_by_member_id is null or referred_by_member_id <> id)
);

create unique index waitlist_members_preferred_username_unique
  on public.waitlist_members (lower(preferred_username))
  where preferred_username is not null;

create index waitlist_members_referred_by_idx
  on public.waitlist_members (referred_by_member_id);

create index waitlist_members_created_at_idx
  on public.waitlist_members (created_at desc);

create index waitlist_members_country_created_idx
  on public.waitlist_members (country_code, created_at desc);

create table public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_member_id uuid not null references public.waitlist_members(id) on delete cascade,
  referred_member_id uuid not null unique references public.waitlist_members(id) on delete cascade,
  referral_code_used text not null,
  status public.referral_status not null default 'qualified',
  rejection_reason text,
  qualified_at timestamptz,
  reversed_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (referrer_member_id <> referred_member_id)
);

create index referrals_referrer_status_idx
  on public.referrals (referrer_member_id, status, created_at desc);

create table public.reward_ledger (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.waitlist_members(id) on delete cascade,
  entry_type public.reward_entry_type not null,
  status public.reward_entry_status not null default 'promised',
  amount bigint not null check (amount >= 0),
  currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
  source_referral_id uuid references public.referrals(id) on delete set null,
  idempotency_key text not null unique,
  note text,
  earned_at timestamptz,
  paid_at timestamptz,
  voided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index reward_ledger_signup_member_unique
  on public.reward_ledger (member_id)
  where entry_type = 'signup';

create unique index reward_ledger_referral_source_unique
  on public.reward_ledger (source_referral_id)
  where entry_type = 'referral' and source_referral_id is not null;

create index reward_ledger_member_status_idx
  on public.reward_ledger (member_id, status, created_at desc);

create table public.share_events (
  id bigint generated always as identity primary key,
  member_id uuid not null references public.waitlist_members(id) on delete cascade,
  channel text not null check (
    channel in ('copy', 'x', 'facebook', 'whatsapp', 'telegram', 'linkedin', 'email', 'other')
  ),
  session_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index share_events_member_created_idx
  on public.share_events (member_id, created_at desc);

create table public.waitlist_events (
  id bigint generated always as identity primary key,
  member_id uuid references public.waitlist_members(id) on delete cascade,
  event_name text not null,
  session_id text,
  ip_hash text,
  user_agent_hash text,
  properties jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index waitlist_events_member_created_idx
  on public.waitlist_events (member_id, created_at desc);

create index waitlist_events_name_created_idx
  on public.waitlist_events (event_name, created_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger reward_policies_set_updated_at
before update on public.reward_policies
for each row execute function public.set_updated_at();

create trigger waitlist_members_set_updated_at
before update on public.waitlist_members
for each row execute function public.set_updated_at();

create trigger referrals_set_updated_at
before update on public.referrals
for each row execute function public.set_updated_at();

create trigger reward_ledger_set_updated_at
before update on public.reward_ledger
for each row execute function public.set_updated_at();

create view public.waitlist_reward_balances
with (security_invoker = true)
as
select
  member_id,
  currency_code,
  sum(amount) filter (where status in ('promised', 'earned')) as amount_owed,
  sum(amount) filter (where status = 'paid') as amount_paid,
  sum(amount) filter (where status = 'void') as amount_voided
from public.reward_ledger
group by member_id, currency_code;

alter table public.reward_policies enable row level security;
alter table public.waitlist_members enable row level security;
alter table public.referrals enable row level security;
alter table public.reward_ledger enable row level security;
alter table public.share_events enable row level security;
alter table public.waitlist_events enable row level security;

revoke all on table public.reward_policies from anon, authenticated;
revoke all on table public.waitlist_members from anon, authenticated;
revoke all on table public.referrals from anon, authenticated;
revoke all on table public.reward_ledger from anon, authenticated;
revoke all on table public.share_events from anon, authenticated;
revoke all on table public.waitlist_events from anon, authenticated;
revoke all on table public.waitlist_reward_balances from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant all on table public.reward_policies to service_role;
grant all on table public.waitlist_members to service_role;
grant all on table public.referrals to service_role;
grant all on table public.reward_ledger to service_role;
grant all on table public.share_events to service_role;
grant all on table public.waitlist_events to service_role;
grant select on table public.waitlist_reward_balances to service_role;
grant usage, select on all sequences in schema public to service_role;

insert into public.reward_policies
  (country_code, country_name, currency_code, signup_amount, referral_amount)
values
  ('DZ', 'Algeria', 'DZD', 80, 20),
  ('AO', 'Angola', 'AOA', 550, 140),
  ('BJ', 'Benin', 'XOF', 360, 90),
  ('BW', 'Botswana', 'BWP', 13, 3),
  ('BF', 'Burkina Faso', 'XOF', 360, 90),
  ('BI', 'Burundi', 'BIF', 1800, 450),
  ('CV', 'Cabo Verde', 'CVE', 60, 15),
  ('CM', 'Cameroon', 'XAF', 360, 90),
  ('CF', 'Central African Republic', 'XAF', 360, 90),
  ('TD', 'Chad', 'XAF', 360, 90),
  ('KM', 'Comoros', 'KMF', 270, 70),
  ('CG', 'Republic of the Congo', 'XAF', 360, 90),
  ('CD', 'Democratic Republic of the Congo', 'CDF', 1700, 425),
  ('DJ', 'Djibouti', 'DJF', 110, 30),
  ('EG', 'Egypt', 'EGP', 30, 8),
  ('GQ', 'Equatorial Guinea', 'XAF', 360, 90),
  ('ER', 'Eritrea', 'ERN', 9, 2),
  ('SZ', 'Eswatini', 'SZL', 11, 3),
  ('ET', 'Ethiopia', 'ETB', 100, 25),
  ('GA', 'Gabon', 'XAF', 360, 90),
  ('GM', 'Gambia', 'GMD', 45, 10),
  ('GH', 'Ghana', 'GHS', 10, 2),
  ('GN', 'Guinea', 'GNF', 5200, 1300),
  ('GW', 'Guinea-Bissau', 'XOF', 360, 90),
  ('CI', 'Côte d’Ivoire', 'XOF', 360, 90),
  ('KE', 'Kenya', 'KES', 100, 25),
  ('LS', 'Lesotho', 'LSL', 11, 3),
  ('LR', 'Liberia', 'LRD', 115, 30),
  ('LY', 'Libya', 'LYD', 3, 1),
  ('MG', 'Madagascar', 'MGA', 2700, 675),
  ('MW', 'Malawi', 'MWK', 1000, 250),
  ('ML', 'Mali', 'XOF', 360, 90),
  ('MR', 'Mauritania', 'MRU', 24, 6),
  ('MU', 'Mauritius', 'MUR', 28, 7),
  ('MA', 'Morocco', 'MAD', 6, 2),
  ('MZ', 'Mozambique', 'MZN', 38, 10),
  ('NA', 'Namibia', 'NAD', 11, 3),
  ('NE', 'Niger', 'XOF', 360, 90),
  ('NG', 'Nigeria', 'NGN', 500, 100),
  ('RW', 'Rwanda', 'RWF', 1000, 250),
  ('ST', 'São Tomé and Príncipe', 'STN', 13, 3),
  ('SN', 'Senegal', 'XOF', 360, 90),
  ('SC', 'Seychelles', 'SCR', 9, 2),
  ('SL', 'Sierra Leone', 'SLE', 14, 4),
  ('SO', 'Somalia', 'SOS', 340, 85),
  ('ZA', 'South Africa', 'ZAR', 20, 5),
  ('SS', 'South Sudan', 'SSP', 100, 25),
  ('SD', 'Sudan', 'SDG', 360, 90),
  ('TZ', 'Tanzania', 'TZS', 2000, 500),
  ('TG', 'Togo', 'XOF', 360, 90),
  ('TN', 'Tunisia', 'TND', 2, 1),
  ('UG', 'Uganda', 'UGX', 2500, 500),
  ('ZM', 'Zambia', 'ZMW', 16, 4),
  ('ZW', 'Zimbabwe', 'ZWG', 16, 4);
