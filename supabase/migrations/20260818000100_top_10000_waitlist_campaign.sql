create table public.waitlist_reward_campaigns (
  campaign_key text primary key check (
    campaign_key ~ '^[a-z][a-z0-9_-]{2,60}$'
  ),
  campaign_name text not null,
  winner_limit integer not null check (winner_limit > 0),
  points_per_qualified_referral integer not null check (
    points_per_qualified_referral > 0
  ),
  status text not null check (status in ('live', 'frozen', 'finalized')),
  cutoff_at timestamptz,
  finalized_at timestamptz,
  terms_version text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'finalized' or finalized_at is not null)
);

create unique index waitlist_reward_campaigns_single_open_campaign
  on public.waitlist_reward_campaigns ((status in ('live', 'frozen')))
  where status in ('live', 'frozen');

insert into public.waitlist_reward_campaigns (
  campaign_key,
  campaign_name,
  winner_limit,
  points_per_qualified_referral,
  status,
  cutoff_at,
  terms_version
)
values (
  'global-top-10000-v1',
  'Global Top 10,000 Waitlist Rewards',
  10000,
  100,
  'live',
  null,
  'top-10000-v1'
);

create trigger waitlist_reward_campaigns_set_updated_at
before update on public.waitlist_reward_campaigns
for each row execute function public.set_updated_at();

alter table public.waitlist_reward_campaigns enable row level security;
revoke all on table public.waitlist_reward_campaigns from anon, authenticated;
grant all on table public.waitlist_reward_campaigns to service_role;

create or replace function public.apply_waitlist_member_tier()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  matching_tier public.waitlist_tiers%rowtype;
  campaign_points integer;
begin
  select tier.*
  into matching_tier
  from public.waitlist_tiers as tier
  where tier.active = true
    and tier.minimum_referrals <= new.qualified_referral_count
  order by tier.minimum_referrals desc
  limit 1;

  select campaign.points_per_qualified_referral
  into campaign_points
  from public.waitlist_reward_campaigns as campaign
  where campaign.campaign_key = 'global-top-10000-v1';

  if matching_tier.tier_key is null or campaign_points is null then
    raise exception 'Active waitlist tier or reward campaign is not configured';
  end if;

  new.priority_points :=
    new.qualified_referral_count + matching_tier.position_bonus;
  new.leaderboard_points :=
    new.qualified_referral_count * campaign_points;

  if new.current_tier_key is distinct from matching_tier.tier_key then
    new.current_tier_key := matching_tier.tier_key;
    new.tier_updated_at := now();
  end if;

  return new;
end;
$$;

create or replace function public.record_qualified_referral_gamification()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  campaign_points integer;
begin
  if new.status = 'qualified' then
    select campaign.points_per_qualified_referral
    into campaign_points
    from public.waitlist_reward_campaigns as campaign
    where campaign.campaign_key = 'global-top-10000-v1';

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
        'campaign_key', 'global-top-10000-v1',
        'referred_member_id', new.referred_member_id,
        'referral_code_used', new.referral_code_used,
        'leaderboard_points_awarded', campaign_points
      )
    );
  end if;

  return new;
end;
$$;

update public.waitlist_members
set qualified_referral_count = qualified_referral_count;

create view public.waitlist_reward_campaign_standings
with (security_invoker = true)
as
with ranked_members as (
  select
    member.id as member_id,
    row_number() over (
      order by
        member.leaderboard_points desc,
        member.priority_points desc,
        member.queue_number asc
    ) as reward_rank,
    member.leaderboard_points,
    member.qualified_referral_count,
    member.signup_reward_amount
      + member.referral_reward_amount * member.qualified_referral_count
      as estimated_waitlist_bonus,
    member.reward_currency
  from public.waitlist_members as member
  where member.status = 'active'
    and member.risk_state in ('CLEAR', 'CLEARED')
    and member.verification_status <> 'REJECTED'
)
select
  campaign.campaign_key,
  campaign.status as campaign_status,
  campaign.winner_limit,
  campaign.points_per_qualified_referral,
  campaign.cutoff_at,
  ranked.member_id,
  ranked.reward_rank,
  ranked.reward_rank <= campaign.winner_limit
    as provisionally_reward_eligible,
  ranked.leaderboard_points,
  ranked.qualified_referral_count,
  ranked.estimated_waitlist_bonus,
  ranked.reward_currency
from ranked_members as ranked
cross join public.waitlist_reward_campaigns as campaign
where campaign.campaign_key = 'global-top-10000-v1';

revoke all on table public.waitlist_reward_campaign_standings
  from anon, authenticated;
grant select on table public.waitlist_reward_campaign_standings
  to service_role;

revoke all on function public.apply_waitlist_member_tier()
  from public, anon, authenticated;
revoke all on function public.record_qualified_referral_gamification()
  from public, anon, authenticated;
grant execute on function public.apply_waitlist_member_tier()
  to service_role;
grant execute on function public.record_qualified_referral_gamification()
  to service_role;
