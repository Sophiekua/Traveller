-- Run on a scratch Postgres: stubs.sql, then the signed_places and trip_live_pings migrations, then this file.
\set ON_ERROR_STOP 1
do $$ declare me uuid := gen_random_uuid(); friend uuid := gen_random_uuid(); stranger uuid := gen_random_uuid(); t uuid; n int; ok bool;
  rows jsonb := '[{"city_id":"paris","name":"Louvre","name_key":"louvre","kind":"sight","lat":48.86,"lon":2.33,"url":"https://www.openstreetmap.org/way/1"}]';
begin
  insert into private.server_keys values ('places', extensions.digest('right-db-key', 'sha256'));
  update auth.cur set u = me;
  -- 1. The old open function is gone.
  assert not exists (select 1 from pg_proc where proname = 'save_places'), 'save_places should be dropped';
  -- 2. A browser without the server key can't save.
  begin perform public.save_signed_places(rows, 'guess'); raise exception 'saved without the key'; exception when insufficient_privilege then null; end;
  begin perform public.save_signed_places(rows, null); raise exception 'saved with no key'; exception when insufficient_privilege then null; end;
  assert (select count(*) from public.places) = 0, 'nothing saved without the key';
  -- 3. The server key saves, listed, as the signed-in traveller.
  n := public.save_signed_places(rows, 'right-db-key');
  assert n = 1 and (select listed and added_by = me and source = 'api' from public.places where name_key = 'louvre'), 'saved with the key';
  -- 4. Signed out: refused even with the key.
  update auth.cur set u = null;
  begin perform public.save_signed_places(rows, 'right-db-key'); raise exception 'saved while signed out'; exception when raise_exception then null; end;
  -- 5. Pings: a vote on a trip sends 'changed' with who did it, on trip:<id>, private.
  update auth.cur set u = me;
  insert into public.trips(owner) values (me) returning id into t;
  insert into public.trip_members values (t, friend);
  delete from realtime.messages;
  insert into public.votes values (t, 'paris-1', friend);
  delete from public.votes;
  assert (select count(*) from realtime.messages where topic = 'trip:' || t and event = 'changed' and private and payload->>'by' = me::text) = 2, 'insert and delete both ping';
  update public.trips set owner = me where id = t;
  assert (select count(*) from realtime.messages where topic = 'trip:' || t) = 3, 'trip updates ping';
  -- 6. Only members may read the channel (policy check, evaluated by hand).
  perform set_config('rt.topic', 'trip:' || t, true);
  select (select qual from pg_policies where policyname = 'Trip members hear their trip') is not null into ok; assert ok;
  update auth.cur set u = friend;   assert private.is_trip_member(substr(realtime.topic(), 6)::uuid, auth.uid()), 'friend may listen';
  update auth.cur set u = stranger; assert not private.is_trip_member(substr(realtime.topic(), 6)::uuid, auth.uid()), 'stranger may not';
  raise notice 'ALL DATABASE CHECKS PASSED';
end $$;
