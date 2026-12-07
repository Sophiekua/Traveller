-- Run on a scratch Postgres: admin_stubs.sql, the admin migration, the plus migration, then this file.
\set ON_ERROR_STOP 1
do $$ declare a uuid; b uuid; boss uuid; j jsonb; pe timestamptz := now() + interval '20 days';
begin
  insert into private.server_keys values ('places', extensions.digest('right-db-key', 'sha256'));
  insert into auth.users(email, email_confirmed_at) values ('a@x.com', now()) returning id into a;
  insert into auth.users(email, email_confirmed_at) values ('b@x.com', now()) returning id into b;
  insert into auth.users(email, email_confirmed_at) values ('boss@x.com', now()) returning id into boss;
  insert into public.profiles values (a, 'aaa', 'A'), (b, 'bbb', 'B'), (boss, 'boss', 'Boss');
  insert into private.admins(email) values ('boss@x.com');

  -- 1. Only the server (webhook) can record a payment.
  update auth.cur set u = a;
  begin perform public.stripe_sync('guess', a, 'cus_a', 'sub_a', 'active', pe, false); raise exception 'synced without key'; exception when insufficient_privilege then null; end;
  assert not (public.my_plan()->>'paid')::bool, 'nobody pays yet';
  perform public.stripe_sync('right-db-key', a, 'cus_a', 'sub_a', 'active', pe, false);
  assert (public.my_plan()->>'paid')::bool and public.my_plan()->>'status' = 'active', 'a is paid: ' || public.my_plan()::text;
  begin perform public.stripe_sync('right-db-key', a, 'cus_a', 'sub_a', 'bogus', pe, false); raise exception 'bad status'; exception when check_violation then null; end;

  -- 2. Each traveller sees only their own plan and customer.
  update auth.cur set u = b;
  assert not (public.my_plan()->>'paid')::bool, 'b is not paid';
  assert public.my_stripe_customer('right-db-key') is null, 'b has no customer';
  begin perform public.my_stripe_customer('guess'); raise exception 'customer without key'; exception when insufficient_privilege then null; end;
  update auth.cur set u = a;
  assert public.my_stripe_customer('right-db-key') = 'cus_a', 'a gets own customer';

  -- 3. Cancelling at period end keeps access until then; cancelled or unpaid ends it; past_due is a grace period.
  perform public.stripe_sync('right-db-key', a, 'cus_a', 'sub_a', 'active', pe, true);
  j := public.my_plan(); assert (j->>'paid')::bool and (j->>'ends')::bool, 'ending but still paid';
  perform public.stripe_sync('right-db-key', a, 'cus_a', 'sub_a', 'past_due', pe, false); assert (public.my_plan()->>'paid')::bool, 'past due grace';
  perform public.stripe_sync('right-db-key', a, 'cus_a', 'sub_a', 'canceled', pe, false); assert not (public.my_plan()->>'paid')::bool, 'cancelled';
  perform public.stripe_sync('right-db-key', a, 'cus_a', 'sub_a', 'active', now() - interval '5 days', false); assert not (public.my_plan()->>'paid')::bool, 'long expired';

  -- 4. A late event about an old subscription can't undo a newer live one.
  perform public.stripe_sync('right-db-key', a, 'cus_a', 'sub_new', 'active', pe, false);
  perform public.stripe_sync('right-db-key', a, 'cus_a', 'sub_a', 'canceled', pe, false);
  assert (public.my_plan()->>'paid')::bool, 'new sub still counts';

  -- 5. Admins see who pays.
  update auth.cur set u = boss;
  assert (public.admin_overview()->>'plus_members')::int = 1, 'overview counts plus';
  assert (select plus from public.admin_members('aaa')) and not (select plus from public.admin_members('bbb')), 'member list shows plus';

  -- 6. Grants.
  assert not has_table_privilege('authenticated', 'private.subscriptions', 'select'), 'table private';
  assert not has_function_privilege('anon', 'public.my_plan()', 'execute'), 'anon has no plan';
  raise notice 'plus tests passed';
end $$;
