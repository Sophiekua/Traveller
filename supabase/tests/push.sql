-- Run on a scratch Postgres: push_stubs.sql, the push migration, then this file.
-- Each device's push address is private to its owner; only the server can claim alerts, and each alert goes out once.
\set ON_ERROR_STOP 1
insert into public.trips(id, owner, city_id) values ('00000000-0000-0000-0000-0000000000aa', '00000000-0000-0000-0000-000000000001', 'lisbon');
do $$ declare me uuid := '00000000-0000-0000-0000-000000000001'; mate uuid := gen_random_uuid(); stranger uuid := gen_random_uuid();
  t uuid := '00000000-0000-0000-0000-0000000000aa'; t2 uuid; n int; j jsonb; ok bool;
begin
  insert into private.server_keys values ('places', extensions.digest('db-key', 'sha256'));
  insert into public.profiles values (me, 'Sam'), (mate, 'Mia'), (stranger, 'Lee');
  insert into public.trip_members(trip_id, user_id, status) values (t, mate, 'joined');

  -- Old alerts from before push existed are never sent.
  insert into public.notices(user_id, actor, trip_id, kind) values (mate, me, t, 'picked');
  perform private.push_seed();

  set local role authenticated;
  update auth.cur set u = mate;
  insert into public.push_subscriptions(endpoint, p256dh, auth) values ('https://fcm.googleapis.com/fcm/send/abc', repeat('B', 87), repeat('a', 22));
  update auth.cur set u = me;
  insert into public.push_subscriptions(endpoint, p256dh, auth) values ('https://web.push.apple.com/QmE', repeat('C', 87), repeat('b', 22));
  select count(*) into n from public.push_subscriptions; assert n = 1, 'a traveller sees only their own devices, saw ' || n;
  begin insert into public.push_subscriptions(user_id, endpoint, p256dh, auth) values (mate, 'https://fcm.googleapis.com/fcm/send/x', repeat('B', 87), repeat('a', 22)); ok := false;
  exception when others then ok := true; end; assert ok, 'cannot add a device for someone else';
  begin insert into public.push_subscriptions(endpoint, p256dh, auth) values ('https://evil.example.com/hook', repeat('B', 87), repeat('a', 22)); ok := false;
  exception when check_violation then ok := true; end; assert ok, 'only real push services are allowed as endpoints';
  begin insert into public.push_subscriptions(endpoint, p256dh, auth) values ('http://fcm.googleapis.com/fcm/send/abc', repeat('B', 87), repeat('a', 22)); ok := false;
  exception when check_violation then ok := true; end; assert ok, 'https only';
  begin perform public.push_claim('wrong', false); ok := false; exception when insufficient_privilege then ok := true; end;
  assert ok, 'only the server, with its key, can claim alerts';
  begin perform public.push_drop('wrong', array['https://web.push.apple.com/QmE']); ok := false; exception when insufficient_privilege then ok := true; end;
  assert ok, 'only the server can remove devices for others';
  reset role;

  -- New alert, friend request and trip invite.
  insert into public.notices(user_id, actor, trip_id, kind) values (mate, me, t, 'built');
  insert into public.friendships(requester, addressee) values (stranger, me);
  insert into public.trips(owner, city_id) values (stranger, 'rome') returning id into t2;
  insert into public.trip_members(trip_id, user_id) values (t2, me);
  -- A reminder only goes out on the daily run.
  update public.trips set start_date = current_date + 1 where id = t;

  j := public.push_claim('db-key', false);
  assert jsonb_array_length(j) = 3, 'built, friend and invite, got ' || j::text;
  assert j @> '[{"msg":{"kind":"built","who":"Sam","city":"lisbon"}}]', 'built goes to mate: ' || j::text;
  assert (select e->'subs'->0->>'endpoint' from jsonb_array_elements(j) e where e->'msg'->>'kind' = 'built') = 'https://fcm.googleapis.com/fcm/send/abc', 'to mate''s device';
  assert j @> '[{"msg":{"kind":"friend","who":"Lee"}}]' and j @> '[{"msg":{"kind":"invite","who":"Lee","city":"rome"}}]', j::text;
  assert not j::text like '%picked%', 'the old alert stayed quiet';
  assert jsonb_array_length(public.push_claim('db-key', false)) = 0, 'each alert is sent once';

  j := public.push_claim('db-key', true);
  assert jsonb_array_length(j) = 2, 'reminder for owner and the joined member, got ' || j::text;
  assert j @> '[{"msg":{"kind":"remind","city":"lisbon"}}]', j::text;
  assert jsonb_array_length(public.push_claim('db-key', true)) = 0, 'one reminder per trip';

  -- A stranger's alert-free activity reaches nobody; an alert for someone with no device is skipped.
  insert into public.notices(user_id, actor, trip_id, kind) values (stranger, me, t, 'left');
  assert jsonb_array_length(public.push_claim('db-key', false)) = 0, 'no device, nothing to send';

  -- Expired devices are removed by the server.
  perform public.push_drop('db-key', array['https://fcm.googleapis.com/fcm/send/abc']);
  select count(*) into n from public.push_subscriptions; assert n = 1, 'expired device removed';
  raise notice 'push: all passed';
end $$;
