-- Run on a scratch Postgres: admin_stubs.sql, the admin and one-places-table stand-ins (see the header of google_prices.sql), this migration, then this file.
\set ON_ERROR_STOP 1
do $$ declare n int;
begin
  insert into private.server_keys values ('places', extensions.digest('right-db-key', 'sha256')) on conflict do nothing;
  begin perform public.server_save_places('wrong', '[]'); assert false, 'wrong key accepted';
  exception when insufficient_privilege then null; end;
  insert into public.places (city_id, name, name_key, kind, lat, lon, cost, listed, source) values ('rome', 'Colosseum', 'colosseum', 'sight', 41.89, 12.49, '18 EUR', false, 'list');
  n := public.server_save_places('right-db-key', '[{"city_id":"rome","name":"Colosseum","name_key":"colosseum","kind":"sight","lat":41.89,"lon":12.49,"cost":"99 EUR"},
    {"city_id":"rome","name":"Da Enzo","name_key":"daenzo","kind":"food","lat":41.89,"lon":12.47,"url":"https://foursquare.com/v/a2"},
    {"city_id":"rome","name":"Bad","name_key":"BAD!","kind":"food","lat":41.89,"lon":12.47}]');
  assert n = 2, 'two rows: ' || n;
  assert (select cost from public.places where name_key = 'colosseum') = '18 EUR', 'existing price kept';
  assert (select listed from public.places where name_key = 'colosseum'), 'now listed';
  assert (select added_by is null and source = 'api' and listed from public.places where name_key = 'daenzo'), 'new place saved by the server';

  begin perform public.place_details_put('wrong', 'rome', 'colosseum', '{}'); assert false, 'wrong key accepted';
  exception when insufficient_privilege then null; end;
  perform public.place_details_put('right-db-key', 'rome', 'colosseum', '{"hours":"Mo-Su 09:00-19:00","website":"https://colosseo.it/","phone":"+39 06 3996 7700"}');
  perform public.place_details_put('right-db-key', 'rome', 'daenzo', '{"hours":"<b>","website":"javascript:alert(1)","phone":"call"}');
  assert (select website from public.place_details_get('rome', 'colosseum')) = 'https://colosseo.it/', 'saved and read back';
  assert (select hours || website || phone from public.place_details_get('rome', 'daenzo')) = '', 'bad values dropped';
  update private.place_details set at = now() - interval '100 days';
  assert (select count(*) from public.place_details_get('rome', 'colosseum')) = 0, 'old details are looked up again';
  raise notice 'grow places: all passed';
end $$;
