-- Availability for rooms, events and table reservations, so the same slot cannot be booked twice.
-- A slot is held as soon as a request is saved. It opens again when staff cancel the booking (or delete it).
-- The check runs in a trigger, so it covers every way a booking can be saved, and it takes a lock first,
-- so two people sending at the same moment cannot both get the last slot.

-- ------------------------------------------------------------------ settings
alter table public.room_rates
  add column if not exists units int not null default 1 check (units between 0 and 100);

create table if not exists public.booking_settings (
  id               boolean primary key default true check (id),          -- one row only
  table_first      time not null default '10:00',                        -- first reservation time
  table_last       time not null default '20:00',                        -- last reservation time
  table_step_min   int  not null default 60 check (table_step_min in (30, 60, 90, 120)),
  tables_per_slot  int  not null default 5  check (tables_per_slot between 0 and 200),
  events_per_day   int  not null default 1  check (events_per_day between 0 and 20),   -- per venue
  updated_at       timestamptz not null default now(),
  check (table_first <= table_last)
);
insert into public.booking_settings (id) values (true) on conflict (id) do nothing;

revoke all on public.booking_settings from anon, authenticated;
grant select, update on public.booking_settings to authenticated;
alter table public.booking_settings enable row level security;
drop policy if exists booking_settings_select on public.booking_settings;
drop policy if exists booking_settings_update on public.booking_settings;
create policy booking_settings_select on public.booking_settings for select using (public.is_staff());
create policy booking_settings_update on public.booking_settings for update
  using (public.is_admin()) with check (public.is_admin());

alter table public.inquiries add column if not exists cancelled boolean not null default false;
grant update (cancelled) on public.inquiries to authenticated;
create index if not exists inquiries_holding_idx on public.inquiries (kind) where not cancelled;

-- ------------------------------------------------------------------ helpers
-- older rows may hold anything in details, so read dates and times without ever failing
create or replace function public._safe_date(p text) returns date
language plpgsql immutable as $$
begin
  if p is null or p !~ '^\d{4}-\d{2}-\d{2}$' then return null; end if;
  return p::date;
exception when others then return null;
end $$;

create or replace function public._safe_time(p text) returns time
language plpgsql immutable as $$
begin
  if p is null or p !~ '^\d{1,2}:\d{2}(:\d{2})?$' then return null; end if;
  return p::time;
exception when others then return null;
end $$;

-- the reservation slot a time falls in (null when outside reservation hours)
create or replace function public._table_slot(p time, s public.booking_settings) returns time
language sql immutable as $$
  select case
    when p is null or p < s.table_first or p > s.table_last then null
    else s.table_first + make_interval(mins => (floor(extract(epoch from (p - s.table_first)) / 60 / s.table_step_min)::int) * s.table_step_min)
  end
$$;

-- rooms of one type still free for every night of a stay
create or replace function public._room_free(p_name text, p_in date, p_out date, p_skip uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select r.units from room_rates r where r.name = p_name and r.is_active limit 1), 0)
    - coalesce((
        select max(n) from (
          select d, count(*)::int as n
          from generate_series(p_in, p_out - 1, interval '1 day') d
          join inquiries i
            on i.kind = 'booking' and not i.cancelled and i.id is distinct from p_skip
           and i.details->>'room_preference' = p_name
           and _safe_date(i.details->>'check_in') <= d::date
           and _safe_date(i.details->>'check_out') > d::date
          group by d) x), 0)
$$;

