-- Run on a scratch Postgres: push_stubs.sql, flights_stubs.sql, the push migration, the flights migration, then this file.
-- Everyone in a trip sees each other's flights; only the owner of a flight changes it; the day-before alert goes to that person only.
\set ON_ERROR_STOP 1
do $$ declare me uuid := '00000000-0000-0000-0000-000000000001'; mate uuid := gen_random_uuid(); stranger uuid := gen_random_uuid();
  t uuid := gen_random_uuid(); n int; ok bool; j jsonb; fid bigint;
begin
  insert into private.server_keys values ('places', extensions.digest('db-key', 'sha256'));
  insert into public.profiles values (me, 'Sam'), (mate, 'Mia'), (stranger, 'Lee');
  insert into public.trips(id, owner, city_id) values (t, me, 'rome');
  insert into public.trip_members(trip_id, user_id, status) values (t, mate, 'joined');
  insert into public.push_subscriptions(user_id, endpoint, p256dh, auth) values (mate, 'https://fcm.googleapis.com/fcm/send/abc', repeat('B', 87), repeat('a', 22)), (me, 'https://web.push.apple.com/QmE', repeat('C', 87), repeat('b', 22));
  perform private.push_seed();

  set local role authenticated;
  update auth.cur set u = mate;
  insert into public.trip_flights(trip_id, flight_no, from_code, to_code, dep_date, dep_time) values (t, 'BA 548', 'LHR', 'FCO', current_date + 1, '09:15') returning id into fid;
  update auth.cur set u = me;
  insert into public.trip_flights(trip_id, from_code, to_code, dep_date) values (t, 'MAN', 'FCO', current_date + 5);
  select count(*) into n from public.trip_flights; assert n = 2, 'both members see each other''s flights, saw ' || n;

  -- Only your own flight can be changed or removed.
  update public.trip_flights set to_code = 'CIA' where id = fid; get diagnostics n = row_count; assert n = 0, 'cannot edit a mate''s flight';
  delete from public.trip_flights where id = fid; get diagnostics n = row_count; assert n = 0, 'cannot delete a mate''s flight';
  begin insert into public.trip_flights(trip_id, user_id, from_code, to_code, dep_date) values (t, mate, 'MAN', 'FCO', current_date + 5); ok := false;
  exception when others then ok := true; end; assert ok, 'cannot add a flight as someone else';
  begin update public.trip_flights set user_id = mate where user_id = me; ok := false; exception when others then ok := true; end; assert ok, 'cannot hand a flight to someone else';

  -- Strangers see nothing and cannot add.
  update auth.cur set u = stranger;
  select count(*) into n from public.trip_flights; assert n = 0, 'a stranger sees no flights';
  begin insert into public.trip_flights(trip_id, from_code, to_code, dep_date) values (t, 'MAN', 'FCO', current_date + 5); ok := false;
  exception when others then ok := true; end; assert ok, 'a stranger cannot add a flight to the trip';

  -- Bad values are refused by the database too.
  update auth.cur set u = me;
  begin insert into public.trip_flights(trip_id, from_code, to_code, dep_date) values (t, 'LHR', 'LHR', current_date + 5); ok := false; exception when check_violation then ok := true; end; assert ok, 'same airport';
  begin insert into public.trip_flights(trip_id, from_code, to_code, dep_date) values (t, '<b>', 'FCO', current_date + 5); ok := false; exception when check_violation then ok := true; end; assert ok, 'airport code';
  begin insert into public.trip_flights(trip_id, flight_no, from_code, to_code, dep_date) values (t, '<script>', 'LHR', 'FCO', current_date + 5); ok := false; exception when check_violation then ok := true; end; assert ok, 'flight number';
  begin insert into public.trip_flights(trip_id, from_code, to_code, dep_date, arr_date) values (t, 'LHR', 'FCO', current_date + 5, current_date + 4); ok := false; exception when check_violation then ok := true; end; assert ok, 'lands before leaving';
  -- A person is limited to 8 flights per trip.
  for i in 1..7 loop insert into public.trip_flights(trip_id, from_code, to_code, dep_date) values (t, 'LHR', 'FCO', current_date + 9); end loop;
  begin insert into public.trip_flights(trip_id, from_code, to_code, dep_date) values (t, 'LHR', 'FCO', current_date + 9); ok := false; exception when others then ok := true; end; assert ok, 'at most 8 flights each';
  reset role;

  -- The day-before alert: only on the daily run, only to the flyer, once.
  assert jsonb_array_length(public.push_claim('db-key', false)) = 0, 'flight reminders wait for the daily run';
  j := public.push_claim('db-key', true);
  assert jsonb_array_length(j) = 1, 'one flight tomorrow, got ' || j::text;
  assert j @> '[{"msg":{"kind":"flight","flight":"BA 548","to":"FCO","time":"09:15"}}]', j::text;
  assert (j->0->'subs'->0->>'endpoint') = 'https://fcm.googleapis.com/fcm/send/abc', 'goes to the person flying, not the organiser';
  assert jsonb_array_length(public.push_claim('db-key', true)) = 0, 'one reminder per flight';
  raise notice 'flights: all passed';
end $$;
