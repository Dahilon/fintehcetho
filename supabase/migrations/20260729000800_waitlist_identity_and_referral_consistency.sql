create or replace function public.join_waitlist_serialized(
  p_phone_e164 text,
  p_phone_hash text,
  p_country_code text,
  p_referral_code_used text default null,
  p_language_code text default null,
  p_acquisition_source text default null,
  p_acquisition_medium text default null,
  p_acquisition_campaign text default null,
  p_acquisition_content text default null,
  p_acquisition_term text default null,
  p_landing_path text default null,
  p_consent_version text default null,
  p_metadata jsonb default '{}'::jsonb,
  p_selected_country_code text default null,
  p_network_country_code text default null,
  p_timezone_name text default null,
  p_initial_referrer text default null,
  p_session_id text default null,
  p_ip_hash text default null,
  p_user_agent_hash text default null,
  p_share_token uuid default null,
  p_referral_channel text default null
)
returns table (
  member_id uuid,
  queue_number bigint,
  people_ahead bigint,
  referral_code text,
  country_code text,
  currency_code text,
  signup_reward bigint,
  referral_reward bigint,
  qualified_referrals integer,
  is_new boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  joined record;
  stored_phone_hash text;
  effective_phone_hash text;
  referrer_id uuid;
begin
  if p_phone_e164 !~ '^\+[1-9][0-9]{6,14}$' then
    raise exception 'Invalid international phone number';
  end if;

  if p_phone_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid private phone identity';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_phone_e164, 1));

  select member.phone_hash
  into stored_phone_hash
  from public.waitlist_members as member
  where member.phone_e164 = p_phone_e164
  for update;

  if stored_phone_hash is null
    and exists (
      select 1
      from public.waitlist_members as member
      where member.phone_hash = p_phone_hash
        and member.phone_e164 <> p_phone_e164
    ) then
    raise exception 'Phone identity mismatch';
  end if;

  effective_phone_hash := coalesce(stored_phone_hash, p_phone_hash);

  select *
  into joined
  from public.join_waitlist_tracked(
    p_phone_e164,
    effective_phone_hash,
    p_country_code,
    p_referral_code_used,
    p_language_code,
    p_acquisition_source,
    p_acquisition_medium,
    p_acquisition_campaign,
    p_acquisition_content,
    p_acquisition_term,
    p_landing_path,
    p_consent_version,
    p_metadata,
    p_selected_country_code,
    p_network_country_code,
    p_timezone_name,
    p_initial_referrer,
    p_session_id,
    p_ip_hash,
    p_user_agent_hash,
    p_share_token,
    p_referral_channel
  );

  if stored_phone_hash is not null
    and stored_phone_hash <> p_phone_hash
    and not exists (
      select 1
      from public.waitlist_members as member
      where member.phone_hash = p_phone_hash
        and member.id <> joined.member_id
    ) then
    update public.waitlist_members as member
    set phone_hash = p_phone_hash
    where member.id = joined.member_id;
  end if;

  if joined.is_new then
    select member.referred_by_member_id
    into referrer_id
    from public.waitlist_members as member
    where member.id = joined.member_id;

    if referrer_id is not null then
      perform public.recalculate_waitlist_referral_count(referrer_id);
    end if;
  end if;

  return query
  select
    joined.member_id::uuid,
    joined.queue_number::bigint,
    joined.people_ahead::bigint,
    joined.referral_code::text,
    joined.country_code::text,
    joined.currency_code::text,
    joined.signup_reward::bigint,
    joined.referral_reward::bigint,
    joined.qualified_referrals::integer,
    joined.is_new::boolean;
end;
$$;

create or replace function public.enforce_waitlist_referral_reward_risk()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  referred_risk_state public.waitlist_risk_state;
begin
  if new.entry_type <> 'referral'
    or new.source_referral_id is null
    or new.verification_status <> 'PENDING_LAUNCH_VERIFICATION' then
    return new;
  end if;

  select referred.risk_state
  into referred_risk_state
  from public.referrals as referral
  join public.waitlist_members as referred
    on referred.id = referral.referred_member_id
  where referral.id = new.source_referral_id;

  if referred_risk_state not in ('CLEAR', 'CLEARED') then
    new.status := 'void';
    new.voided_at := coalesce(new.voided_at, now());
    new.note := 'Held pending waitlist risk review';
  end if;

  return new;
end;
$$;

create trigger reward_ledger_enforce_referral_risk
before insert or update of status, verification_status, source_referral_id
on public.reward_ledger
for each row execute function public.enforce_waitlist_referral_reward_risk();

create or replace function public.sync_waitlist_referral_after_risk_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.referred_by_member_id is null then
    return new;
  end if;

  perform public.recalculate_waitlist_referral_count(
    new.referred_by_member_id
  );

  if new.risk_state in ('CLEAR', 'CLEARED') then
    update public.reward_ledger as ledger
    set
      status = 'promised',
      voided_at = null,
      note = 'Reward promised for a qualified waitlist referral'
    where ledger.source_referral_id in (
      select referral.id
      from public.referrals as referral
      where referral.referred_member_id = new.id
        and referral.status = 'qualified'
        and referral.verification_status = 'PENDING_LAUNCH_VERIFICATION'
    )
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
    )
      and ledger.status = 'promised'
      and ledger.verification_status = 'PENDING_LAUNCH_VERIFICATION';
  end if;

  return new;
end;
$$;

create trigger waitlist_members_sync_referral_after_risk_change
after update of risk_state on public.waitlist_members
for each row
when (old.risk_state is distinct from new.risk_state)
execute function public.sync_waitlist_referral_after_risk_change();

update public.reward_ledger as ledger
set
  status = 'void',
  voided_at = now(),
  note = 'Held pending waitlist risk review'
from public.referrals as referral
join public.waitlist_members as referred
  on referred.id = referral.referred_member_id
where ledger.source_referral_id = referral.id
  and referred.risk_state not in ('CLEAR', 'CLEARED')
  and ledger.status = 'promised'
  and ledger.verification_status = 'PENDING_LAUNCH_VERIFICATION';

do $recalculate$
declare
  referrer_id uuid;
begin
  for referrer_id in
    select distinct referral.referrer_member_id
    from public.referrals as referral
  loop
    perform public.recalculate_waitlist_referral_count(referrer_id);
  end loop;
end;
$recalculate$;

revoke all on function public.join_waitlist_serialized(
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  jsonb,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  uuid,
  text
) from public, anon, authenticated;

revoke all on function public.enforce_waitlist_referral_reward_risk()
  from public, anon, authenticated;
revoke all on function public.sync_waitlist_referral_after_risk_change()
  from public, anon, authenticated;

grant execute on function public.join_waitlist_serialized(
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  jsonb,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  uuid,
  text
) to service_role;
