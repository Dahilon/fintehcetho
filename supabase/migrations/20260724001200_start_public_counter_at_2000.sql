update public.waitlist_public_counter
set started_on = '2026-07-25'::date
where singleton = true
  and actual_mode = false;
