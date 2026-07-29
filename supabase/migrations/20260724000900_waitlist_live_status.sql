create or replace function public.get_waitlist_status(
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
  share_count integer
)
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  current_member public.waitlist_members%rowtype;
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
    current_member.share_count;
end;
$$;

revoke all on function public.get_waitlist_status(uuid, text)
  from public, anon, authenticated;

grant execute on function public.get_waitlist_status(uuid, text)
  to service_role;
