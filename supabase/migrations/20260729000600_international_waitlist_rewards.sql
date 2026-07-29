alter table public.reward_policies
  add column policy_scope text not null default 'COUNTRY'
    check (policy_scope in ('COUNTRY', 'INTERNATIONAL_FALLBACK'));

alter table public.reward_policies
  add constraint reward_policies_scope_country_check
  check (
    (
      policy_scope = 'COUNTRY'
      and country_code <> 'ZZ'
    )
    or (
      policy_scope = 'INTERNATIONAL_FALLBACK'
      and country_code = 'ZZ'
    )
  );

create unique index reward_policies_active_international_fallback_unique
  on public.reward_policies (policy_scope)
  where policy_scope = 'INTERNATIONAL_FALLBACK'
    and active = true;

insert into public.reward_policies (
  country_code,
  country_name,
  currency_code,
  signup_amount,
  referral_amount,
  version,
  active,
  policy_scope
)
values (
  'ZZ',
  'International (outside Africa)',
  'USD',
  5,
  5,
  1,
  true,
  'INTERNATIONAL_FALLBACK'
);

create or replace function public.apply_waitlist_reward_policy()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  exact_policy public.reward_policies%rowtype;
  resolved_policy public.reward_policies%rowtype;
begin
  select rp.*
  into exact_policy
  from public.reward_policies as rp
  where rp.country_code = upper(new.country_code)
    and rp.policy_scope = 'COUNTRY';

  if found then
    if exact_policy.active then
      resolved_policy := exact_policy;
    else
      new.reward_currency := null;
      new.signup_reward_amount := 0;
      new.referral_reward_amount := 0;
      new.reward_policy_version := null;
      return new;
    end if;
  else
    select rp.*
    into resolved_policy
    from public.reward_policies as rp
    where rp.policy_scope = 'INTERNATIONAL_FALLBACK'
      and rp.active = true
    limit 1;
  end if;

  if resolved_policy.country_code is not null then
    new.reward_currency := resolved_policy.currency_code;
    new.signup_reward_amount := resolved_policy.signup_amount;
    new.referral_reward_amount := resolved_policy.referral_amount;
    new.reward_policy_version := resolved_policy.version;
  end if;

  return new;
end;
$$;

create trigger waitlist_members_apply_reward_policy
before insert on public.waitlist_members
for each row execute function public.apply_waitlist_reward_policy();

update public.waitlist_members as wm
set
  reward_currency = fallback.currency_code,
  signup_reward_amount = fallback.signup_amount,
  referral_reward_amount = fallback.referral_amount,
  reward_policy_version = fallback.version
from public.reward_policies as fallback
where fallback.policy_scope = 'INTERNATIONAL_FALLBACK'
  and fallback.active = true
  and wm.status = 'active'
  and wm.verification_status = 'PENDING_LAUNCH_VERIFICATION'
  and wm.risk_state <> 'CONFIRMED_FRAUD'
  and not exists (
    select 1
    from public.reward_policies as exact_policy
    where exact_policy.country_code = wm.country_code
      and exact_policy.policy_scope = 'COUNTRY'
  );

insert into public.reward_ledger (
  member_id,
  entry_type,
  amount,
  currency_code,
  idempotency_key,
  note
)
select
  wm.id,
  'signup',
  fallback.signup_amount,
  fallback.currency_code,
  'signup:' || wm.id::text,
  'International launch reward estimated at waitlist signup'
from public.waitlist_members as wm
cross join public.reward_policies as fallback
where fallback.policy_scope = 'INTERNATIONAL_FALLBACK'
  and fallback.active = true
  and wm.status = 'active'
  and wm.verification_status = 'PENDING_LAUNCH_VERIFICATION'
  and wm.risk_state <> 'CONFIRMED_FRAUD'
  and not exists (
    select 1
    from public.reward_policies as exact_policy
    where exact_policy.country_code = wm.country_code
      and exact_policy.policy_scope = 'COUNTRY'
  )