create or replace function public._events_on(p_venue text, p_date date, p_skip uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from inquiries i
  where i.kind = 'event' and not i.cancelled and i.id is distinct from p_skip
    and i.details->>'venue' = p_venue and _safe_date(i.details->>'date') = p_date
$$;

create or replace function public._tables_at(p_date date, p_slot time, p_skip uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from inquiries i, booking_settings s
  where i.kind = 'table' and not i.cancelled and i.id is distinct from p_skip
    and _safe_date(i.details->>'date') = p_date
    and _table_slot(_safe_time(i.details->>'time'), s) = p_slot
$$;

revoke execute on function public._room_free(text, date, date, uuid)  from public, anon, authenticated;
revoke execute on function public._events_on(text, date, uuid)        from public, anon, authenticated;
revoke execute on function public._tables_at(date, time, uuid)        from public, anon, authenticated;

-- ------------------------------------------------------------------ the guard
create or replace function public.guard_booking_slot() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Asia/Manila')::date;
  s       public.booking_settings;
  v_in    date;
  v_out   date;
  v_date  date;
  v_slot  time;
  v_want  text;
  v_pick  text;
  v_kind  text := new.kind::text;
begin
  if v_kind not in ('booking', 'table', 'event') or new.cancelled then return new; end if;
  -- on update, only re-check when a cancelled booking is being restored
  if tg_op = 'UPDATE' and not old.cancelled then return new; end if;

  -- one at a time per booking type until this transaction ends
  perform pg_advisory_xact_lock(hashtext('booking_slot:' || v_kind));
  select * into s from booking_settings where id;

  if v_kind = 'booking' then
    v_in  := _safe_date(new.details->>'check_in');
    v_out := _safe_date(new.details->>'check_out');
    if v_in is null or v_out is null or v_out <= v_in then
      raise exception 'BAD_DATES: Please choose your check-in and check-out dates.';
    end if;
    if v_in < v_today then raise exception 'BAD_DATES: The check-in date has already passed.'; end if;
    if v_out - v_in > 60 then raise exception 'BAD_DATES: For stays longer than 60 nights, please call us.'; end if;
    v_want := nullif(btrim(coalesce(new.details->>'room_preference', '')), '');
    if v_want is null or v_want in ('No preference', 'Any available room') then
      select r.name into v_pick from room_rates r
      where r.is_active and _room_free(r.name, v_in, v_out, new.id) > 0
      order by r.sort_order, r.name limit 1;
    elsif _room_free(v_want, v_in, v_out, new.id) > 0 then
      v_pick := v_want;
    end if;
    if v_pick is null then
      raise exception 'SLOT_FULL: Sorry, that room is already booked for those dates. Please pick other dates or another room.';
    end if;
    new.details := new.details || jsonb_build_object('room_preference', v_pick);

  elsif v_kind = 'event' then
    v_date := _safe_date(new.details->>'date');
    if v_date is null or v_date < v_today then raise exception 'BAD_DATES: Please choose a coming date for your event.'; end if;
    v_want := new.details->>'venue';
    if v_want in ('Roof Deck', 'Main restaurant') then
      if _events_on(v_want, v_date, new.id) < s.events_per_day then v_pick := v_want; end if;
    else
      select v into v_pick from unnest(array['Roof Deck', 'Main restaurant']) v
      where _events_on(v, v_date, new.id) < s.events_per_day limit 1;
    end if;
    if v_pick is null then
      raise exception 'SLOT_FULL: Sorry, that date is already booked. Please pick another date or venue.';
    end if;
    new.details := new.details || jsonb_build_object('venue', v_pick);

  else  -- table
    v_date := _safe_date(new.details->>'date');
    if v_date is null or v_date < v_today then raise exception 'BAD_DATES: Please choose a coming date.'; end if;
    v_slot := _table_slot(_safe_time(new.details->>'time'), s);
    if v_slot is null then raise exception 'BAD_TIME: Please choose one of the reservation times.'; end if;
    if _tables_at(v_date, v_slot, new.id) >= s.tables_per_slot then
      raise exception 'SLOT_FULL: Sorry, that time is fully booked. Please pick another time.';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists guard_booking_slot on public.inquiries;
create trigger guard_booking_slot before insert or update of cancelled on public.inquiries
  for each row execute function public.guard_booking_slot();

-- ------------------------------------------------------------------ what visitors may see (no names, no phones)
create or replace function public.get_availability() returns jsonb
language sql stable security definer set search_path = public as $$
  with s as (select * from booking_settings where id),
  today as (select (now() at time zone 'Asia/Manila')::date as d),
  nights as (
    select i.details->>'room_preference' as room, g::date as d, count(*)::int as n
    from inquiries i, today,
      lateral generate_series(
        greatest(_safe_date(i.details->>'check_in'), today.d),
        least(_safe_date(i.details->>'check_out') - 1, today.d + 400),
        interval '1 day') g
    where i.kind = 'booking' and not i.cancelled
      and _safe_date(i.details->>'check_in') is not null and _safe_date(i.details->>'check_out') > today.d
    group by 1, 2),
  ev as (
    select i.details->>'venue' as venue, _safe_date(i.details->>'date') as d, count(*)::int as n
    from inquiries i, today
    where i.kind = 'event' and not i.cancelled and _safe_date(i.details->>'date') >= today.d
    group by 1, 2)
  select jsonb_build_object(
    'rooms', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', r.name,
        'full', coalesce((select jsonb_agg(to_char(n.d, 'YYYY-MM-DD') order by n.d) from nights n
                          where n.room = r.name and n.n >= r.units), '[]'::jsonb),
        'closed', r.units = 0) order by r.sort_order, r.name)
      from room_rates r where r.is_active), '[]'::jsonb),
    'events', (
      select jsonb_object_agg(v, coalesce((select jsonb_agg(to_char(ev.d, 'YYYY-MM-DD') order by ev.d) from ev, s
                                           where ev.venue = v and ev.n >= s.events_per_day), '[]'::jsonb))
      from unnest(array['Roof Deck', 'Main restaurant']) v)
  )
$$;

-- open reservation times on one day
create or replace function public.get_table_slots(p_date date) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('time', to_char(slot, 'HH24:MI'), 'open', _tables_at(p_date, slot, null) < s.tables_per_slot) order by slot), '[]'::jsonb)
  from booking_settings s,
    lateral (select s.table_first + make_interval(mins => g) as slot
             from generate_series(0, (extract(epoch from (s.table_last - s.table_first)) / 60)::int, s.table_step_min) g) x
  where s.id and p_date >= (now() at time zone 'Asia/Manila')::date
$$;

revoke execute on function public.get_availability()        from public;
revoke execute on function public.get_table_slots(date)     from public;
grant  execute on function public.get_availability()        to anon, authenticated;
grant  execute on function public.get_table_slots(date)     to anon, authenticated;
