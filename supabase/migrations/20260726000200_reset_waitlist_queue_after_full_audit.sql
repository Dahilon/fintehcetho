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
