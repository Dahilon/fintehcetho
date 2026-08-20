-- Remove the two founder test signups from launch day (2026-07-29).
delete from public.waitlist_members
where id in (
  '78236bf6-ca2f-4f5e-9056-20f7f5aa16ad', -- +15712773586, queue 1
  'f2262041-920d-4c94-81ac-c569162b2cab'  -- +15712773585, queue 2
);

do $$
declare
  queue_sequence text;
  highest_queue_number bigint;
begin
  queue_sequence := pg_get_serial_sequence(
    'public.waitlist_members',
    'queue_number'
  );

  select max(wm.queue_number)
  into highest_queue_number
  from public.waitlist_members as wm;

  if highest_queue_number is null then
    perform setval(queue_sequence, 1, false);
  else
    perform setval(queue_sequence, highest_queue_number, true);
  end if;
end;
$$;
