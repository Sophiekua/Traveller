-- Shopping (markets, local shops, shopping streets) becomes its own kind of place.
alter table public.shared_places drop constraint shared_places_kind_check;
alter table public.shared_places add constraint shared_places_kind_check check (kind in ('food','sight','nature','activity','workshop','shopping'));