on conflict (idempotency_key) do nothing;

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
  fallback.referral_amount,
  fallback.currency_code,
  referral.id,
  'referral:' || referral.id::text,
  'International referral reward estimated for a qualified waitlist referral'
from public.referrals as referral
join public.waitlist_members as referrer
  on referrer.id = referral.referrer_member_id
cross join public.reward_policies as fallback
where fallback.policy_scope = 'INTERNATIONAL_FALLBACK'
  and fallback.active = true
  and referral.status = 'qualified'
  and referral.verification_status = 'PENDING_LAUNCH_VERIFICATION'
  and referrer.status = 'active'
  and referrer.verification_status = 'PENDING_LAUNCH_VERIFICATION'
  and referrer.risk_state <> 'CONFIRMED_FRAUD'
  and not exists (
    select 1
    from public.reward_policies as exact_policy
    where exact_policy.country_code = referrer.country_code
      and exact_policy.policy_scope = 'COUNTRY'
  )
on conflict (idempotency_key) do nothing;

create or replace function public.sync_international_waitlist_rewards()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.policy_scope <> 'INTERNATIONAL_FALLBACK'
    or new.active = false then
    return new;
  end if;

  update public.waitlist_members as wm
  set
    reward_currency = new.currency_code,
    signup_reward_amount = new.signup_amount,
    referral_reward_amount = new.referral_amount,
    reward_policy_version = new.version
  where wm.status = 'active'
    and wm.verification_status = 'PENDING_LAUNCH_VERIFICATION'
    and wm.risk_state <> 'CONFIRMED_FRAUD'
    and not exists (
      select 1
      from public.reward_policies as exact_policy
      where exact_policy.country_code = wm.country_code
        and exact_policy.policy_scope = 'COUNTRY'
    );

  insert into public.reward_ledger (
    member_id,
    entry_type,
    amount,
    currency_code,
    idempotency_key,
    note
  )
  select
    wm.id,
    'signup',
    new.signup_amount,
    new.currency_code,
    'signup:' || wm.id::text,
    'International launch reward estimated at waitlist signup'
  from public.waitlist_members as wm
  where wm.status = 'active'
    and wm.verification_status = 'PENDING_LAUNCH_VERIFICATION'
    and wm.risk_state <> 'CONFIRMED_FRAUD'
    and not exists (
      select 1
      from public.reward_policies as exact_policy
      where exact_policy.country_code = wm.country_code
        and exact_policy.policy_scope = 'COUNTRY'
    )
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
    new.referral_amount,
    new.currency_code,
    referral.id,
    'referral:' || referral.id::text,
    'International referral reward estimated for a qualified waitlist referral'
  from public.referrals as referral
  join public.waitlist_members as referrer
    on referrer.id = referral.referrer_member_id
  where referral.status = 'qualified'
    and referral.verification_status = 'PENDING_LAUNCH_VERIFICATION'
    and referrer.status = 'active'
    and referrer.verification_status = 'PENDING_LAUNCH_VERIFICATION'
    and referrer.risk_state <> 'CONFIRMED_FRAUD'
    and not exists (
      select 1
      from public.reward_policies as exact_policy
      where exact_policy.country_code = referrer.country_code
        and exact_policy.policy_scope = 'COUNTRY'
    )
  on conflict (idempotency_key) do update
  set
    amount = excluded.amount,
    currency_code = excluded.currency_code,
    note = excluded.note
  where public.reward_ledger.status = 'promised'
    and public.reward_ledger.verification_status = 'PENDING_LAUNCH_VERIFICATION';

  return new;
end;
$$;

create trigger reward_policies_sync_international_waitlist_rewards
after update of currency_code, signup_amount, referral_amount, version, active
on public.reward_policies
for each row execute function public.sync_international_waitlist_rewards();

revoke all on function public.apply_waitlist_reward_policy()
  from public, anon, authenticated;
revoke all on function public.sync_international_waitlist_rewards()
  from public, anon, authenticated;

grant execute on function public.apply_waitlist_reward_policy()
  to service_role;
grant execute on function public.sync_international_waitlist_rewards()
  to service_role;
