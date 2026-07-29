create type public.waitlist_verification_status as enum (
  'PENDING_LAUNCH_VERIFICATION',
  'VERIFIED',
  'REJECTED'
);

create type public.waitlist_risk_state as enum (
  'CLEAR',
  'FLAGGED',
  'CONFIRMED_FRAUD',
  'CLEARED'
);

create type public.waitlist_risk_flag_status as enum (
  'OPEN',
  'CONFIRMED',
  'DISMISSED',
  'PURGED'
);

alter table public.waitlist_members
  add column verification_status public.waitlist_verification_status
    not null default 'PENDING_LAUNCH_VERIFICATION',
  add column risk_state public.waitlist_risk_state not null default 'CLEAR',
  add column risk_score integer not null default 0 check (risk_score between 0 and 100),
  add column risk_reasons text[] not null default '{}',
  add column signup_ip_hash text,
  add column signup_ip_network_hash text,
  add column device_hash text;

alter table public.referrals
  add column verification_status public.waitlist_verification_status
    not null default 'PENDING_LAUNCH_VERIFICATION';

alter table public.reward_ledger
  add column verification_status public.waitlist_verification_status
    not null default 'PENDING_LAUNCH_VERIFICATION',
  add column liability_label text not null default 'Estimated Waitlist Bonus'
    check (liability_label = 'Estimated Waitlist Bonus');

alter table public.waitlist_security_events
  add column device_hash text,
  add column ip_network_hash text;

create index waitlist_members_device_created_idx
  on public.waitlist_members (device_hash, created_at desc)
  where device_hash is not null;

create index waitlist_members_ip_network_created_idx
  on public.waitlist_members (signup_ip_network_hash, created_at desc)
  where signup_ip_network_hash is not null;

create index waitlist_members_risk_created_idx
  on public.waitlist_members (risk_state, created_at desc);

create index waitlist_security_events_device_created_idx
  on public.waitlist_security_events (device_hash, created_at desc)
  where device_hash is not null;

create index waitlist_security_events_ip_network_created_idx
  on public.waitlist_security_events (ip_network_hash, created_at desc)
  where ip_network_hash is not null;

create table public.waitlist_risk_flags (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.waitlist_members(id) on delete cascade,
  rule_code text not null check (
    rule_code in (
      'RELATED_IP_BURST',
      'IMPOSSIBLY_FAST_REFERRAL_CHAIN',
      'SHARED_DEVICE_MULTIPLE_NUMBERS'
    )
  ),
  severity integer not null check (severity between 1 and 100),
  status public.waitlist_risk_flag_status not null default 'OPEN',
  evidence jsonb not null default '{}'::jsonb,
  detected_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by text,
  review_notes text
);

create unique index waitlist_risk_flags_open_rule_unique
  on public.waitlist_risk_flags (member_id, rule_code)
  where status = 'OPEN';

create index waitlist_risk_flags_status_detected_idx
  on public.waitlist_risk_flags (status, detected_at desc);

