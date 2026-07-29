create index if not exists waitlist_members_position_score_clear_idx
  on public.waitlist_members (
    (queue_number - priority_points),
    queue_number
  )
  where status = 'active'
    and risk_state in ('CLEAR', 'CLEARED');

create index if not exists waitlist_members_leaderboard_clear_idx
  on public.waitlist_members (
    leaderboard_points desc,
    priority_points desc,
    queue_number asc
  )
  where status = 'active'
    and risk_state in ('CLEAR', 'CLEARED');

create index if not exists waitlist_members_active_count_idx
  on public.waitlist_members (id)
  where status = 'active';

drop trigger if exists reward_policies_sync_international_waitlist_rewards
  on public.reward_policies;
drop function if exists public.sync_international_waitlist_rewards();

create or replace function public.bump_waitlist_reward_policy_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (
    new.currency_code is distinct from old.currency_code
    or new.signup_amount is distinct from old.signup_amount
    or new.referral_amount is distinct from old.referral_amount
    or new.active is distinct from old.active
  )
    and new.version <= old.version then
    new.version := old.version + 1;
  end if;

  return new;
end;
$$;

create trigger reward_policies_bump_waitlist_version
before update of currency_code, signup_amount, referral_amount, active, version
on public.reward_policies
for each row execute function public.bump_waitlist_reward_policy_version();

