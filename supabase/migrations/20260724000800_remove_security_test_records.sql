delete from public.waitlist_security_events
where id in (
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
  11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
  21, 22, 23, 24, 25, 26, 27, 28, 29
)
and created_at >= '2026-07-25 01:05:00+00'::timestamptz
and created_at < '2026-07-25 01:08:00+00'::timestamptz;

delete from public.waitlist_members
where id in (
  '20fce4cc-36d6-432c-aa1b-bcc089a8cd38',
  '97b74a16-fabc-4222-8b1e-46f581bc3296',
  '3b81c9e0-e764-4cc6-a038-c11123d0ee47'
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
