-- Day trips (0 nights) and multi-city trips (up to 6 stops of 0-21 nights each).
alter table public.trips drop constraint trips_nights_check;
alter table public.trips add constraint trips_nights_check check (nights between 0 and 126);
alter table public.trips add column stops jsonb not null default '[]'::jsonb;
alter table public.trips add constraint trips_stops_check check (
  jsonb_typeof(stops) = 'array'
  and jsonb_array_length(stops) <= 6
  and not jsonb_path_exists(stops, '$[*] ? (!exists(@.id) || !exists(@.nights) || !(@.id like_regex "^[a-z]{2,20}$") || !(@.nights.type() == "number") || !(@.nights >= 0 && @.nights <= 21))')
);
