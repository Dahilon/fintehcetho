create or replace function public.join_waitlist(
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
  p_metadata jsonb default '{}'::jsonb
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
  existing_member public.waitlist_members%rowtype;
  created_member public.waitlist_members%rowtype;
  referrer public.waitlist_members%rowtype;
  reward_policy public.reward_policies%rowtype;
  created_referral_id uuid;
  generated_referral_code text;
begin
  if p_phone_e164 !~ '^\+[1-9][0-9]{6,14}$' then
    raise exception 'Invalid international phone number';
  end if;

  select *
  into existing_member
  from public.waitlist_members
  where phone_hash = p_phone_hash
  for update;

  if found then
    return query
    select
      existing_member.id,
      existing_member.queue_number,
      greatest(
        existing_member.queue_number - existing_member.qualified_referral_count - 1,
        0
      ),
      existing_member.referral_code,
      existing_member.country_code,
      existing_member.reward_currency,
      existing_member.signup_reward_amount,
      existing_member.referral_reward_amount,
      existing_member.qualified_referral_count,
      false;
    return;
  end if;

  select *
  into reward_policy
  from public.reward_policies
  where country_code = upper(p_country_code)
    and active = true;

  if p_referral_code_used is not null then
    select *
    into referrer
    from public.waitlist_members
    where referral_code = upper(trim(p_referral_code_used))
      and status = 'active';
  end if;

  loop
    generated_referral_code :=
      'FT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    exit when not exists (
      select 1
      from public.waitlist_members
      where referral_code = generated_referral_code
    );
  end loop;

  insert into public.waitlist_members (
    phone_e164,
    phone_hash,
    country_code,
    referral_code,
    referred_by_member_id,
    language_code,
    reward_currency,
    signup_reward_amount,
    referral_reward_amount,
    reward_policy_version,
    acquisition_source,
    acquisition_medium,
    acquisition_campaign,
    acquisition_content,
    acquisition_term,
    landing_path,
    browser_language,
    consent_version,
    consented_at,
    last_seen_at,
    metadata
  )
  values (
    p_phone_e164,
    p_phone_hash,
    upper(p_country_code),
    generated_referral_code,
    referrer.id,
    p_language_code,
    reward_policy.currency_code,
    coalesce(reward_policy.signup_amount, 0),
    coalesce(reward_policy.referral_amount, 0),
    reward_policy.version,
    p_acquisition_source,
    p_acquisition_medium,
    p_acquisition_campaign,
    p_acquisition_content,
    p_acquisition_term,
    p_landing_path,
    p_language_code,
    p_consent_version,
    case when p_consent_version is null then null else now() end,
    now(),
    coalesce(p_metadata, '{}'::jsonb)
  )
  returning * into created_member;

  if created_member.reward_currency is not null
    and created_member.signup_reward_amount > 0 then
    insert into public.reward_ledger (
      member_id,
      entry_type,
      amount,
      currency_code,
      idempotency_key,
      note
    )
    values (
      created_member.id,
      'signup',
      created_member.signup_reward_amount,
      created_member.reward_currency,
      'signup:' || created_member.id::text,
      'Launch reward promised at waitlist signup'
    );
  end if;

  if referrer.id is not null then
    insert into public.referrals (
      referrer_member_id,
      referred_member_id,
      referral_code_used,
      status,
      qualified_at
    )
    values (
      referrer.id,
      created_member.id,
      referrer.referral_code,
      'qualified',
      now()
    )
    returning id into created_referral_id;

    update public.waitlist_members
    set
      qualified_referral_count = qualified_referral_count + 1,
      priority_points = priority_points + 1
    where id = referrer.id;

    if referrer.reward_currency is not null
      and referrer.referral_reward_amount > 0 then
      insert into public.reward_ledger (
        member_id,
        entry_type,
        amount,
        currency_code,
        source_referral_id,
        idempotency_key,
        note
      )
      values (
        referrer.id,
        'referral',
        referrer.referral_reward_amount,
        referrer.reward_currency,
        created_referral_id,
        'referral:' || created_referral_id::text,
        'Reward promised for a qualified waitlist referral'
      );
    end if;
  end if;

  insert into public.waitlist_events (
    member_id,
    event_name,
    properties
  )
  values (
    created_member.id,
    'waitlist_joined',
    jsonb_build_object(
      'referred', referrer.id is not null,
      'country_code', created_member.country_code
    )
  );

  return query
  select
    created_member.id,
    created_member.queue_number,
    greatest(created_member.queue_number - 1, 0),
    created_member.referral_code,
    created_member.country_code,
    created_member.reward_currency,
    created_member.signup_reward_amount,
    created_member.referral_reward_amount,
    created_member.qualified_referral_count,
    true;
end;
$$;

create or replace function public.claim_waitlist_username(
  p_member_id uuid,
  p_referral_code text,
  p_username text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  normalized_username text;
begin
  normalized_username := lower(trim(p_username));

  if normalized_username !~ '^[a-z0-9_]{3,24}$' then
    raise exception 'Username must be 3-24 letters, numbers, or underscores';
  end if;

  update public.waitlist_members
  set preferred_username = normalized_username
  where id = p_member_id
    and referral_code = upper(p_referral_code)
    and status = 'active';

  if not found then
    raise exception 'Waitlist member not found';
  end if;

  insert into public.waitlist_events (member_id, event_name)
  values (p_member_id, 'username_claimed');

  return normalized_username;
end;
$$;

create or replace function public.record_waitlist_share(
  p_member_id uuid,
  p_referral_code text,
  p_channel text,
  p_session_id text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_channel not in (
    'copy',
    'x',
    'facebook',
    'whatsapp',
    'telegram',
    'linkedin',
    'email',
    'other'
  ) then
    raise exception 'Unsupported share channel';
  end if;

  if not exists (
    select 1
    from public.waitlist_members
    where id = p_member_id
      and referral_code = upper(p_referral_code)
      and status = 'active'
  ) then
    raise exception 'Waitlist member not found';
  end if;

  insert into public.share_events (member_id, channel, session_id, metadata)
  values (
    p_member_id,
    p_channel,
    p_session_id,
    coalesce(p_metadata, '{}'::jsonb)
  );

  update public.waitlist_members
  set share_count = share_count + 1
  where id = p_member_id;
end;
$$;

revoke all on function public.join_waitlist(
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
  jsonb
) from public, anon, authenticated;

revoke all on function public.claim_waitlist_username(uuid, text, text)
  from public, anon, authenticated;

revoke all on function public.record_waitlist_share(uuid, text, text, text, jsonb)
  from public, anon, authenticated;

grant execute on function public.join_waitlist(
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
  jsonb
) to service_role;

grant execute on function public.claim_waitlist_username(uuid, text, text)
  to service_role;

grant execute on function public.record_waitlist_share(uuid, text, text, text, jsonb)
  to service_role;
