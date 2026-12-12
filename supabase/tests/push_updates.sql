-- Run on a scratch Postgres: push_stubs.sql, push_updates_stubs.sql, the push migration, the push_site_updates migration, then this file.
-- A What's new post alerts every device-owner once; only admins can post; edits and deleted/expired posts never alert.
\set ON_ERROR_STOP 1
do $$ declare adm uuid := gen_random_uuid(); a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); nodev uuid := gen_random_uuid();
  j jsonb; ok bool; id1 bigint; id2 bigint;
begin
  insert into private.server_keys values ('places', extensions.digest('db-key', 'sha256'));
  insert into private.admins values (adm);
  insert into public.profiles values (adm, 'Boss'), (a, 'Ann'), (b, 'Bo'), (nodev, 'Nodevice');
  insert into public.push_subscriptions(user_id, endpoint, p256dh, auth) values
    (a, 'https://fcm.googleapis.com/fcm/send/a1', repeat('B', 87), repeat('a', 22)),
    (a, 'https://fcm.googleapis.com/fcm/send/a2', repeat('B', 87), repeat('a', 22)),
    (b, 'https://web.push.apple.com/b1', repeat('C', 87), repeat('b', 22));
  perform private.push_seed();

  -- Writes are admin-only, on the server.
  set local role authenticated;
  update auth.cur set u = a;
  begin perform public.admin_add_update('major', 'Nope', 'Not allowed'); ok := false; exception when insufficient_privilege then ok := true; end; assert ok, 'non-admin cannot post';
  begin insert into public.site_updates(level, title, body) values ('major', 'x', 'y'); ok := false; exception when insufficient_privilege then ok := true; end; assert ok, 'no direct insert';
  update auth.cur set u = adm;
  id1 := public.admin_add_update('major', 'Flights are here', 'Add your flights');
  reset role;

  -- One alert per person with a device (not per device row, not for people without one); devices are grouped on that alert.
  j := public.push_claim('db-key', false);
  assert jsonb_array_length(j) = 2, 'two people with devices, got ' || j::text;
  assert j @> '[{"msg":{"kind":"update","title":"Flights are here"}}]', j::text;
  assert exists (select 1 from jsonb_array_elements(j) e where jsonb_array_length(e->'subs') = 2), 'both of Ann''s devices on her alert';
  assert jsonb_array_length(public.push_claim('db-key', false)) = 0, 'sent once';
  assert jsonb_array_length(public.push_claim('db-key', true)) = 0, 'the daily run does not resend it';

  -- Editing a post never sends it again.
  set local role authenticated; update auth.cur set u = adm; perform public.admin_edit_update(id1, 'Flights, fixed'); reset role;
  assert jsonb_array_length(public.push_claim('db-key', false)) = 0, 'an edit does not alert again';

  -- A new post alerts again; an expired one does not.
  set local role authenticated; update auth.cur set u = adm; id2 := public.admin_add_update('minor', 'Small fix', 'Tidied up'); reset role;
  update public.site_updates set expires_at = now() - interval '1 minute' where id = id2;
  assert jsonb_array_length(public.push_claim('db-key', false)) = 0, 'an expired post does not alert';

  -- Only the server can claim.
  begin perform public.push_claim('wrong', false); ok := false; exception when insufficient_privilege then ok := true; end; assert ok, 'wrong key refused';
  raise notice 'push updates: all passed';
end $$;
