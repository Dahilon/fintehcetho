create view public.waitlist_member_overview
with (security_invoker = true)
as
select
  wm.id,
  wm.queue_number,
  wm.phone_e164,
  wm.country_code as phone_country_code,
  wm.selected_country_code,
  wm.network_country_code,
  wm.referral_code,
  wm.referred_by_member_id,
  wm.preferred_username,
  wm.reward_currency,
  wm.signup_reward_amount,
  wm.referral_reward_amount,
  wm.qualified_referral_count,
  wm.share_count,
  wm.priority_points,
  coalesce(rewards.amount_owed, 0) as amount_owed,
  coalesce(rewards.amount_paid, 0) as amount_paid,
  coalesce(shares.converted_share_count, 0) as converted_share_count,
  wm.acquisition_source,
  wm.acquisition_medium,
  wm.acquisition_campaign,
  wm.timezone_name,
  wm.status,
  wm.created_at,
  wm.last_seen_at
from public.waitlist_members as wm
left join lateral (
  select
    sum(rl.amount) filter (where rl.status in ('promised', 'earned')) as amount_owed,
    sum(rl.amount) filter (where rl.status = 'paid') as amount_paid
  from public.reward_ledger as rl
  where rl.member_id = wm.id
) as rewards on true
left join lateral (
  select count(*) as converted_share_count
  from public.share_events as se
  where se.member_id = wm.id
    and se.converted_referral_id is not null
) as shares on true;

create view public.waitlist_country_performance
with (security_invoker = true)
as
select
  wm.country_code,
  wm.reward_currency,
  count(*) as member_count,
  count(*) filter (where wm.referred_by_member_id is not null) as referred_member_count,
  sum(wm.qualified_referral_count) as qualified_referral_count,
  sum(wm.share_count) as share_count,
  sum(wm.signup_reward_amount) as signup_rewards_promised,
  sum(wm.referral_reward_amount * wm.qualified_referral_count) as referral_rewards_promised,
  min(wm.created_at) as first_signup_at,
  max(wm.created_at) as latest_signup_at
from public.waitlist_members as wm
where wm.status = 'active'
group by wm.country_code, wm.reward_currency;

create view public.waitlist_share_channel_performance
with (security_invoker = true)
as
select
  se.channel,
  count(*) as share_action_count,
  count(distinct se.member_id) as unique_sharer_count,
  count(*) filter (where se.converted_referral_id is not null) as converted_share_count,
  case
    when count(*) = 0 then 0
    else round(
      count(*) filter (where se.converted_referral_id is not null)::numeric
      / count(*)::numeric * 100,
      2
    )
  end as conversion_rate_percent,
  min(se.created_at) as first_share_at,
  max(se.created_at) as latest_share_at
from public.share_events as se
group by se.channel;

revoke all on table public.waitlist_member_overview from anon, authenticated;
revoke all on table public.waitlist_country_performance from anon, authenticated;
revoke all on table public.waitlist_share_channel_performance from anon, authenticated;

grant select on table public.waitlist_member_overview to service_role;
grant select on table public.waitlist_country_performance to service_role;
grant select on table public.waitlist_share_channel_performance to service_role;
