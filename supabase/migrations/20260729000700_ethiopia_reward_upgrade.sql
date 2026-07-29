do $migration$
declare
  upgraded_policy public.reward_policies%rowtype;
begin
  update public.reward_policies
  set
    signup_amount = 120,
    referral_amount = 30,
    version = version + 1
  where country_code = 'ET'
    and policy_scope = 'COUNTRY'
  returning * into upgraded_policy;

  if not found then
    raise exception 'The Ethiopia reward policy is missing';
  end if;

  update public.waitlist_members
  set
    reward_currency = upgraded_policy.currency_code,
    signup_reward_amount = upgraded_policy.signup_amount,
    referral_reward_amount = upgraded_policy.referral_amount,
    reward_policy_version = upgraded_policy.version
  where country_code = upgraded_policy.country_code
    and status = 'active'
    and verification_status = 'PENDING_LAUNCH_VERIFICATION'
    and risk_state <> 'CONFIRMED_FRAUD';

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
    upgraded_policy.signup_amount,
    upgraded_policy.currency_code,
    'signup:' || member.id::text,
    'Ethiopia launch reward estimated at waitlist signup'
  from public.waitlist_members as member
  where member.country_code = upgraded_policy.country_code
    and member.status = 'active'
    and member.verification_status = 'PENDING_LAUNCH_VERIFICATION'
    and member.risk_state <> 'CONFIRMED_FRAUD'
  on conflict (idempotency_key) do update
  set
    amount = excluded.amount,
    currency_code = excluded.currency_code,
    note = excluded.note
  where public.reward_ledger.status = 'promised'
    and public.reward_ledger.verification_status = 'PENDING_LAUNCH_VERIFICATION';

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
    upgraded_policy.referral_amount,
    upgraded_policy.currency_code,
    referral.id,
    'referral:' || referral.id::text,
    'Ethiopia referral reward estimated for a qualified waitlist referral'
  from public.referrals as referral
  join public.waitlist_members as referrer
    on referrer.id = referral.referrer_member_id
  where referrer.country_code = upgraded_policy.country_code
    and referrer.status = 'active'
    and referrer.verification_status = 'PENDING_LAUNCH_VERIFICATION'
    and referrer.risk_state <> 'CONFIRMED_FRAUD'
    and referral.status = 'qualified'
    and referral.verification_status = 'PENDING_LAUNCH_VERIFICATION'
  on conflict (idempotency_key) do update
  set
    amount = excluded.amount,
    currency_code = excluded.currency_code,
    note = excluded.note
  where public.reward_ledger.status = 'promised'
    and public.reward_ledger.verification_status = 'PENDING_LAUNCH_VERIFICATION';
end;
$migration$;
