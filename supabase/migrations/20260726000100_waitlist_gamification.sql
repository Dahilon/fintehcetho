create table public.waitlist_tiers (
  tier_key text primary key check (tier_key ~ '^[a-z][a-z0-9_]{1,30}$'),
  tier_name text not null unique,
  minimum_referrals integer not null unique check (minimum_referrals >= 0),
  position_bonus integer not null default 0 check (position_bonus >= 0),
  sort_order integer not null unique check (sort_order >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.waitlist_tiers (
  tier_key,
  tier_name,
  minimum_referrals,
  position_bonus,
  sort_order
)
values
  ('founder', 'Founder', 0, 0, 0),
  ('rising', 'Rising', 1, 2, 1),
  ('insider', 'Insider', 3, 5, 2),
  ('priority', 'Priority', 5, 10, 3),
  ('vip', 'VIP', 10, 25, 4);

create trigger waitlist_tiers_set_updated_at
before update on public.waitlist_tiers
for each row execute function public.set_updated_at();

alter table public.waitlist_tiers enable row level security;
revoke all on table public.waitlist_tiers from anon, authenticated;
grant all on table public.waitlist_tiers to service_role;

alter table public.waitlist_members
  add column current_tier_key text not null default 'founder'
    references public.waitlist_tiers(tier_key),
  add column tier_updated_at timestamptz not null default now();

create index waitlist_members_tier_referrals_idx
  on public.waitlist_members (
    current_tier_key,
    qualified_referral_count desc,
    priority_points desc
  );

create table public.waitlist_tier_history (
  id bigint generated always as identity primary key,
  member_id uuid not null references public.waitlist_members(id) on delete cascade,
  tier_key text not null references public.waitlist_tiers(tier_key),
  qualified_referral_count integer not null check (qualified_referral_count >= 0),
  priority_points integer not null,
  reached_at timestamptz not null default now(),
  unique (member_id, tier_key)
);

create index waitlist_tier_history_member_reached_idx
  on public.waitlist_tier_history (member_id, reached_at desc);

create table public.waitlist_gamification_events (
  id bigint generated always as identity primary key,
  member_id uuid not null references public.waitlist_members(id) on delete cascade,
  event_name text not null check (
    event_name in (
      'referral_qualified',
      'tier_unlocked',
      'position_points_changed'
    )
  ),
  referral_id uuid references public.referrals(id) on delete set null,
  tier_key text references public.waitlist_tiers(tier_key),
  points_before integer,
  points_after integer,
  properties jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index waitlist_gamification_events_member_created_idx
  on public.waitlist_gamification_events (member_id, created_at desc);

alter table public.waitlist_tier_history enable row level security;
alter table public.waitlist_gamification_events enable row level security;
revoke all on table public.waitlist_tier_history from anon, authenticated;
revoke all on table public.waitlist_gamification_events from anon, authenticated;
revoke all on sequence public.waitlist_tier_history_id_seq from anon, authenticated;
revoke all on sequence public.waitlist_gamification_events_id_seq from anon, authenticated;
grant all on table public.waitlist_tier_history to service_role;
grant all on table public.waitlist_gamification_events to service_role;
grant usage, select on sequence public.waitlist_tier_history_id_seq to service_role;
grant usage, select on sequence public.waitlist_gamification_events_id_seq to service_role;

create or replace function public.apply_waitlist_member_tier()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  matching_tier public.waitlist_tiers%rowtype;
begin
  select wt.*
  into matching_tier
  from public.waitlist_tiers as wt
  where wt.active = true
    and wt.minimum_referrals <= new.qualified_referral_count
  order by wt.minimum_referrals desc
  limit 1;

  if matching_tier.tier_key is null then
    raise exception 'No active waitlist tier is configured';
  end if;

  new.priority_points :=
    new.qualified_referral_count + matching_tier.position_bonus;

  if new.current_tier_key is distinct from matching_tier.tier_key then
    new.current_tier_key := matching_tier.tier_key;
    new.tier_updated_at := now();
  end if;

  return new;
end;
$$;

create trigger waitlist_members_apply_tier
before insert or update of qualified_referral_count
on public.waitlist_members
for each row execute function public.apply_waitlist_member_tier();

create or replace function public.record_waitlist_tier_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT'
    or old.current_tier_key is distinct from new.current_tier_key then
    insert into public.waitlist_tier_history (
      member_id,
      tier_key,
      qualified_referral_count,
      priority_points,
      reached_at
    )
    values (
      new.id,
      new.current_tier_key,
      new.qualified_referral_count,
      new.priority_points,
      new.tier_updated_at
    )
    on conflict (member_id, tier_key) do nothing;

    insert into public.waitlist_gamification_events (
      member_id,
      event_name,
      tier_key,
      points_before,
      points_after,
      properties
    )
    values (
      new.id,
      'tier_unlocked',
      new.current_tier_key,
      case when tg_op = 'UPDATE' then old.priority_points else null end,
      new.priority_points,
      jsonb_build_object(
        'qualified_referrals', new.qualified_referral_count
      )
    );
  elsif old.priority_points is distinct from new.priority_points then
    insert into public.waitlist_gamification_events (
      member_id,
      event_name,
      tier_key,
      points_before,
      points_after,
      properties
    )
    values (
      new.id,
      'position_points_changed',
      new.current_tier_key,
      old.priority_points,
      new.priority_points,
      jsonb_build_object(
        'qualified_referrals', new.qualified_referral_count
      )
    );
  end if;

  return new;
end;
$$;

create trigger waitlist_members_record_tier_change
after insert or update of qualified_referral_count
on public.waitlist_members
for each row execute function public.record_waitlist_tier_change();

create or replace function public.record_qualified_referral_gamification()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'qualified' then
    insert into public.waitlist_gamification_events (
      member_id,
      event_name,
      referral_id,
      properties
    )
    values (
      new.referrer_member_id,
      'referral_qualified',
      new.id,
      jsonb_build_object(
        'referred_member_id', new.referred_member_id,
        'referral_code_used', new.referral_code_used
      )
    );
  end if;

  return new;
end;
$$;

create trigger referrals_record_gamification
after insert on public.referrals
for each row execute function public.record_qualified_referral_gamification();

update public.waitlist_members
set qualified_referral_count = qualified_referral_count;

create view public.waitlist_referral_leaderboard
with (security_invoker = true)
as
select
  dense_rank() over (
    order by
      wm.qualified_referral_count desc,
      wm.priority_points desc,
      wm.queue_number asc
  ) as leaderboard_rank,
  wm.id as member_id,
  coalesce(
    '@' || wm.preferred_username,
    'Founder #' || wm.queue_number::text
  ) as display_name,
  wm.current_tier_key,
  wt.tier_name,
  wm.qualified_referral_count,
  wm.priority_points,
  wm.reward_currency,
  coalesce(rewards.amount_owed, 0) as amount_owed,
  wm.created_at
from public.waitlist_members as wm
join public.waitlist_tiers as wt
  on wt.tier_key = wm.current_tier_key
left join lateral (
  select sum(rl.amount) filter (
    where rl.status in ('promised', 'earned')
  ) as amount_owed
  from public.reward_ledger as rl
  where rl.member_id = wm.id
) as rewards on true
where wm.status = 'active';

revoke all on table public.waitlist_referral_leaderboard from anon, authenticated;
grant select on table public.waitlist_referral_leaderboard to service_role;

create or replace function public.get_waitlist_status_v2(
  p_member_id uuid,
  p_referral_code text
)
returns table (
  member_id uuid,
  phone_e164 text,
  country_code text,
  people_ahead bigint,
  referral_code text,
  currency_code text,
  signup_reward bigint,
  referral_reward bigint,
  current_reward bigint,
  qualified_referrals integer,
  share_count integer,
  current_tier_key text,
  current_tier_name text,
  next_tier_key text,
  next_tier_name text,
  referrals_to_next_tier integer,
  priority_points integer
)
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  current_member public.waitlist_members%rowtype;
  current_tier public.waitlist_tiers%rowtype;
  next_tier public.waitlist_tiers%rowtype;
  member_score bigint;
begin
  select wm.*
  into current_member
  from public.waitlist_members as wm
  where wm.id = p_member_id
    and wm.referral_code = upper(trim(p_referral_code))
    and wm.status = 'active';

  if not found then
    return;
  end if;

  select wt.*
  into current_tier
  from public.waitlist_tiers as wt
  where wt.tier_key = current_member.current_tier_key;

  select wt.*
  into next_tier
  from public.waitlist_tiers as wt
  where wt.active = true
    and wt.minimum_referrals > current_member.qualified_referral_count
  order by wt.minimum_referrals asc
  limit 1;

  member_score := current_member.queue_number - current_member.priority_points;

  return query
  select
    current_member.id,
    current_member.phone_e164,
    current_member.country_code,
    (
      select count(*)
      from public.waitlist_members as ahead
      where ahead.status = 'active'
        and ahead.id <> current_member.id
        and (
          ahead.queue_number - ahead.priority_points < member_score
          or (
            ahead.queue_number - ahead.priority_points = member_score
            and ahead.queue_number < current_member.queue_number
          )
        )
    ),
    current_member.referral_code,
    current_member.reward_currency,
    current_member.signup_reward_amount,
    current_member.referral_reward_amount,
    coalesce(
      (
        select sum(rl.amount)
        from public.reward_ledger as rl
        where rl.member_id = current_member.id
          and rl.status in ('promised', 'earned', 'paid')
      ),
      0
    )::bigint,
    current_member.qualified_referral_count,
    current_member.share_count,
    current_tier.tier_key,
    current_tier.tier_name,
    next_tier.tier_key,
    next_tier.tier_name,
    case
      when next_tier.tier_key is null then 0
      else next_tier.minimum_referrals - current_member.qualified_referral_count
    end,
    current_member.priority_points;
end;
$$;

revoke all on function public.get_waitlist_status_v2(uuid, text)
  from public, anon, authenticated;

grant execute on function public.get_waitlist_status_v2(uuid, text)
  to service_role;
