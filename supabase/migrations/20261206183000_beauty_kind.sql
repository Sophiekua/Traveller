-- Beauty (spas, salons, massages, hammams) becomes its own kind of place.
alter table public.shared_places drop constraint shared_places_kind_check;
alter table public.shared_places add constraint shared_places_kind_check check (kind in ('food','sight','nature','activity','workshop','shopping','beauty'));
alter table public.member_options drop constraint member_options_kind_check;
alter table public.member_options add constraint member_options_kind_check check (kind in ('food','sight','nature','activity','workshop','shopping','beauty'));
