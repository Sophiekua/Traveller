-- 1. Every place the map APIs return joins the shared places database straight away (listed for suggestions), so each
--    city needs Foursquare and OpenStreetMap less over time. Only the Traveller server can call this (server key);
--    details already saved are never overwritten. Up to 60 rows a call.
create or replace function public.server_save_places(k text, rows jsonb) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare n int;
begin
  perform private.need_server(k);
  with r as (select * from private.place_rows(rows)), up as (
    insert into public.places as p (city_id, name, name_key, kind, lat, lon, added_by, url, cost, note, area, listed, source)
      select r.city_id, r.name, r.name_key, r.kind, r.lat, r.lon, null, r.url, r.cost, r.note, r.area, true, 'api' from r
    on conflict (city_id, name_key) do update set listed = true,
      url = coalesce(p.url, excluded.url), cost = coalesce(p.cost, excluded.cost), note = coalesce(p.note, excluded.note), area = coalesce(p.area, excluded.area)
    returning 1
  ) select count(*) into n from up;
  return n;
end $$;
revoke execute on function public.server_save_places(text, jsonb) from public;
grant execute on function public.server_save_places(text, jsonb) to anon, authenticated;

-- 2. Opening hours, website and phone (from Geoapify / OpenStreetMap), saved the first time a place is looked up and read
--    back for 90 days. Empty values mean "nothing found", so that place isn't asked again either.
create table if not exists private.place_details (
  city_id text not null check (city_id ~ '^[a-z]{2,20}$'),
  name_key text not null check (name_key ~ '^[a-z0-9]{1,80}$'),
  hours text not null default '' check (char_length(hours) <= 120 and hours !~ '[<>]'),
  website text not null default '' check (website = '' or (website ~ '^https://[^\s<>"'']{4,}$' and char_length(website) <= 308)),
  phone text not null default '' check (phone = '' or phone ~ '^[+0-9 ()-]{5,25}$'),
  at timestamptz not null default now(),
  primary key (city_id, name_key)
);
revoke all on private.place_details from public, anon, authenticated;

create or replace function public.place_details_get(c text, k text) returns table (hours text, website text, phone text)
language sql stable security definer set search_path = '' as $$
  select d.hours, d.website, d.phone from private.place_details d
  where d.city_id = c and d.name_key = k and d.at > now() - interval '90 days';
$$;
revoke execute on function public.place_details_get(text, text) from public;
grant execute on function public.place_details_get(text, text) to anon, authenticated;

create or replace function public.place_details_put(k text, c text, key text, d jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare h text := coalesce(d->>'hours', ''); w text := coalesce(d->>'website', ''); ph text := coalesce(d->>'phone', '');
begin
  perform private.need_server(k);
  if c !~ '^[a-z]{2,20}$' or key !~ '^[a-z0-9]{1,80}$' or jsonb_typeof(d) <> 'object' then return; end if;
  if char_length(h) > 120 or h ~ '[<>]' then h := ''; end if;
  if w <> '' and (w !~ '^https://[^\s<>"'']{4,}$' or char_length(w) > 308) then w := ''; end if;
  if ph <> '' and ph !~ '^[+0-9 ()-]{5,25}$' then ph := ''; end if;
  insert into private.place_details as x (city_id, name_key, hours, website, phone) values (c, key, h, w, ph)
    on conflict on constraint place_details_pkey do update set hours = excluded.hours, website = excluded.website, phone = excluded.phone, at = now();
end $$;
revoke execute on function public.place_details_put(text, text, text, jsonb) from public;
grant execute on function public.place_details_put(text, text, text, jsonb) to anon, authenticated;
