create or replace function public.evaluate_waitlist_member_after_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform public.evaluate_waitlist_signup_risk(new.id);
  return new;
end;
$$;

create trigger waitlist_members_evaluate_risk_after_insert
after insert on public.waitlist_members
for each row execute function public.evaluate_waitlist_member_after_insert();

create or replace function public.evaluate_waitlist_referral_after_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform public.evaluate_waitlist_signup_risk(new.referred_member_id);
  return new;
end;
$$;

create trigger referrals_evaluate_risk_after_insert
after insert on public.referrals
for each row execute function public.evaluate_waitlist_referral_after_insert();
