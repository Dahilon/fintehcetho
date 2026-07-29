alter table public.waitlist_members
  add column selected_country_code text
    check (selected_country_code is null or selected_country_code ~ '^[A-Z]{2}$'),
  add column network_country_code text
    check (network_country_code is null or network_country_code ~ '^[A-Z]{2}$'),
  add column timezone_name text,
  add column initial_referrer text;

alter table public.share_events
  add column share_token uuid not null default gen_random_uuid(),
  add column converted_referral_id uuid references public.referrals(id) on delete set null,
  add column converted_at timestamptz;

create unique index share_events_share_token_unique
  on public.share_events (share_token);

create index share_events_channel_created_idx
  on public.share_events (channel, created_at desc);

create or replace function public.record_waitlist_share_v2(
  p_member_id uuid,
  p_referral_code text,
  p_channel text,
  p_session_id text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  created_share_token uuid;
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
    from public.waitlist_members as wm
    where wm.id = p_member_id
      and wm.referral_code = upper(p_referral_code)
      and wm.status = 'active'
  ) then
    raise exception 'Waitlist member not found';
  end if;

  insert into public.share_events (member_id, channel, session_id, metadata)
  values (
    p_member_id,
    p_channel,
    p_session_id,
    coalesce(p_metadata, '{}'::jsonb)
  )
  returning share_token into created_share_token;

  update public.waitlist_members as wm
  set share_count = wm.share_count + 1
  where wm.id = p_member_id;

  return created_share_token;
end;
$$;

create or replace function public.join_waitlist_tracked(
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
  created_referral public.referrals%rowtype;
  matching_share public.share_events%rowtype;
begin
  select *
  into joined
  from public.join_waitlist(
    p_phone_e164,
    p_phone_hash,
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
    p_metadata
  );

  update public.waitlist_members as wm
  set
    selected_country_code = case
      when joined.is_new then upper(p_selected_country_code)
      else wm.selected_country_code
    end,
    network_country_code = case
      when joined.is_new then upper(p_network_country_code)
      else wm.network_country_code
    end,
    timezone_name = case
      when joined.is_new then p_timezone_name
      else wm.timezone_name
    end,
    initial_referrer = case
      when joined.is_new then p_initial_referrer
      else wm.initial_referrer
    end,
    last_seen_at = now()
  where wm.id = joined.member_id;

  if joined.is_new then
    select r.*
    into created_referral
    from public.referrals as r
    where r.referred_member_id = joined.member_id;

    if created_referral.id is not null then
      if p_share_token is not null then
        select se.*
        into matching_share
        from public.share_events as se
        where se.share_token = p_share_token
          and se.member_id = created_referral.referrer_member_id
        for update;
      end if;

      update public.referrals as r
      set metadata = r.metadata || jsonb_strip_nulls(jsonb_build_object(
        'share_token', case
          when matching_share.id is not null then matching_share.share_token
          else null
        end,
        'channel', case
          when matching_share.id is not null then matching_share.channel
          else lower(p_referral_channel)
        end
      ))
      where r.id = created_referral.id;

      if matching_share.id is not null then
        update public.share_events as se
        set
          converted_referral_id = created_referral.id,
          converted_at = now()
        where se.id = matching_share.id
          and se.converted_referral_id is null;
      end if;
    end if;
  else
    insert into public.waitlist_events (
      member_id,
      event_name,
      session_id,
      ip_hash,
      user_agent_hash,
      properties
    )
    values (
      joined.member_id,
      'waitlist_returned',
      p_session_id,
      p_ip_hash,
      p_user_agent_hash,
      jsonb_build_object('country_code', joined.country_code)
    );
  end if;

  insert into public.waitlist_events (
    member_id,
    event_name,
    session_id,
    ip_hash,
    user_agent_hash,
    properties
  )
  values (
    joined.member_id,
    'waitlist_attribution_captured',
    p_session_id,
    p_ip_hash,
    p_user_agent_hash,
    jsonb_strip_nulls(jsonb_build_object(
      'is_new', joined.is_new,
      'selected_country_code', upper(p_selected_country_code),
      'phone_country_code', joined.country_code,
      'network_country_code', upper(p_network_country_code),
      'timezone_name', p_timezone_name,
      'referral_channel', lower(p_referral_channel),
      'share_token', p_share_token
    ))
  );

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

revoke all on function public.record_waitlist_share_v2(uuid, text, text, text, jsonb)
  from public, anon, authenticated;

revoke all on function public.join_waitlist_tracked(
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

grant execute on function public.record_waitlist_share_v2(uuid, text, text, text, jsonb)
  to service_role;

grant execute on function public.join_waitlist_tracked(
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
