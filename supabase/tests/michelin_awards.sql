-- Run on a scratch Postgres: the places table (one_places_table.sql + grow_places stand-ins), this migration, then this file.
\set ON_ERROR_STOP 1
do $$ begin
  insert into public.places (city_id, name, name_key, kind, lat, lon, award, award_year, award_sources)
    values ('rome', 'Trattoria A', 'trattoriaa', 'food', 41.9, 12.5, 'bib', 2026, array['https://guide.michelin.com/a', 'https://eater.com/b']);
  insert into public.places (city_id, name, name_key, kind, lat, lon, award, award_sources)
    values ('rome', 'B', 'b', 'food', 41.9, 12.5, 'bib', array['https://guide.michelin.com/a']);
  assert (select not award_verified from public.places where name_key = 'b'), 'one source is not verified';
  assert (select award_verified from public.places where name_key = 'trattoriaa'), 'two sites are verified';
  begin insert into public.places (city_id, name, name_key, kind, lat, lon, award, award_sources)
    values ('rome', 'C', 'c', 'food', 41.9, 12.5, 'michelin-2', '{}'); assert false, 'award with no source accepted';
  exception when check_violation then null; end;
  begin insert into public.places (city_id, name, name_key, kind, lat, lon, award, award_sources)
    values ('rome', 'D', 'd', 'sight', 41.9, 12.5, 'bib', array['https://guide.michelin.com/a', 'https://eater.com/b']); assert false, 'award on a non-food place accepted';
  exception when check_violation then null; end;
  begin insert into public.places (city_id, name, name_key, kind, lat, lon, award, award_sources)
    values ('rome', 'E', 'e', 'food', 41.9, 12.5, 'michelin-9', array['https://guide.michelin.com/a', 'https://eater.com/b']); assert false, 'bad award accepted';
  exception when check_violation then null; end;
  begin insert into public.places (city_id, name, name_key, kind, lat, lon, award, award_sources)
    values ('rome', 'F', 'f', 'food', 41.9, 12.5, 'bib', array['http://a.com/x', 'javascript:alert(1)']); assert false, 'non-https source accepted';
  exception when check_violation then null; end;
  insert into public.places (city_id, name, name_key, kind, lat, lon) values ('rome', 'G', 'g', 'food', 41.9, 12.5);
  raise notice 'michelin awards: all passed';
end $$;
