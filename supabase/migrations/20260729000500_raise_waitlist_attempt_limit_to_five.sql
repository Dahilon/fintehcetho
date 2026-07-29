create or replace function public.check_waitlist_signup_rate_limit(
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

revoke all on function public.check_waitlist_signup_rate_limit(
  text, text, text, text, text, text
) from public, anon, authenticated;
grant execute on function public.check_waitlist_signup_rate_limit(
  text, text, text, text, text, text
) to service_role;
