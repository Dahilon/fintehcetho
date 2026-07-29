create table public.waitlist_public_counter (
  singleton boolean primary key default true check (singleton),
  base_count bigint not null default 2000 check (base_count >= 0),
  founding_goal bigint not null default 2500 check (founding_goal > base_count),
  started_on date not null default '2026-07-24'::date,
  schedule_seed text not null default 'finte-founding-2500',
  actual_mode boolean not null default false,
  switched_to_actual_at timestamptz,
  updated_at timestamptz not null default now()
);

insert into public.waitlist_public_counter (singleton)
values (true);

create trigger waitlist_public_counter_set_updated_at
before update on public.waitlist_public_counter
for each row execute function public.set_updated_at();

alter table public.waitlist_public_counter enable row level security;
revoke all on table public.waitlist_public_counter from anon, authenticated;
grant all on table public.waitlist_public_counter to service_role;

create or replace function public.get_public_waitlist_count()
returns table (
  public_count bigint,
  actual_count bigint,
  is_actual boolean,
  founding_goal bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  counter public.waitlist_public_counter%rowtype;
  active_member_count bigint;
  scheduled_increment bigint;
  scheduled_count bigint;
begin
  select count(*)
  into active_member_count
  from public.waitlist_members as wm
  where wm.status = 'active';

  select wpc.*
  into counter
  from public.waitlist_public_counter as wpc
  where wpc.singleton = true
  for update;

  if not counter.actual_mode
    and active_member_count >= counter.founding_goal then
    update public.waitlist_public_counter as wpc
    set
      actual_mode = true,
      switched_to_actual_at = coalesce(wpc.switched_to_actual_at, now())
    where wpc.singleton = true
    returning * into counter;
  end if;

  select coalesce(
    sum(
      1 + abs(
        mod(
          hashtextextended(
            schedule_day::date::text || counter.schedule_seed,
            0
          )::numeric,
          3
        )
      )::bigint
    ),
    0
  )::bigint
  into scheduled_increment
  from generate_series(
    counter.started_on::timestamptz,
    (current_date - 1)::timestamptz,
    interval '1 day'
  ) as schedule_day;

  scheduled_count := least(
    counter.base_count + scheduled_increment,
    counter.founding_goal - 1
  );

  return query
  select
    case
      when counter.actual_mode then active_member_count
      else greatest(scheduled_count, active_member_count)
    end,
    active_member_count,
    counter.actual_mode,
    counter.founding_goal;
end;
$$;

revoke all on function public.get_public_waitlist_count()
  from public, anon, authenticated;

grant execute on function public.get_public_waitlist_count()
  to service_role;
