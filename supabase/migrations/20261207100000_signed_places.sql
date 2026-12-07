-- Only the server can add suggestions to the shared places database.
-- Before: any signed-in traveller could call save_places with made-up places and links, which then showed up for everyone.
-- Now /api/save-places checks each place was signed by /api/places, then calls save_signed_places with a key derived
-- from the server's PLACES_KEY. Only that key's SHA-256 is kept here, in the private schema the API can't reach.
-- Set it once (and again after changing PLACES_KEY), where <db key> is dbKey(PLACES_KEY) from site/api/sign.js:
--   insert into private.server_keys values ('places', extensions.digest('<db key>', 'sha256'))
--   on conflict (name) do update set hash = excluded.hash;
create table if not exists private.server_keys (name text primary key, hash bytea not null);
revoke all on private.server_keys from public, anon, authenticated;

create or replace function public.save_signed_places(rows jsonb, k text)
returns int language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); room int; n int;
begin
  if me is null then raise exception 'Sign in to save places'; end if;
  if k is null or not exists (select 1 from private.server_keys s where s.name = 'places' and s.hash = extensions.digest(k, 'sha256')) then
    raise exception 'Places can only be saved through the Traveller server' using errcode = '42501';
  end if;
  if jsonb_typeof(rows) <> 'array' then return 0; end if;
  room := 150 - (select count(*) from public.places where added_by = me and source = 'api' and created_at > now() - interval '1 day');
  if room <= 0 then return 0; end if;
  with r as (
    select * from private.place_rows(rows) limit room
  ), up as (
    insert into public.places as p (city_id, name, name_key, kind, lat, lon, added_by, url, cost, note, area, listed, source)
      select city_id, name, name_key, kind, lat, lon, me, url, cost, note, area, true, 'api' from r
    on conflict (city_id, name_key) do update set listed = true,
      url = coalesce(p.url, excluded.url), cost = coalesce(p.cost, excluded.cost), note = coalesce(p.note, excluded.note), area = coalesce(p.area, excluded.area)
      where not p.listed
    returning 1
  ) select count(*) into n from up;
  return n;
end $$;

revoke execute on function public.save_signed_places(jsonb, text) from public, anon;
grant execute on function public.save_signed_places(jsonb, text) to authenticated;

drop function if exists public.save_places(jsonb);
