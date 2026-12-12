-- Run on a scratch Postgres: admin_stubs.sql, then the admin migration, then this file.
\set ON_ERROR_STOP 1
do $$ declare boss uuid; pal uuid; fake uuid; j jsonb; n int; h text := 'scrypt$' || repeat('a', 32) || '$' || repeat('b', 128);
begin
  insert into private.server_keys values ('places', extensions.digest('right-db-key', 'sha256'));
  insert into auth.users(email, email_confirmed_at, last_sign_in_at) values ('Boss@Example.com', now(), now()) returning id into boss;
  insert into auth.users(email, email_confirmed_at) values ('pal@example.com', now()) returning id into pal;
  insert into auth.users(email) values ('fake@example.com') returning id into fake;
  insert into public.profiles values (boss, 'boss', 'Boss'), (pal, 'pal', 'Pal'), (fake, 'fake', 'Fake');
  insert into public.trips(owner, city_id) values (boss, 'paris'), (pal, 'paris'), (pal, 'rome');
  insert into private.admins(email) values ('boss@example.com');

  -- 1. Admin rights come from the database, matched on a confirmed email, case-insensitively.
  update auth.cur set u = boss; assert public.is_admin(), 'boss is admin';
  update auth.cur set u = pal; assert not public.is_admin(), 'pal is not admin';
  update auth.cur set u = null; assert not public.is_admin(), 'signed out is not admin';

  -- 2. Non-admins get nothing from any admin function.
  update auth.cur set u = pal;
  begin perform public.admin_overview(); raise exception 'overview leaked'; exception when insufficient_privilege then null; end;
  begin perform * from public.admin_members(''); raise exception 'members leaked'; exception when insufficient_privilege then null; end;
  begin perform * from public.admin_list(); raise exception 'admin list leaked'; exception when insufficient_privilege then null; end;
  begin perform public.admin_add('pal@example.com'); raise exception 'pal made self admin'; exception when insufficient_privilege then null; end;
  begin perform public.admin_set_unlock_hash(h, 'right-db-key'); raise exception 'pal set the key'; exception when insufficient_privilege then null; end;

  -- 3. An unconfirmed email on the list is not enough.
  insert into private.admins(email) values ('fake@example.com');
  update auth.cur set u = fake; assert not public.is_admin(), 'unconfirmed email is not admin';
  delete from private.admins where email = 'fake@example.com';

  -- 4. The overview counts the site.
  update auth.cur set u = boss;
  j := public.admin_overview();
  assert (j->>'members')::int = 3 and (j->>'trips')::int = 3 and (j->>'active_7d')::int = 1, 'overview counts: ' || j::text;
  assert jsonb_array_length(j->'signups') = 14 and (j->'top_cities'->0->>'city') = 'paris' and (j->>'unlock_key_set')::bool = false, 'overview lists: ' || j::text;

  -- 5. Members, with search, email and admin flag.
  assert (select count(*) from public.admin_members('')) = 3, 'all members';
  assert (select email from public.admin_members('PAL')) = 'pal@example.com', 'search by name';
  assert (select admin from public.admin_members('boss')), 'admin flag';
  assert (select trips from public.admin_members('pal')) = 2, 'trip count';
  -- Group trips count once for every joined member, not only the organiser; invited-only does not count.
  declare gt uuid; begin
    insert into public.trips(owner, city_id) values (pal, 'oslo') returning id into gt;
    insert into public.trip_members(trip_id, user_id, status) values (gt, pal, 'joined'), (gt, boss, 'joined'), (gt, fake, 'invited');
    assert (select trips from public.admin_members('pal')) = 3, 'organiser in member list counted once';
    assert (select trips from public.admin_members('boss')) = 2, 'joined member counts group trip';
    assert (select trips from public.admin_members('fake')) = 0, 'invited only does not count';
  end;

  -- 6. Adding and removing admins: tidy emails, no bad ones, never yourself or the last one.
  perform public.admin_add('  Pal@Example.com ');
  assert exists (select 1 from private.admins where email = 'pal@example.com'), 'added, lower case';
  update auth.cur set u = pal; assert public.is_admin(), 'new admin can get in';
  update auth.cur set u = boss;
  begin perform public.admin_add('not an email'); raise exception 'bad email added'; exception when check_violation then null; end;
  begin perform public.admin_remove('boss@example.com'); raise exception 'removed self'; exception when raise_exception then null; end;
  perform public.admin_remove('pal@example.com');
  assert (select count(*) from public.admin_list()) = 1, 'pal removed';

  -- 7. The AI access key: only an admin, through the server, and only a hash is kept.
  begin perform public.admin_set_unlock_hash(h, 'guess'); raise exception 'set without server key'; exception when insufficient_privilege then null; end;
  begin perform public.admin_set_unlock_hash('plain-text-key', 'right-db-key'); raise exception 'plain key stored'; exception when check_violation then null; end;
  perform public.admin_set_unlock_hash(h, 'right-db-key');
  assert (public.admin_overview()->>'unlock_key_set')::bool, 'key now set';
  update auth.cur set u = null;
  assert public.unlock_key_hash('right-db-key') = h, 'server reads the hash';
  begin perform public.unlock_key_hash('guess'); raise exception 'hash leaked'; exception when insufficient_privilege then null; end;

  -- 8. Grants: browsers can't reach the private tables, anon can't call admin functions.
  assert not has_table_privilege('authenticated', 'private.admins', 'select'), 'admins table private';
  assert not has_table_privilege('authenticated', 'private.settings', 'select'), 'settings table private';
  assert not has_function_privilege('anon', 'public.admin_overview()', 'execute'), 'anon cannot call overview';
  assert has_function_privilege('authenticated', 'public.admin_overview()', 'execute'), 'signed in can call (and is checked)';
  raise notice 'admin tests passed';
end $$;
