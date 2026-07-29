create table public.waitlist_security_events (
  id bigint generated always as identity primary key,
  event_name text not null,
  member_id uuid references public.waitlist_members(id) on delete set null,
  phone_hash text,
  ip_hash text,
  user_agent_hash text,
  session_hash text,
  reason text,
  properties jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index waitlist_security_events_ip_created_idx
  on public.waitlist_security_events (ip_hash, created_at desc)
  where ip_hash is not null;

create index waitlist_security_events_session_created_idx
  on public.waitlist_security_events (session_hash, created_at desc)
  where session_hash is not null;

create index waitlist_security_events_phone_created_idx
  on public.waitlist_security_events (phone_hash, created_at desc)
  where phone_hash is not null;

create index waitlist_security_events_name_created_idx
  on public.waitlist_security_events (event_name, created_at desc);

alter table public.waitlist_security_events enable row level security;
revoke all on table public.waitlist_security_events from anon, authenticated;
revoke all on sequence public.waitlist_security_events_id_seq from anon, authenticated;
grant all on table public.waitlist_security_events to service_role;
grant usage, select on sequence public.waitlist_security_events_id_seq to service_role;

create or replace function public.check_waitlist_signup_rate_limit(
  p_phone_hash text,
  p_ip_hash text default null,
  p_user_agent_hash text default null,
  p_session_hash text default null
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
  session_attempts integer := 0;
  fingerprint_attempts integer := 0;
  short_ip_attempts integer := 0;
  daily_ip_attempts integer := 0;
  phone_attempts integer := 0;
  recent_challenge_failures integer := 0;
  block_reason text;
  retry_seconds integer := 0;
begin
  lock_key := coalesce(p_session_hash, p_ip_hash, p_phone_hash);
  perform pg_advisory_xact_lock(hashtextextended(lock_key, 0));

  if p_session_hash is not null then
    select count(*)
    into session_attempts
    from public.waitlist_security_events as se
    where se.session_hash = p_session_hash
      and se.event_name = 'signup_attempt'
      and se.created_at >= now() - interval '10 minutes';
  end if;

  if p_ip_hash is not null and p_user_agent_hash is not null then
    select count(*)
    into fingerprint_attempts
    from public.waitlist_security_events as se
    where se.ip_hash = p_ip_hash
      and se.user_agent_hash = p_user_agent_hash
      and se.event_name = 'signup_attempt'
      and se.created_at >= now() - interval '1 hour';
  end if;

  if p_ip_hash is not null then
    select
      count(*) filter (where se.created_at >= now() - interval '10 minutes'),
      count(*),
      count(*) filter (
        where se.event_name in ('turnstile_failed', 'honeypot_triggered')
          and se.created_at >= now() - interval '10 minutes'
      )
    into short_ip_attempts, daily_ip_attempts, recent_challenge_failures
    from public.waitlist_security_events as se
    where se.ip_hash = p_ip_hash
      and se.created_at >= now() - interval '1 day'
      and (
        se.event_name = 'signup_attempt'
        or se.event_name in ('turnstile_failed', 'honeypot_triggered')
      );
  end if;

  select count(*)
  into phone_attempts
  from public.waitlist_security_events as se
  where se.phone_hash = p_phone_hash
    and se.event_name = 'signup_attempt'
    and se.created_at >= now() - interval '1 day';

  if recent_challenge_failures >= 8 then
    block_reason := 'too_many_failed_challenges';
    retry_seconds := 600;
  elsif session_attempts >= 6 then
    block_reason := 'session_rate_limit';
    retry_seconds := 600;
  elsif fingerprint_attempts >= 12 then
    block_reason := 'browser_rate_limit';
    retry_seconds := 3600;
  elsif short_ip_attempts >= 30 then
    block_reason := 'network_burst_limit';
    retry_seconds := 600;
  elsif daily_ip_attempts >= 300 then
    block_reason := 'network_daily_limit';
    retry_seconds := 86400;
  elsif phone_attempts >= 5 then
    block_reason := 'phone_attempt_limit';
    retry_seconds := 86400;
  end if;

  insert into public.waitlist_security_events (
    event_name,
    phone_hash,
    ip_hash,
    user_agent_hash,
    session_hash,
    reason
  )
  values (
    case when block_reason is null then 'signup_attempt' else 'signup_rate_limited' end,
    p_phone_hash,
    p_ip_hash,
    p_user_agent_hash,
    p_session_hash,
    block_reason
  );

  return query
  select
    block_reason is null,
    block_reason,
    retry_seconds;
end;
$$;

create or replace function public.record_waitlist_security_event(
  p_event_name text,
  p_member_id uuid default null,
  p_phone_hash text default null,
  p_ip_hash text default null,
  p_user_agent_hash text default null,
  p_session_hash text default null,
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
    'signup_completed',
    'share_destination_opened',
    'share_rate_limited'
  ) then
    raise exception 'Unsupported security event';
  end if;

  insert into public.waitlist_security_events (
    event_name,
    member_id,
    phone_hash,
    ip_hash,
    user_agent_hash,
    session_hash,
    reason,
    properties
  )
  values (
    p_event_name,
    p_member_id,
    p_phone_hash,
    p_ip_hash,
    p_user_agent_hash,
    p_session_hash,
    p_reason,
    coalesce(p_properties, '{}'::jsonb)
  );
end;
$$;

create or replace function public.check_waitlist_share_rate_limit(
  p_member_id uuid,
  p_ip_hash text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  member_shares integer;
  network_shares integer := 0;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_member_id::text, 0));

  select count(*)
  into member_shares
  from public.share_events as se
  where se.member_id = p_member_id
    and se.created_at >= now() - interval '10 minutes';

  if p_ip_hash is not null then
    select count(*)
    into network_shares
    from public.waitlist_security_events as se
    where se.ip_hash = p_ip_hash
      and se.event_name = 'share_destination_opened'
      and se.created_at >= now() - interval '10 minutes';
  end if;

  if member_shares >= 40 or network_shares >= 60 then
    insert into public.waitlist_security_events (
      event_name,
      member_id,
      ip_hash,
      reason
    )
    values (
      'share_rate_limited',
      p_member_id,
      p_ip_hash,
      case when member_shares >= 40 then 'member_share_limit' else 'network_share_limit' end
    );
    return false;
  end if;

  return true;
end;
$$;

create view public.waitlist_security_summary
with (security_invoker = true)
as
select
  se.event_name,
  se.reason,
  count(*) as event_count,
  count(distinct se.ip_hash) filter (where se.ip_hash is not null) as unique_network_count,
  min(se.created_at) as first_event_at,
  max(se.created_at) as latest_event_at
from public.waitlist_security_events as se
group by se.event_name, se.reason;

revoke all on function public.check_waitlist_signup_rate_limit(text, text, text, text)
  from public, anon, authenticated;
revoke all on function public.record_waitlist_security_event(
  text, uuid, text, text, text, text, text, jsonb
) from public, anon, authenticated;
revoke all on function public.check_waitlist_share_rate_limit(uuid, text)
  from public, anon, authenticated;
revoke all on table public.waitlist_security_summary from anon, authenticated;

grant execute on function public.check_waitlist_signup_rate_limit(text, text, text, text)
  to service_role;
grant execute on function public.record_waitlist_security_event(
  text, uuid, text, text, text, text, text, jsonb
) to service_role;
grant execute on function public.check_waitlist_share_rate_limit(uuid, text)
  to service_role;
grant select on table public.waitlist_security_summary to service_role;