create table public.waitlist_admin_actions (
  id uuid primary key default gen_random_uuid(),
  action_name text not null,
  actor text not null,
  reason text not null,
  affected_member_ids uuid[] not null default '{}',
  properties jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.waitlist_risk_flags enable row level security;
alter table public.waitlist_admin_actions enable row level security;
revoke all on table public.waitlist_risk_flags from anon, authenticated;
revoke all on table public.waitlist_admin_actions from anon, authenticated;
grant all on table public.waitlist_risk_flags to service_role;
grant all on table public.waitlist_admin_actions to service_role;

create or replace function public.protect_waitlist_verification_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT'
    and new.verification_status <> 'PENDING_LAUNCH_VERIFICATION' then
    raise exception 'New waitlist records must start pending launch verification';
  end if;

  if tg_op = 'UPDATE'
    and old.verification_status is distinct from new.verification_status
    and coalesce(
      current_setting('app.waitlist_verification_transition', true),
      ''
    ) <> 'allowed' then
    raise exception 'Verification status can only be changed by an admin review function';
  end if;

  return new;
end;
$$;

create trigger waitlist_members_protect_verification_status
before insert or update of verification_status on public.waitlist_members
for each row execute function public.protect_waitlist_verification_status();

create trigger referrals_protect_verification_status
before insert or update of verification_status on public.referrals
for each row execute function public.protect_waitlist_verification_status();

create trigger reward_ledger_protect_verification_status
before insert or update of verification_status on public.reward_ledger
for each row execute function public.protect_waitlist_verification_status();

create or replace function public.capture_waitlist_signup_security_metadata()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.signup_ip_hash := nullif(new.metadata ->> 'ip_hash', '');
  new.signup_ip_network_hash := nullif(new.metadata ->> 'ip_network_hash', '');
  new.device_hash := nullif(new.metadata ->> 'device_hash', '');
  return new;
end;
$$;

create trigger waitlist_members_capture_signup_security_metadata
before insert on public.waitlist_members
for each row execute function public.capture_waitlist_signup_security_metadata();

create or replace function public.recalculate_waitlist_referral_count(
  p_member_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.waitlist_members as wm
  set qualified_referral_count = (
    select count(*)::integer
    from public.referrals as r
    join public.waitlist_members as referred
      on referred.id = r.referred_member_id
    where r.referrer_member_id = p_member_id
      and r.status = 'qualified'
      and r.verification_status <> 'REJECTED'
      and referred.risk_state in ('CLEAR', 'CLEARED')
  )
  where wm.id = p_member_id;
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
  if not exists (
    select 1
    from public.waitlist_risk_flags as rf
    where rf.member_id = p_member_id
      and rf.rule_code = p_rule_code
      and rf.status = 'OPEN'
  ) then
    insert into public.waitlist_risk_flags (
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
    );
  end if;

  update public.waitlist_members as wm
  set
    risk_state = 'FLAGGED',
    risk_score = greatest(wm.risk_score, least(greatest(p_severity, 1), 100)),
    risk_reasons = array(
      select distinct item.reason
      from unnest(wm.risk_reasons || p_rule_code) as item(reason)
    )
  where wm.id = p_member_id
    and wm.risk_state <> 'CONFIRMED_FRAUD';

  select wm.referred_by_member_id
  into referrer_id
  from public.waitlist_members as wm
  where wm.id = p_member_id;

  if referrer_id is not null then
    perform public.recalculate_waitlist_referral_count(referrer_id);
  end if;
end;
$$;

create or replace function public.evaluate_waitlist_signup_risk(
  p_member_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_member public.waitlist_members%rowtype;
  related_member_id uuid;
  chain_member_ids uuid[];
begin
  select wm.*
  into current_member
  from public.waitlist_members as wm
  where wm.id = p_member_id;

  if not found then
    return;
  end if;

  if current_member.signup_ip_network_hash is not null
    and (
      select count(*)
      from public.waitlist_members as wm
      where wm.signup_ip_network_hash = current_member.signup_ip_network_hash
        and wm.created_at between
          current_member.created_at - interval '5 seconds'
          and current_member.created_at
    ) > 5 then
    for related_member_id in
      select wm.id
      from public.waitlist_members as wm
      where wm.signup_ip_network_hash = current_member.signup_ip_network_hash
        and wm.created_at between
          current_member.created_at - interval '5 seconds'
          and current_member.created_at
    loop
      perform public.flag_waitlist_member(
        related_member_id,
        'RELATED_IP_BURST',
        85,
        jsonb_build_object(
          'window_seconds', 5,
          'network_hash', current_member.signup_ip_network_hash
        )
      );
    end loop;
  end if;

  if current_member.device_hash is not null
    and (
      select count(distinct wm.phone_hash)
      from public.waitlist_members as wm
      where wm.device_hash = current_member.device_hash
    ) > 1 then
    for related_member_id in
      select wm.id
      from public.waitlist_members as wm
      where wm.device_hash = current_member.device_hash
    loop
      perform public.flag_waitlist_member(
        related_member_id,
        'SHARED_DEVICE_MULTIPLE_NUMBERS',
        70,
        jsonb_build_object('device_hash', current_member.device_hash)
      );
    end loop;
  end if;

  select array[a.id, b.id, c.id, d.id]
  into chain_member_ids
  from public.waitlist_members as d
  join public.waitlist_members as c on c.id = d.referred_by_member_id
  join public.waitlist_members as b on b.id = c.referred_by_member_id
  join public.waitlist_members as a on a.id = b.referred_by_member_id
  where d.id = p_member_id
    and d.created_at - c.created_at between interval '0 seconds' and interval '30 seconds'
    and c.created_at - b.created_at between interval '0 seconds' and interval '30 seconds'
    and b.created_at - a.created_at between interval '0 seconds' and interval '30 seconds';

  if chain_member_ids is not null then
    foreach related_member_id in array chain_member_ids
    loop
      perform public.flag_waitlist_member(
        related_member_id,
        'IMPOSSIBLY_FAST_REFERRAL_CHAIN',
        95,
        jsonb_build_object(
          'maximum_seconds_per_signup', 30,
          'chain_member_ids', chain_member_ids
        )
      );
    end loop;
  end if;
end;
$$;

create or replace function public.evaluate_waitlist_signup_after_attribution()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.created_at >= now() - interval '1 minute' then
    perform public.evaluate_waitlist_signup_risk(new.id);
  end if;
  return new;
end;
$$;

create trigger waitlist_members_evaluate_signup_after_attribution
after update of selected_country_code, network_country_code, last_seen_at
on public.waitlist_members
for each row
when (old.last_seen_at is distinct from new.last_seen_at)
execute function public.evaluate_waitlist_signup_after_attribution();

drop function public.check_waitlist_signup_rate_limit(text, text, text, text);

create function public.check_waitlist_signup_rate_limit(
  p_phone_hash text,
  p_ip_hash text default null,
  p_user_agent_hash text default null,
  p_session_hash text default null,
  p_device_hash text default null,
  p_ip_network_hash text default null
)
returns table (
  allowed boolean,
  reason text,
  retry_after_seconds integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  lock_key text;
  hourly_ip_attempts integer := 0;
  session_attempts integer := 0;
  device_attempts integer := 0;
  phone_attempts integer := 0;
  recent_challenge_failures integer := 0;
  block_reason text;
  retry_seconds integer := 0;
begin
  lock_key := coalesce(p_ip_hash, p_device_hash, p_session_hash, p_phone_hash);
  perform pg_advisory_xact_lock(hashtextextended(lock_key, 0));

  if p_ip_hash is not null then
    select
      count(*) filter (where se.event_name = 'signup_attempt'),
      count(*) filter (
        where se.event_name in ('turnstile_failed', 'honeypot_triggered')
          and se.created_at >= now() - interval '10 minutes'
      )
    into hourly_ip_attempts, recent_challenge_failures
    from public.waitlist_security_events as se
    where se.ip_hash = p_ip_hash
      and se.created_at >= now() - interval '1 hour';
  end if;

  if p_session_hash is not null then
    select count(*)
    into session_attempts
    from public.waitlist_security_events as se
    where se.session_hash = p_session_hash
      and se.event_name = 'signup_attempt'
      and se.created_at >= now() - interval '1 hour';
  end if;

  if p_device_hash is not null then
    select count(*)
    into device_attempts
    from public.waitlist_security_events as se
    where se.device_hash = p_device_hash
      and se.event_name = 'signup_attempt'
      and se.created_at >= now() - interval '1 hour';
  end if;

  select count(*)
  into phone_attempts
  from public.waitlist_security_events as se
  where se.phone_hash = p_phone_hash
    and se.event_name = 'signup_attempt'
    and se.created_at >= now() - interval '1 day';

  if recent_challenge_failures >= 5 then
    block_reason := 'too_many_failed_challenges';
    retry_seconds := 3600;
  elsif hourly_ip_attempts >= 5 then
    block_reason := 'ip_hourly_signup_limit';
    retry_seconds := 3600;
  elsif session_attempts >= 5 then
    block_reason := 'session_hourly_signup_limit';
    retry_seconds := 3600;
  elsif device_attempts >= 5 then
    block_reason := 'device_hourly_signup_limit';
    retry_seconds := 3600;
  elsif phone_attempts >= 5 then
    block_reason := 'phone_daily_attempt_limit';
    retry_seconds := 86400;
  end if;

  insert into public.waitlist_security_events (
    event_name,
    phone_hash,
    ip_hash,
    ip_network_hash,
    user_agent_hash,
    session_hash,
    device_hash,
    reason
  )
  values (
    case when block_reason is null then 'signup_attempt' else 'signup_rate_limited' end,
    p_phone_hash,
    p_ip_hash,
    p_ip_network_hash,
    p_user_agent_hash,
    p_session_hash,
    p_device_hash,
    block_reason
  );

  return query
  select block_reason is null, block_reason, retry_seconds;
end;
$$;

drop function public.record_waitlist_security_event(
  text, uuid, text, text, text, text, text, jsonb
);

create function public.record_waitlist_security_event(
  p_event_name text,
  p_member_id uuid default null,
  p_phone_hash text default null,
  p_ip_hash text default null,
  p_user_agent_hash text default null,
  p_session_hash text default null,
  p_device_hash text default null,
  p_ip_network_hash text default null,
  p_reason text default null,
  p_properties jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_event_name not in (
    'turnstile_passed',
    'turnstile_failed',
    'honeypot_triggered',
    'form_too_fast',
    'suspicious_phone',
    'phone_validation_failed',
    'signup_completed',
    'share_destination_opened',
    'share_rate_limited',
    'anomaly_detected'
  ) then
    raise exception 'Unsupported security event';
  end if;

  insert into public.waitlist_security_events (
    event_name,
    member_id,
    phone_hash,
    ip_hash,
    ip_network_hash,
    user_agent_hash,
    session_hash,
    device_hash,
    reason,
    properties
  )
  values (
    p_event_name,
    p_member_id,
    p_phone_hash,
    p_ip_hash,
    p_ip_network_hash,
    p_user_agent_hash,
    p_session_hash,
    p_device_hash,
    p_reason,
    coalesce(p_properties, '{}'::jsonb)
  );
end;
$$;

drop view public.waitlist_reward_balances;

create view public.waitlist_reward_balances
with (security_invoker = true)
as
select
  rl.member_id,
  rl.currency_code,
  sum(rl.amount) filter (
    where rl.status = 'promised'
      and rl.verification_status = 'PENDING_LAUNCH_VERIFICATION'
      and wm.risk_state in ('CLEAR', 'CLEARED')
  ) as estimated_waitlist_bonus,
  sum(rl.amount) filter (
    where rl.verification_status = 'VERIFIED'
      and rl.status in ('promised', 'earned')
  ) as verified_bonus,
  sum(rl.amount) filter (where rl.status = 'paid') as amount_paid,
  sum(rl.amount) filter (where rl.status = 'void') as amount_voided
from public.reward_ledger as rl
join public.waitlist_members as wm on wm.id = rl.member_id
group by rl.member_id, rl.currency_code;

drop view public.waitlist_referral_leaderboard;

create view public.waitlist_referral_leaderboard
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
  coalesce('@' || wm.preferred_username, 'Founder #' || wm.queue_number::text)
    as display_name,
  wm.current_tier_key,
  wt.tier_name,
  wm.qualified_referral_count,
  wm.priority_points,
  wm.reward_currency,
  (
    wm.signup_reward_amount
    + wm.referral_reward_amount * wm.qualified_referral_count
  ) as estimated_waitlist_bonus,
  wm.created_at,
  wm.leaderboard_points,
  wm.verification_status
from public.waitlist_members as wm
join public.waitlist_tiers as wt on wt.tier_key = wm.current_tier_key
where wm.status = 'active'
  and wm.risk_state in ('CLEAR', 'CLEARED');

drop view public.waitlist_member_overview;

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
  case
    when wm.risk_state in ('CLEAR', 'CLEARED') then
      wm.signup_reward_amount
      + wm.referral_reward_amount * wm.qualified_referral_count
    else 0
  end as estimated_waitlist_bonus,
  coalesce(rewards.amount_paid, 0) as amount_paid,
  coalesce(shares.converted_share_count, 0) as converted_share_count,
  wm.acquisition_source,
  wm.acquisition_medium,
  wm.acquisition_campaign,
  wm.timezone_name,
  wm.status,
  wm.verification_status,
  wm.risk_state,
  wm.risk_score,
  wm.risk_reasons,
  wm.created_at,
  wm.last_seen_at
from public.waitlist_members as wm
left join lateral (
  select sum(rl.amount) filter (where rl.status = 'paid') as amount_paid
  from public.reward_ledger as rl
  where rl.member_id = wm.id
) as rewards on true
left join lateral (
  select count(*) as converted_share_count
  from public.share_events as se
  where se.member_id = wm.id
    and se.converted_referral_id is not null
) as shares on true;

drop view public.waitlist_country_performance;

create view public.waitlist_country_performance
with (security_invoker = true)
as
select
  wm.country_code,
  wm.reward_currency,
  count(*) as member_count,
  count(*) filter (where wm.referred_by_member_id is not null)
    as referred_member_count,
  sum(wm.qualified_referral_count) as qualified_referral_count,
  sum(wm.share_count) as share_count,
  sum(wm.signup_reward_amount) filter (
    where wm.risk_state in ('CLEAR', 'CLEARED')
  ) as estimated_signup_bonuses,
  sum(wm.referral_reward_amount * wm.qualified_referral_count) filter (
    where wm.risk_state in ('CLEAR', 'CLEARED')
  ) as estimated_referral_bonuses,
  count(*) filter (where wm.risk_state = 'FLAGGED') as flagged_member_count,
  min(wm.created_at) as first_signup_at,
  max(wm.created_at) as latest_signup_at
from public.waitlist_members as wm
where wm.status = 'active'
group by wm.country_code, wm.reward_currency;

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

revoke all on function public.get_waitlist_status_v2(uuid, text)
  from public, anon, authenticated;
grant execute on function public.get_waitlist_status_v2(uuid, text)
  to service_role;

create or replace view public.waitlist_risk_review_queue
with (security_invoker = true)
as
select
  rf.id as flag_id,
  rf.member_id,
  wm.phone_e164,
  wm.country_code,
  wm.referral_code,
  wm.risk_state,
  wm.risk_score,
  wm.verification_status,
  rf.rule_code,
  rf.severity,
  rf.status as flag_status,
  rf.evidence,
  rf.detected_at,
  wm.created_at
from public.waitlist_risk_flags as rf
join public.waitlist_members as wm on wm.id = rf.member_id
where rf.status = 'OPEN';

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
  affected_count integer;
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
    update public.waitlist_members
    set
      risk_state = 'CLEARED',
      risk_score = 0,
      risk_reasons = '{}'
    where id = any(p_member_ids)
      and risk_state = 'FLAGGED';

    update public.waitlist_risk_flags
    set
      status = 'DISMISSED',
      reviewed_at = now(),
      reviewed_by = p_reviewer,
      review_notes = p_notes
    where member_id = any(p_member_ids)
      and status = 'OPEN';
  else
    update public.waitlist_members
    set
      risk_state = 'CONFIRMED_FRAUD',
      verification_status = 'REJECTED'
    where id = any(p_member_ids);

    update public.referrals
    set verification_status = 'REJECTED'
    where referred_member_id = any(p_member_ids);

    update public.reward_ledger
    set
      verification_status = 'REJECTED',
      status = 'void',
      voided_at = now()
    where member_id = any(p_member_ids)
      or source_referral_id in (
        select r.id
        from public.referrals as r
        where r.referred_member_id = any(p_member_ids)
      );

    update public.waitlist_risk_flags
    set
      status = 'CONFIRMED',
      reviewed_at = now(),
      reviewed_by = p_reviewer,
      review_notes = p_notes
    where member_id = any(p_member_ids)
      and status = 'OPEN';
  end if;

  get diagnostics affected_count = row_count;

  foreach reviewed_member_id in array p_member_ids
  loop
    select wm.referred_by_member_id
    into referrer_id
    from public.waitlist_members as wm
    where wm.id = reviewed_member_id;

    if referrer_id is not null then
      perform public.recalculate_waitlist_referral_count(referrer_id);
    end if;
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

create or replace function public.admin_purge_confirmed_waitlist_members(
  p_member_ids uuid[],
  p_actor text,
  p_reason text,
  p_execute boolean default false
)
returns table (
  candidate_count integer,
  deleted_count integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  candidates uuid[];
  candidate_total integer;
  deleted_total integer := 0;
begin
  if nullif(trim(p_actor), '') is null
    or nullif(trim(p_reason), '') is null then
    raise exception 'Actor and reason are required';
  end if;

  select coalesce(array_agg(wm.id), '{}'), count(*)::integer
  into candidates, candidate_total
  from public.waitlist_members as wm
  where wm.id = any(p_member_ids)
    and wm.risk_state = 'CONFIRMED_FRAUD'
    and wm.verification_status = 'REJECTED';

  if p_execute and candidate_total > 0 then
    insert into public.waitlist_admin_actions (
      action_name,
      actor,
      reason,
      affected_member_ids,
      properties
    )
    values (
      'WAITLIST_CONFIRMED_FRAUD_PURGE',
      p_actor,
      p_reason,
      candidates,
      jsonb_build_object('candidate_count', candidate_total)
    );

    delete from public.waitlist_members
    where id = any(candidates);

    get diagnostics deleted_total = row_count;
  end if;

  return query select candidate_total, deleted_total;
end;
$$;

revoke all on function public.check_waitlist_signup_rate_limit(
  text, text, text, text, text, text
) from public, anon, authenticated;
revoke all on function public.record_waitlist_security_event(
  text, uuid, text, text, text, text, text, text, text, jsonb
) from public, anon, authenticated;
revoke all on function public.admin_review_waitlist_members(
  uuid[], text, text, text
) from public, anon, authenticated;
revoke all on function public.admin_purge_confirmed_waitlist_members(
  uuid[], text, text, boolean
) from public, anon, authenticated;
revoke all on table public.waitlist_reward_balances from anon, authenticated;
revoke all on table public.waitlist_referral_leaderboard from anon, authenticated;
revoke all on table public.waitlist_risk_review_queue from anon, authenticated;
revoke all on table public.waitlist_member_overview from anon, authenticated;
revoke all on table public.waitlist_country_performance from anon, authenticated;

grant execute on function public.check_waitlist_signup_rate_limit(
  text, text, text, text, text, text
) to service_role;
grant execute on function public.record_waitlist_security_event(
  text, uuid, text, text, text, text, text, text, text, jsonb
) to service_role;
grant execute on function public.admin_review_waitlist_members(
  uuid[], text, text, text
) to service_role;
grant execute on function public.admin_purge_confirmed_waitlist_members(
  uuid[], text, text, boolean
) to service_role;
grant select on table public.waitlist_reward_balances to service_role;
grant select on table public.waitlist_referral_leaderboard to service_role;
grant select on table public.waitlist_risk_review_queue to service_role;
grant select on table public.waitlist_member_overview to service_role;
grant select on table public.waitlist_country_performance to service_role;
