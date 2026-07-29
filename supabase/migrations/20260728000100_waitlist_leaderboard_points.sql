alter table public.waitlist_members
  add column leaderboard_points integer not null default 0
    check (leaderboard_points >= 0);

create index waitlist_members_leaderboard_points_idx
  on public.waitlist_members (
    leaderboard_points desc,
    priority_points desc,
    queue_number asc
  )
  where status = 'active';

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
  new.leaderboard_points := new.qualified_referral_count * 100;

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
        'referral_code_used', new.referral_code_used,
        'leaderboard_points_awarded', 100
      )
    );
  end if;

  return new;
end;
$$;

update public.waitlist_members
set qualified_referral_count = qualified_referral_count;

create or replace view public.waitlist_referral_leaderboard
with (security_invoker = true)
as
select
  dense_rank() over (
    order by
      wm.leaderboard_points desc,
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
  wm.created_at,
  wm.leaderboard_points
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

drop function public.get_waitlist_status_v2(uuid, text);

create function public.get_waitlist_status_v2(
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
  priority_points integer,
  leaderboard_points integer,
  leaderboard_rank bigint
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
    current_member.priority_points,
    current_member.leaderboard_points,
    (
      select count(*) + 1
      from public.waitlist_members as competitor
      where competitor.status = 'active'
        and competitor.id <> current_member.id
        and (
          competitor.leaderboard_points > current_member.leaderboard_points
          or (
            competitor.leaderboard_points = current_member.leaderboard_points
            and competitor.priority_points > current_member.priority_points
          )
          or (
            competitor.leaderboard_points = current_member.leaderboard_points
            and competitor.priority_points = current_member.priority_points
            and competitor.queue_number < current_member.queue_number
          )
        )
    );
end;
$$;

revoke all on function public.get_waitlist_status_v2(uuid, text)
  from public, anon, authenticated;

grant execute on function public.get_waitlist_status_v2(uuid, text)
  to service_role;