create or replace function public.refresh_waitlist_rewards_for_country(
  p_country_code text
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  exact_policy public.reward_policies%rowtype;
  resolved_policy public.reward_policies%rowtype;
begin
  if p_country_code is null
    or upper(p_country_code) !~ '^[A-Z]{2}$'
    or upper(p_country_code) = 'ZZ' then
    return;
  end if;

  select policy.*
  into exact_policy
  from public.reward_policies as policy
  where policy.country_code = upper(p_country_code)
    and policy.policy_scope = 'COUNTRY';

  if found then
    if exact_policy.active then
      resolved_policy := exact_policy;
    end if;
  else
    select policy.*
    into resolved_policy
    from public.reward_policies as policy
    where policy.policy_scope = 'INTERNATIONAL_FALLBACK'
      and policy.active = true
    limit 1;
  end if;

  if resolved_policy.country_code is null then
    update public.waitlist_members as member
    set
      reward_currency = null,
      signup_reward_amount = 0,
      referral_reward_amount = 0,
      reward_policy_version = null
    where member.country_code = upper(p_country_code)
      and member.status = 'active'
      and member.verification_status = 'PENDING_LAUNCH_VERIFICATION'
      and member.risk_state <> 'CONFIRMED_FRAUD';

    update public.reward_ledger as ledger
    set
      status = 'void',
      voided_at = coalesce(ledger.voided_at, now()),
      note = 'Reward policy is inactive'
    where ledger.member_id in (
      select member.id
      from public.waitlist_members as member
      where member.country_code = upper(p_country_code)
    )
      and ledger.entry_type in ('signup', 'referral')
      and ledger.status = 'promised'
      and ledger.verification_status = 'PENDING_LAUNCH_VERIFICATION';

    return;
  end if;

  update public.waitlist_members as member
  set
    reward_currency = resolved_policy.currency_code,
    signup_reward_amount = resolved_policy.signup_amount,
    referral_reward_amount = resolved_policy.referral_amount,
    reward_policy_version = resolved_policy.version
  where member.country_code = upper(p_country_code)
    and member.status = 'active'
    and member.verification_status = 'PENDING_LAUNCH_VERIFICATION'
    and member.risk_state <> 'CONFIRMED_FRAUD';

  insert into public.reward_ledger (
    member_id,
    entry_type,
    amount,
    currency_code,
    idempotency_key,
    note
  )
  select
    member.id,
    'signup',
    resolved_policy.signup_amount,
    resolved_policy.currency_code,
    'signup:' || member.id::text,
    'Launch reward estimated at waitlist signup'
  from public.waitlist_members as member
  where member.country_code = upper(p_country_code)
    and member.status = 'active'
    and member.verification_status = 'PENDING_LAUNCH_VERIFICATION'
    and member.risk_state in ('CLEAR', 'CLEARED')
  on conflict (idempotency_key) do update
  set
    amount = excluded.amount,
    currency_code = excluded.currency_code,
    status = 'promised',
    voided_at = null,
    note = excluded.note
  where public.reward_ledger.verification_status =
      'PENDING_LAUNCH_VERIFICATION'
    and (
      public.reward_ledger.status = 'promised'
      or (
        public.reward_ledger.status = 'void'
        and public.reward_ledger.note = 'Reward policy is inactive'
      )
    );

  insert into public.reward_ledger (
    member_id,
    entry_type,
    amount,
    currency_code,
    source_referral_id,
    idempotency_key,
    note
  )
  select
    referrer.id,
    'referral',
    resolved_policy.referral_amount,
    resolved_policy.currency_code,
    referral.id,
    'referral:' || referral.id::text,
    'Referral reward estimated for a qualified waitlist referral'
  from public.referrals as referral
  join public.waitlist_members as referrer
    on referrer.id = referral.referrer_member_id
  join public.waitlist_members as referred
    on referred.id = referral.referred_member_id
  where referrer.country_code = upper(p_country_code)
    and referral.status = 'qualified'
    and referral.verification_status = 'PENDING_LAUNCH_VERIFICATION'
    and referrer.status = 'active'
    and referrer.verification_status = 'PENDING_LAUNCH_VERIFICATION'
    and referrer.risk_state in ('CLEAR', 'CLEARED')
    and referred.status = 'active'
    and referred.verification_status <> 'REJECTED'
    and referred.risk_state in ('CLEAR', 'CLEARED')
  on conflict (idempotency_key) do update
  set
    amount = excluded.amount,
    currency_code = excluded.currency_code,
    status = 'promised',
    voided_at = null,
    note = excluded.note
  where public.reward_ledger.verification_status =
      'PENDING_LAUNCH_VERIFICATION'
    and (
      public.reward_ledger.status = 'promised'
      or (
        public.reward_ledger.status = 'void'
        and public.reward_ledger.note = 'Reward policy is inactive'
      )
    );
end;
$$;

create or replace function public.sync_waitlist_reward_policy_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  country_code text;
  refresh_international boolean := false;
begin
  if tg_op <> 'INSERT' then
    if old.policy_scope = 'INTERNATIONAL_FALLBACK' then
      refresh_international := true;
    elsif tg_op = 'DELETE'
      or new.policy_scope is distinct from old.policy_scope
      or new.country_code is distinct from old.country_code then
      perform public.refresh_waitlist_rewards_for_country(old.country_code);
    end if;
  end if;

  if tg_op <> 'DELETE' then
    if new.policy_scope = 'INTERNATIONAL_FALLBACK' then
      refresh_international := true;
    else
      perform public.refresh_waitlist_rewards_for_country(new.country_code);
    end if;
  end if;

  if refresh_international then
    for country_code in
      select distinct member.country_code
      from public.waitlist_members as member
      where member.status = 'active'
        and member.verification_status = 'PENDING_LAUNCH_VERIFICATION'
        and not exists (
          select 1
          from public.reward_policies as exact_policy
          where exact_policy.country_code = member.country_code
            and exact_policy.policy_scope = 'COUNTRY'
        )
    loop
      perform public.refresh_waitlist_rewards_for_country(country_code);
    end loop;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;

create trigger reward_policies_sync_waitlist_rewards
after insert or update of
  country_code,
  policy_scope,
  currency_code,
  signup_amount,
  referral_amount,
  version,
  active
or delete
on public.reward_policies
for each row execute function public.sync_waitlist_reward_policy_changes();

create or replace function public.recalculate_waitlist_referral_count(
  p_member_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.waitlist_members as member
  set qualified_referral_count = case
    when member.status = 'active'
      and member.risk_state in ('CLEAR', 'CLEARED')
      and member.verification_status <> 'REJECTED' then (
        select count(*)::integer
        from public.referrals as referral
        join public.waitlist_members as referred
          on referred.id = referral.referred_member_id
        where referral.referrer_member_id = p_member_id
          and referral.status = 'qualified'
          and referral.verification_status <> 'REJECTED'
          and referred.status = 'active'
          and referred.verification_status <> 'REJECTED'
          and referred.risk_state in ('CLEAR', 'CLEARED')
      )
    else 0
  end
  where member.id = p_member_id;
end;
$$;

create or replace function public.flag_waitlist_member(
  p_member_id uuid,
  p_rule_code text,
  p_severity integer,
  p_evidence jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  referrer_id uuid;
begin
  insert into public.waitlist_risk_flags as risk_flag (
    member_id,
    rule_code,
    severity,
    evidence
  )
  values (
    p_member_id,
    p_rule_code,
    least(greatest(p_severity, 1), 100),
    coalesce(p_evidence, '{}'::jsonb)
  )
  on conflict (member_id, rule_code) where status = 'OPEN'
  do update
  set
    severity = greatest(risk_flag.severity, excluded.severity),
    evidence = risk_flag.evidence || excluded.evidence;

  update public.waitlist_members as member
  set
    risk_state = 'FLAGGED',
    risk_score = greatest(
      member.risk_score,
      least(greatest(p_severity, 1), 100)
    ),
    risk_reasons = array(
      select distinct item.reason
      from unnest(member.risk_reasons || p_rule_code) as item(reason)
    )
  where member.id = p_member_id
    and member.risk_state <> 'CONFIRMED_FRAUD';

  select member.referred_by_member_id
  into referrer_id
  from public.waitlist_members as member
  where member.id = p_member_id;

  if referrer_id is not null then
    perform public.recalculate_waitlist_referral_count(referrer_id);
  end if;
end;
$$;

create or replace function public.enforce_waitlist_referral_eligibility()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  referrer public.waitlist_members%rowtype;
begin
  select member.*
  into referrer
  from public.waitlist_members as member
  where member.id = new.referrer_member_id;

  if referrer.id is null
    or referrer.status <> 'active'
    or referrer.risk_state = 'CONFIRMED_FRAUD'
    or referrer.verification_status = 'REJECTED' then
    new.status := 'rejected';
    new.rejection_reason := 'ineligible_referrer';
    new.qualified_at := null;
  end if;

  return new;
end;
$$;

create trigger referrals_enforce_waitlist_eligibility
before insert or update of referrer_member_id, status, verification_status
on public.referrals
for each row execute function public.enforce_waitlist_referral_eligibility();

create or replace function public.enforce_waitlist_referral_reward_risk()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  referral_record public.referrals%rowtype;
  referrer public.waitlist_members%rowtype;
  referred public.waitlist_members%rowtype;
begin
  if new.entry_type <> 'referral'
    or new.source_referral_id is null
    or new.verification_status <> 'PENDING_LAUNCH_VERIFICATION' then
    return new;
  end if;

  select referral.*
  into referral_record
  from public.referrals as referral
  where referral.id = new.source_referral_id;

  if referral_record.id is not null then
    select member.*
    into referrer
    from public.waitlist_members as member
    where member.id = referral_record.referrer_member_id;

    select member.*
    into referred
    from public.waitlist_members as member
    where member.id = referral_record.referred_member_id;
  end if;

  if referral_record.id is null
    or referral_record.status <> 'qualified'
    or referral_record.verification_status <> 'PENDING_LAUNCH_VERIFICATION'
    or referrer.status <> 'active'
    or referrer.risk_state not in ('CLEAR', 'CLEARED')
    or referrer.verification_status = 'REJECTED'
    or referred.status <> 'active'
    or referred.risk_state not in ('CLEAR', 'CLEARED')
    or referred.verification_status = 'REJECTED' then
    new.status := 'void';
    new.voided_at := coalesce(new.voided_at, now());
    new.note := 'Held pending waitlist risk review';
  end if;

  return new;
end;
$$;

create or replace function public.sync_waitlist_referral_after_risk_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform public.recalculate_waitlist_referral_count(new.id);

  if new.referred_by_member_id is not null then
    perform public.recalculate_waitlist_referral_count(
      new.referred_by_member_id
    );
  end if;

  if new.risk_state in ('CLEAR', 'CLEARED')
    and new.status = 'active'
    and new.verification_status <> 'REJECTED' then
    update public.reward_ledger as ledger
    set
      status = 'promised',
      voided_at = null,
      note = 'Reward promised for a qualified waitlist referral'
    from public.referrals as referral
    join public.waitlist_members as referrer
      on referrer.id = referral.referrer_member_id
    join public.waitlist_members as referred
      on referred.id = referral.referred_member_id
    where ledger.source_referral_id = referral.id
      and (
        referral.referred_member_id = new.id
        or referral.referrer_member_id = new.id
      )
      and referral.status = 'qualified'
      and referral.verification_status = 'PENDING_LAUNCH_VERIFICATION'
      and referrer.status = 'active'
      and referrer.risk_state in ('CLEAR', 'CLEARED')
      and referrer.verification_status <> 'REJECTED'
      and referred.status = 'active'
      and referred.risk_state in ('CLEAR', 'CLEARED')
      and referred.verification_status <> 'REJECTED'
      and ledger.status = 'void'
      and ledger.verification_status = 'PENDING_LAUNCH_VERIFICATION'
      and ledger.note = 'Held pending waitlist risk review';
  else
    update public.reward_ledger as ledger
    set
      status = 'void',
      voided_at = now(),
      note = 'Held pending waitlist risk review'
    where ledger.source_referral_id in (
      select referral.id
      from public.referrals as referral
      where referral.referred_member_id = new.id
        or referral.referrer_member_id = new.id
    )
      and ledger.status = 'promised'
      and ledger.verification_status = 'PENDING_LAUNCH_VERIFICATION';
  end if;

  return new;
end;
$$;

drop trigger if exists waitlist_members_sync_referral_after_risk_change
  on public.waitlist_members;

create trigger waitlist_members_sync_referral_after_risk_change
after update of risk_state, status, verification_status
on public.waitlist_members
for each row
when (
  old.risk_state is distinct from new.risk_state
  or old.status is distinct from new.status
  or old.verification_status is distinct from new.verification_status
)
execute function public.sync_waitlist_referral_after_risk_change();

create or replace function public.admin_review_waitlist_members(
  p_member_ids uuid[],
  p_decision text,
  p_reviewer text,
  p_notes text default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  affected_count integer := 0;
  reviewed_member_id uuid;
  referrer_id uuid;
begin
  if p_decision not in ('CLEAR', 'CONFIRM_FRAUD') then
    raise exception 'Decision must be CLEAR or CONFIRM_FRAUD';
  end if;

  if coalesce(array_length(p_member_ids, 1), 0) = 0
    or nullif(trim(p_reviewer), '') is null then
    raise exception 'Member IDs and reviewer are required';
  end if;

  perform set_config('app.waitlist_verification_transition', 'allowed', true);

  if p_decision = 'CLEAR' then
    update public.waitlist_members as member
    set
      risk_state = 'CLEARED',
      risk_score = 0,
      risk_reasons = '{}'
    where member.id = any(p_member_ids)
      and member.risk_state = 'FLAGGED';

    get diagnostics affected_count = row_count;

    update public.waitlist_risk_flags as risk_flag
    set
      status = 'DISMISSED',
      reviewed_at = now(),
      reviewed_by = p_reviewer,
      review_notes = p_notes
    where risk_flag.member_id = any(p_member_ids)
      and risk_flag.status = 'OPEN';
  else
    update public.waitlist_members as member
    set
      status = 'blocked',
      risk_state = 'CONFIRMED_FRAUD',
      verification_status = 'REJECTED'
    where member.id = any(p_member_ids);

    get diagnostics affected_count = row_count;

    update public.referrals as referral
    set
      status = 'rejected',
      rejection_reason = 'confirmed_fraud',
      verification_status = 'REJECTED',
      qualified_at = null
    where referral.referred_member_id = any(p_member_ids)
      or referral.referrer_member_id = any(p_member_ids);

    update public.reward_ledger as ledger
    set
      verification_status = 'REJECTED',
      status = 'void',
      voided_at = now()
    where ledger.member_id = any(p_member_ids)
      or ledger.source_referral_id in (
        select referral.id
        from public.referrals as referral
        where referral.referred_member_id = any(p_member_ids)
          or referral.referrer_member_id = any(p_member_ids)
      );

    update public.waitlist_risk_flags as risk_flag
    set
      status = 'CONFIRMED',
      reviewed_at = now(),
      reviewed_by = p_reviewer,
      review_notes = p_notes
    where risk_flag.member_id = any(p_member_ids)
      and risk_flag.status = 'OPEN';
  end if;

  foreach reviewed_member_id in array p_member_ids
  loop
    select member.referred_by_member_id
    into referrer_id
    from public.waitlist_members as member
    where member.id = reviewed_member_id;

    if referrer_id is not null then
      perform public.recalculate_waitlist_referral_count(referrer_id);
    end if;

    perform public.recalculate_waitlist_referral_count(reviewed_member_id);
  end loop;

  insert into public.waitlist_admin_actions (
    action_name,
    actor,
    reason,
    affected_member_ids,
    properties
  )
  values (
    'WAITLIST_RISK_REVIEW',
    p_reviewer,
    coalesce(nullif(trim(p_notes), ''), p_decision),
    p_member_ids,
    jsonb_build_object('decision', p_decision)
  );

  return affected_count;
end;
$$;

update public.waitlist_members
set status = 'blocked'
where risk_state = 'CONFIRMED_FRAUD'
  and status = 'active';

update public.reward_ledger as ledger
set
  status = 'void',
  voided_at = coalesce(ledger.voided_at, now()),
  note = coalesce(ledger.note, 'Voided after confirmed fraud review')
from public.waitlist_members as member
where member.id = ledger.member_id
  and member.risk_state = 'CONFIRMED_FRAUD'
  and ledger.status in ('promised', 'earned');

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
  preferred_username text,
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
  select member.*
  into current_member
  from public.waitlist_members as member
  where member.id = p_member_id
    and member.referral_code = upper(trim(p_referral_code))
    and member.status = 'active';

  if not found then
    return;
  end if;

  select tier.*
  into current_tier
  from public.waitlist_tiers as tier
  where tier.tier_key = current_member.current_tier_key;

  select tier.*
  into next_tier
  from public.waitlist_tiers as tier
  where tier.active = true
    and tier.minimum_referrals > current_member.qualified_referral_count
  order by tier.minimum_referrals asc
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
        and ahead.risk_state in ('CLEAR', 'CLEARED')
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
    current_member.preferred_username,
    current_member.reward_currency,
    current_member.signup_reward_amount,
    current_member.referral_reward_amount,
    case
      when current_member.risk_state in ('CLEAR', 'CLEARED') then
        current_member.signup_reward_amount
        + current_member.referral_reward_amount
          * current_member.qualified_referral_count
      else 0
    end,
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
    case
      when current_member.risk_state not in ('CLEAR', 'CLEARED') then 0
      else (
        select count(*) + 1
        from public.waitlist_members as competitor
        where competitor.status = 'active'
          and competitor.risk_state in ('CLEAR', 'CLEARED')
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
      )
    end;
end;
$$;

revoke all on function public.recalculate_waitlist_referral_count(uuid)
  from public, anon, authenticated;
revoke all on function public.flag_waitlist_member(uuid, text, integer, jsonb)
  from public, anon, authenticated;
revoke all on function public.evaluate_waitlist_signup_risk(uuid)
  from public, anon, authenticated;
revoke all on function public.enforce_waitlist_referral_eligibility()
  from public, anon, authenticated;
revoke all on function public.enforce_waitlist_referral_reward_risk()
  from public, anon, authenticated;
revoke all on function public.sync_waitlist_referral_after_risk_change()
  from public, anon, authenticated;
revoke all on function public.admin_review_waitlist_members(
  uuid[], text, text, text
) from public, anon, authenticated;
revoke all on function public.get_waitlist_status_v2(uuid, text)
  from public, anon, authenticated;
revoke all on function public.bump_waitlist_reward_policy_version()
  from public, anon, authenticated;
revoke all on function public.refresh_waitlist_rewards_for_country(text)
  from public, anon, authenticated;
revoke all on function public.sync_waitlist_reward_policy_changes()
  from public, anon, authenticated;

grant execute on function public.recalculate_waitlist_referral_count(uuid)
  to service_role;
grant execute on function public.flag_waitlist_member(
  uuid, text, integer, jsonb
) to service_role;
grant execute on function public.evaluate_waitlist_signup_risk(uuid)
  to service_role;
grant execute on function public.admin_review_waitlist_members(
  uuid[], text, text, text
) to service_role;
grant execute on function public.get_waitlist_status_v2(uuid, text)
  to service_role;
grant execute on function public.bump_waitlist_reward_policy_version()
  to service_role;
grant execute on function public.refresh_waitlist_rewards_for_country(text)
  to service_role;
grant execute on function public.sync_waitlist_reward_policy_changes()
  to service_role;
