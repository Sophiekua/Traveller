-- Run on a scratch Postgres: stubs.sql, then workshops_checked_stubs.sql, 20261211170000_place_workshops.sql, 20261212230000_workshops_checked.sql, then this file.
\set ON_ERROR_STOP 1
do $$ declare r record;
begin
  insert into private.server_keys values ('places', extensions.digest('right', 'sha256')) on conflict do nothing;
  insert into public.places (city_id, name, name_key, kind, lat, lon, url) values
    ('rome', 'Cook School', 'cookschool', 'workshop', 41.9, 12.5, 'https://cook.example/'),
    ('rome', 'Da Enzo', 'daenzo', 'food', 41.9, 12.4, 'https://enzo.example/'),
    ('rome', 'Vespa Tour', 'vespatour', 'activity', 41.9, 12.4, null);
  begin perform public.places_to_check_workshops('wrong', 'rome', array['cookschool']); assert false, 'wrong key accepted';
  exception when insufficient_privilege then null; end;
  assert (select count(*) from public.places_to_check_workshops('right', 'rome', array['cookschool', 'daenzo', 'vespatour'])) = 2, 'food is never checked';
  perform public.place_set_workshops('right', 'rome', 'cookschool', '[{"name":"Pasta class","url":"https://cook.example/pasta"},{"name":"<b>x</b>","url":"https://x.example/a"},{"name":"Gelato","url":"http://cook.example/g"}]');
  assert (select jsonb_array_length(workshops) from public.places where name_key = 'cookschool') = 2, 'bad names dropped';
  assert (select workshops->1 ? 'url' from public.places where name_key = 'cookschool') = false, 'http link dropped';
  assert (select count(*) from public.places_to_check_workshops('right', 'rome', array['cookschool'])) = 0, 'checked places are not repeated';
  perform public.place_set_workshops('right', 'rome', 'cookschool', '[]');
  assert (select jsonb_array_length(workshops) from public.places where name_key = 'cookschool') = 2, 'an empty later check keeps what was saved';
  perform public.place_set_workshops('right', 'rome', 'daenzo', '[{"name":"Wine tasting","url":"https://enzo.example/w"}]');
  assert (select jsonb_array_length(workshops) from public.places where name_key = 'daenzo') = 0, 'eating places never get workshops';
  update public.places set workshops_checked_at = now() - interval '91 days' where name_key = 'cookschool';
  assert (select count(*) from public.places_to_check_workshops('right', 'rome', array['cookschool'])) = 1, 'rechecked after 90 days';
  raise notice 'workshops_checked ok';
end $$;
