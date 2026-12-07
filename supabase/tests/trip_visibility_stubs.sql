-- Stand-ins for Supabase's auth and the trip tables, with the trip and check-in read policies as they were before
-- 20261207140000_hide_trips_happening_now.sql, for a scratch Postgres 16.
-- psql -f supabase/tests/trip_visibility_stubs.sql, then that migration, then trip_visibility.sql.
create role anon; create role authenticated;
create schema auth; create schema private;
grant usage on schema auth, private to authenticated;
create table auth.cur(u uuid); insert into auth.cur values (null);
grant select, update on auth.cur to authenticated;
create function auth.uid() returns uuid language sql stable as $$ select u from auth.cur $$;
create table public.trips(id uuid primary key default gen_random_uuid(), owner uuid not null, city_id text not null,
  start_date date not null, nights int not null);
create table public.trip_members(trip_id uuid, user_id uuid, status text default 'invited', primary key (trip_id, user_id));
create table public.friendships(id serial, requester uuid, addressee uuid, status text);
create table public.trip_checkins(trip_id uuid, user_id uuid, day smallint, went text[] default '{}', primary key (trip_id, user_id, day));
create function private.are_friends(a uuid, b uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.friendships f where f.status = 'accepted'
    and ((f.requester = a and f.addressee = b) or (f.requester = b and f.addressee = a))); $$;
create function private.is_trip_member(t uuid, u uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trips where id = t and owner = u) or exists (select 1 from public.trip_members where trip_id = t and user_id = u); $$;
alter table public.trips enable row level security;
alter table public.trip_checkins enable row level security;
grant select on public.trips, public.trip_checkins to authenticated;
create policy "read own, member or friends past trips" on public.trips for select to authenticated
  using (owner = (select auth.uid()) or private.is_trip_member(id, (select auth.uid()))
         or (start_date < current_date and private.are_friends((select auth.uid()), owner)));
create policy "own, friends or trip members read check-ins" on public.trip_checkins for select to authenticated
  using (user_id = (select auth.uid()) or private.are_friends((select auth.uid()), user_id) or private.is_trip_member(trip_id, (select auth.uid())));
