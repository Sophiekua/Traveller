-- Run on a scratch Postgres: stubs.sql, notices_stubs.sql, then 20261207170000_notices_once.sql, then this file.
-- A rebuild must not stack up identical alerts: while one is unread, a repeat just moves it to the top.
\set ON_ERROR_STOP 1
do $$ declare owner uuid := gen_random_uuid(); mate uuid := gen_random_uuid(); t uuid; n int; first_id bigint;
begin
  insert into public.trips(owner) values (owner) returning id into t;
  insert into public.trip_members(trip_id, user_id) values (t, mate);
  set local role authenticated;
  update auth.cur set u = owner;
  insert into public.notices(user_id, trip_id, kind) values (mate, t, 'updated');
  update auth.cur set u = mate; select id into first_id from public.notices; update public.notices set created_at = now() - interval '1 hour';
  update auth.cur set u = owner;
  insert into public.notices(user_id, trip_id, kind) values (mate, t, 'updated'), (mate, t, 'updated');
  insert into public.notices(user_id, trip_id, kind) values (mate, t, 'updated');
  insert into public.notices(user_id, trip_id, kind) values (mate, t, 'built');
  update auth.cur set u = mate;
  select count(*) into n from public.notices where kind = 'updated' and read_at is null; assert n = 1, 'repeats should collapse into one unread alert, got ' || n;
  assert (select created_at > now() - interval '1 minute' from public.notices where id = first_id), 'the kept alert should show the latest time';
  select count(*) into n from public.notices where kind = 'built'; assert n = 1, 'a different kind of alert still arrives';
  -- Once read, the next change alerts again.
  update public.notices set read_at = now();
  update auth.cur set u = owner; insert into public.notices(user_id, trip_id, kind) values (mate, t, 'updated');
  update auth.cur set u = mate; select count(*) into n from public.notices where read_at is null; assert n = 1, 'a new change after reading should alert again';
  -- The bump only touches the recipient's own unread alert, never someone else's.
  update auth.cur set u = mate; insert into public.notices(user_id, trip_id, kind) values (owner, t, 'picked');
  update auth.cur set u = owner; select count(*) into n from public.notices; assert n = 1, 'owner gets the one picked alert';
  reset role;
  raise notice 'notices_dedupe: all passed';
end $$;
