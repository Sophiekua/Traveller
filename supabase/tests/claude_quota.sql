-- Run on a scratch Postgres: admin_stubs.sql, the admin, plus, claude quota and refund_claude migrations, then this file.
\set ON_ERROR_STOP 1
do $$ declare a uuid; b uuid; j jsonb; pe timestamptz := now() + interval '20 days';
begin
  insert into private.server_keys values ('places', extensions.digest('right-db-key', 'sha256'));
  insert into auth.users(email, email_confirmed_at) values ('a@x.com', now()) returning id into a;
  insert into auth.users(email, email_confirmed_at) values ('b@x.com', now()) returning id into b;
  insert into public.profiles values (a, 'aaa', 'A'), (b, 'bbb', 'B');
  perform public.stripe_sync('right-db-key', a, 'cus_a', 'sub_a', 'active', pe, false);

  -- 1. Free travellers can't use Claude, and that doesn't count.
  update auth.cur set u = b;
  j := public.use_claude(); assert not (j->>'ok')::bool and j->>'reason' = 'plus_only', 'free: ' || j::text;
  assert (select count(*) from private.claude_uses) = 0, 'nothing counted for free';

  -- 2. Plus members get 30 a month, then a clear "used up" answer.
  update auth.cur set u = a;
  j := public.use_claude(); assert (j->>'ok')::bool and (j->>'left')::int = 29, 'first: ' || j::text;
  for i in 2..30 loop j := public.use_claude(); end loop;
  assert (j->>'ok')::bool and (j->>'left')::int = 0, 'thirtieth: ' || j::text;
  j := public.use_claude(); assert not (j->>'ok')::bool and j->>'reason' = 'month_cap', 'over cap: ' || j::text;
  assert (select count(*) from private.claude_uses where user_id = a) = 30, 'refused one not counted';

  -- 3. Last month's requests don't count, and old rows are tidied up.
  update private.claude_uses set at = date_trunc('month', now()) - interval '1 day';
  insert into private.claude_uses(user_id, at) values (a, now() - interval '100 days');
  j := public.use_claude(); assert (j->>'ok')::bool and (j->>'left')::int = 29, 'new month: ' || j::text;
  assert not exists (select 1 from private.claude_uses where at < now() - interval '62 days'), 'old rows pruned';
  j := public.my_plan(); assert (j->>'claude_left')::int = 29, 'plan shows what is left: ' || j::text;

  -- 4. A request that brought nothing is given back, but only by the server, only the member's own, and only a recent one.
  begin perform public.refund_claude('wrong-key'); assert false, 'wrong key refused'; exception when insufficient_privilege then null; end;
  j := public.refund_claude('right-db-key'); assert (j->>'ok')::bool and (j->>'left')::int = 30, 'refunded: ' || j::text;
  j := public.refund_claude('right-db-key'); assert not (j->>'ok')::bool and (j->>'left')::int = 30, 'nothing left to refund: ' || j::text;
  j := public.use_claude(); update private.claude_uses set at = now() - interval '20 minutes' where user_id = a and at > now() - interval '1 minute';
  j := public.refund_claude('right-db-key'); assert not (j->>'ok')::bool, 'old requests are not refunded';
  update auth.cur set u = b;
  j := public.refund_claude('right-db-key'); assert not (j->>'ok')::bool, 'free member has nothing to refund';
  assert (select count(*) from private.claude_uses where user_id = a and at >= date_trunc('month', now())) = 1, 'only own rows touched';
  update auth.cur set u = a;

  -- 5. Grants: only signed-in travellers, counting only themselves.
  assert not has_table_privilege('authenticated', 'private.claude_uses', 'select'), 'table private';
  assert not has_function_privilege('anon', 'public.use_claude()', 'execute'), 'anon cannot use';
  assert not has_function_privilege('anon', 'public.refund_claude(text)', 'execute'), 'anon cannot refund';
  raise notice 'claude quota tests passed';
end $$;
