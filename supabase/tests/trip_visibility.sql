-- Run on a scratch Postgres: trip_visibility_stubs.sql, then 20261207140000_hide_trips_happening_now.sql, then this file.
-- A trip that is happening now (or still to come) is only for the people on it. Friends see it once it has ended.
\set ON_ERROR_STOP 1
do $$ declare owner uuid := gen_random_uuid(); mate uuid := gen_random_uuid(); pal uuid := gen_random_uuid(); stranger uuid := gen_random_uuid();
  now_trip uuid; last_day uuid; past_trip uuid; next_trip uuid; n int;
begin
  insert into public.friendships(requester, addressee, status) values (owner, mate, 'accepted'), (owner, pal, 'accepted');
  insert into public.trips(owner, city_id, start_date, nights) values (owner, 'paris', current_date - 2, 5) returning id into now_trip;
  insert into public.trips(owner, city_id, start_date, nights) values (owner, 'rome', current_date - 3, 3) returning id into last_day;
  insert into public.trips(owner, city_id, start_date, nights) values (owner, 'oslo', current_date - 10, 3) returning id into past_trip;
  insert into public.trips(owner, city_id, start_date, nights) values (owner, 'kyoto', current_date + 9, 3) returning id into next_trip;
  insert into public.trip_members(trip_id, user_id, status) values (now_trip, mate, 'joined');
  insert into public.trip_checkins(trip_id, user_id, day) values (now_trip, owner, 0), (past_trip, owner, 0);

  set local role authenticated;
  -- 1. The owner and a group member see the trip happening now.
  update auth.cur set u = owner; assert (select count(*) from public.trips) = 4, 'owner sees all own trips';
  update auth.cur set u = mate;  assert exists (select 1 from public.trips where id = now_trip), 'group member sees the trip happening now';
  -- 2. A friend who is not in the group sees only trips that have ended: not today's, not one on its last day, not upcoming.
  update auth.cur set u = pal;
  assert not exists (select 1 from public.trips where id = now_trip), 'friend outside the group sees a trip happening now';
  assert not exists (select 1 from public.trips where id = last_day), 'friend outside the group sees a trip on its last day';
  assert not exists (select 1 from public.trips where id = next_trip), 'friend outside the group sees an upcoming trip';
  assert exists (select 1 from public.trips where id = past_trip), 'friend should still see a past trip';
  -- 3. Nor can they read check-ins from a trip happening now, which would say where the group is today.
  assert not exists (select 1 from public.trip_checkins where trip_id = now_trip), 'friend outside the group reads check-ins of a trip happening now';
  assert exists (select 1 from public.trip_checkins where trip_id = past_trip), 'friend should still read past check-ins';
  update auth.cur set u = mate;  assert exists (select 1 from public.trip_checkins where trip_id = now_trip), 'group member reads check-ins';
  -- 4. Someone who is neither a friend nor in the group sees nothing.
  update auth.cur set u = stranger;
  select count(*) into n from public.trips; assert n = 0, 'stranger sees ' || n || ' trips';
  select count(*) into n from public.trip_checkins; assert n = 0, 'stranger sees ' || n || ' check-ins';
  reset role;
  raise notice 'trip visibility tests passed';
end $$;
