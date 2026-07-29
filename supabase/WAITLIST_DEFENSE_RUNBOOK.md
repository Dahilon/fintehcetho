# Waitlist defense runbook

Run these operations only from the Supabase SQL editor or another trusted
service-role connection. None of the review or purge functions is exposed to
the browser roles.

## Review the queue

```sql
select *
from public.waitlist_risk_review_queue
order by severity desc, detected_at asc;
```

## Clear false positives

```sql
select public.admin_review_waitlist_members(
  array['MEMBER_UUID']::uuid[],
  'CLEAR',
  'admin@example.com',
  'Reviewed device and referral activity'
);
```

## Confirm fraud

This rejects the registration and its referral credit, voids its estimated
reward entries, and recalculates the referrer's points and position.

```sql
select public.admin_review_waitlist_members(
  array['MEMBER_UUID']::uuid[],
  'CONFIRM_FRAUD',
  'admin@example.com',
  'Confirmed automated signup activity'
);
```

## Preview a purge

The default is a dry run. Only accounts already marked `CONFIRMED_FRAUD` and
`REJECTED` are eligible.

```sql
select *
from public.admin_purge_confirmed_waitlist_members(
  array['MEMBER_UUID']::uuid[],
  'admin@example.com',
  'Pre-launch fraud cleanup',
  false
);
```

## Execute a purge

```sql
select *
from public.admin_purge_confirmed_waitlist_members(
  array['MEMBER_UUID']::uuid[],
  'admin@example.com',
  'Pre-launch fraud cleanup',
  true
);
```

Every executed review and purge is written to
`public.waitlist_admin_actions`.
