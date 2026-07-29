do $$
declare
  queue_sequence text;
begin
  if exists (select 1 from public.waitlist_members) then
    raise exception 'Refusing audit cleanup while waitlist members exist';
  end if;

  delete from public.waitlist_security_events
  where id between 151 and 198
    and created_at >= '2026-07-29 05:58:40+00'::timestamptz
    and created_at < '2026-07-29 06:04:00+00'::timestamptz;

  delete from public.waitlist_admin_actions
  where id in (
    'b3f07daf-9fd8-4a87-80cd-858de0380b20',
    'e523ccef-1259-4565-a02a-11b70bf1fd8f'
  )
    and actor = 'automated-live-audit';

  queue_sequence := pg_get_serial_sequence(
    'public.waitlist_members',
    'queue_number'
  );
  perform setval(queue_sequence, 1, false);
end;
$$;
