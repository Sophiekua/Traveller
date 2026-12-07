-- Run on a scratch Postgres: admin_stubs.sql, the admin migration, a stand-in places table, the price cache migration, then this file.
\set ON_ERROR_STOP 1
do $$ declare a uuid; rows jsonb;
begin
  insert into private.server_keys values ('places', extensions.digest('right-db-key', 'sha256')) on conflict do nothing;
  insert into auth.users(email, email_confirmed_at) values ('gp@x.com', now()) returning id into a;
  insert into public.places (city_id, name, name_key, cost) values ('paris', 'Septime', 'septime', null), ('paris', 'Le Comptoir', 'lecomptoir', '20 EUR');

  begin perform public.google_prices_put('wrong', 'paris', '[]'); assert false, 'wrong key accepted';
  exception when insufficient_privilege then null; end;

  rows := '[{"name_key":"septime","cost":"60–80 EUR"},{"name_key":"lecomptoir","cost":"30–40 EUR"},{"name_key":"nothing","cost":""},{"name_key":"<b>","cost":"x"},{"name_key":"bad","cost":"<script>"}]';
  assert public.google_prices_put('right-db-key', 'paris', rows) = 3, 'three good rows saved';
  assert (select cost from public.places where name_key = 'septime') = '60–80 EUR', 'empty place cost filled';
  assert (select cost from public.places where name_key = 'lecomptoir') = '20 EUR', 'an existing cost is kept';

  update auth.cur set u = null;
  assert (select count(*) from public.google_prices_get('paris', array['septime','nothing'])) = 0, 'signed-out reads nothing';
  update auth.cur set u = a;
  assert (select count(*) from public.google_prices_get('paris', array['septime','nothing','lecomptoir'])) = 3, 'cached rows, empty ones too';
  update private.google_prices set at = now() - interval '200 days' where name_key = 'septime';
  assert (select count(*) from public.google_prices_get('paris', array['septime'])) = 0, 'old prices are looked up again';
  raise notice 'google prices: all passed';
end $$;
