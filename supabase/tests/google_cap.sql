-- Run on a scratch Postgres: admin_stubs.sql, the admin, plus, claude quota and google cap migrations, then this file.
\set ON_ERROR_STOP 1
do $$ declare a uuid; b uuid; n int; pe timestamptz := now() + interval '20 days';
begin
  insert into private.server_keys values ('places', extensions.digest('right-db-key', 'sha256')) on conflict do nothing;
  insert into auth.users(email, email_confirmed_at) values ('ga@x.com', now()) returning id into a;
  insert into auth.users(email, email_confirmed_at) values ('gb@x.com', now()) returning id into b;
  insert into public.profiles values (a, 'gaa', 'A'), (b, 'gbb', 'B');
  perform public.stripe_sync('right-db-key', a, 'cus_ga', 'sub_ga', 'active', pe, false);

  update auth.cur set u = b; -- free plan
  assert public.use_google('places', 3) = 0, 'free members get no Google calls';
  update auth.cur set u = null;
  assert public.use_google('places', 3) = 0, 'signed-out gets none';

  update auth.cur set u = a;
  assert public.use_google('places', 6) = 6, 'Plus gets what it asks for';
  assert public.use_google('places', 21) = 0 and public.use_google('places', 0) = 0, 'silly sizes get none';
  assert public.use_google('nope', 2) = 0, 'unknown SKU gets none';
  update private.google_uses set n = 898;
  assert public.use_google('places', 6) = 2, 'only up to the monthly cap';
  assert public.use_google('places', 1) = 0, 'none once the cap is used';
  update private.google_uses set month = month - interval '1 month';
  assert public.use_google('places', 4) = 4, 'a new month starts again';
  raise notice 'google cap: all passed';
end $$;
