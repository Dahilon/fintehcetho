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

    update public.waitlist_risk_flags as rf
    set
      status = 'DISMISSED',
      reviewed_at = now(),
      reviewed_by = p_reviewer,
      review_notes = p_notes
    where rf.member_id = any(p_member_ids)
      and rf.status = 'OPEN';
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

    update public.waitlist_risk_flags as rf
    set
      status = 'CONFIRMED',
      reviewed_at = now(),
      reviewed_by = p_reviewer,
      review_notes = p_notes
    where rf.member_id = any(p_member_ids)
      and rf.status = 'OPEN';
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

revoke all on function public.admin_review_waitlist_members(
  uuid[], text, text, text
) from public, anon, authenticated;
grant execute on function public.admin_review_waitlist_members(
  uuid[], text, text, text
) to service_role;
