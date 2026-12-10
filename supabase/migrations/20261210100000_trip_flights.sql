-- Each person in a trip adds their own flights (they don't all travel together). Everyone in the trip can see them;
-- only the person who owns a flight can add, change or remove it. At most 8 per person per trip.
create table if not exists public.trip_flights (
  id bigint generated always as identity primary key,
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  flight_no text check (flight_no ~ '^[A-Z0-9]{2} ?[0-9]{1,4}$'),
  from_code text not null check (from_code ~ '^[A-Z]{3}$'),
  to_code text not null check (to_code ~ '^[A-Z]{3}$' and to_code <> from_code),
  dep_date date not null check (dep_date between date '2000-01-01' and date '2100-12-31'),
  dep_time time,
  arr_date date check (arr_date is null or arr_date >= dep_date),
  arr_time time,
  created_at timestamptz not null default now()
);
create index if not exists trip_flights_trip on public.trip_flights (trip_id);
create index if not exists trip_flights_user on public.trip_flights (user_id);
create index if not exists trip_flights_day on public.trip_flights (dep_date);
alter table public.trip_flights enable row level security;

create or replace function private.flight_room(t uuid, u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.trip_flights f where f.trip_id = t and f.user_id = u) < 8;
$$;
revoke all on function private.flight_room(uuid, uuid) from public, anon, authenticated;
grant execute on function private.flight_room(uuid, uuid) to authenticated;

drop policy if exists "members see flights" on public.trip_flights;
drop policy if exists "members add own flight" on public.trip_flights;
drop policy if exists "members change own flight" on public.trip_flights;
drop policy if exists "members remove own flight" on public.trip_flights;
create policy "members see flights" on public.trip_flights for select to authenticated
  using (private.is_trip_member(trip_id, (select auth.uid())));
create policy "members add own flight" on public.trip_flights for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_trip_member(trip_id, (select auth.uid())) and private.flight_room(trip_id, user_id));
create policy "members change own flight" on public.trip_flights for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and private.is_trip_member(trip_id, (select auth.uid())));
create policy "members remove own flight" on public.trip_flights for delete to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.trip_flights from anon;
grant select, insert, update, delete on public.trip_flights to authenticated;

-- Push: the daily run also reminds each person the day before one of THEIR flights leaves. Everything else is unchanged.
create or replace function private.push_candidates(remind boolean)
returns table (key text, user_id uuid, msg jsonb)
language sql stable security definer set search_path = '' as $$
  select 'n:' || n.id, n.user_id, jsonb_build_object('kind', n.kind, 'who', p.display_name, 'city', t.city_id)
    from public.notices n join public.profiles p on p.id = n.actor join public.trips t on t.id = n.trip_id
    where n.read_at is null and n.created_at > now() - interval '1 day'
  union all
  select 'f:' || f.id, f.addressee, jsonb_build_object('kind', 'friend', 'who', p.display_name)
    from public.friendships f join public.profiles p on p.id = f.requester
    where f.status = 'pending' and f.created_at > now() - interval '1 day'
  union all
  select 'i:' || m.trip_id || ':' || m.user_id, m.user_id, jsonb_build_object('kind', 'invite', 'who', p.display_name, 'city', t.city_id)
    from public.trip_members m join public.trips t on t.id = m.trip_id join public.profiles p on p.id = t.owner
    where m.status = 'invited' and t.start_date >= current_date
  union all
  select 'r:' || t.id || ':' || u.id || ':' || t.start_date, u.id, jsonb_build_object('kind', 'remind', 'city', t.city_id)
    from public.trips t cross join lateral (select t.owner as id union select m.user_id from public.trip_members m where m.trip_id = t.id and m.status = 'joined') u
    where remind and t.start_date = current_date + 1
  union all
  select 'fl:' || x.id || ':' || x.dep_date, x.user_id,
         jsonb_build_object('kind', 'flight', 'flight', x.flight_no, 'to', x.to_code, 'time', to_char(x.dep_time, 'HH24:MI'))
    from public.trip_flights x
    where remind and x.dep_date = current_date + 1;
$$;
revoke all on function private.push_candidates(boolean) from public, anon, authenticated;
