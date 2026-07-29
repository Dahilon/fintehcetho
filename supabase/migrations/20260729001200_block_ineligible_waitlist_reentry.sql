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
  stored_member public.waitlist_members%rowtype;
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

  select member.*
  into stored_member
  from public.waitlist_members as member
  where member.phone_e164 = p_phone_e164
  for update;

  if found
    and (
      stored_member.status <> 'active'
      or stored_member.risk_state = 'CONFIRMED_FRAUD'
      or stored_member.verification_status = 'REJECTED'
    ) then
    raise exception 'WAITLIST_ENTRY_UNAVAILABLE';
  end if;

  if stored_member.phone_hash is null
    and exists (
      select 1
      from public.waitlist_members as member
      where member.phone_hash = p_phone_hash
        and member.phone_e164 <> p_phone_e164
    ) then
    raise exception 'Phone identity mismatch';
  end if;

  effective_phone_hash := coalesce(stored_member.phone_hash, p_phone_hash);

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

  if stored_member.phone_hash is not null
    and stored_member.phone_hash <> p_phone_hash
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
