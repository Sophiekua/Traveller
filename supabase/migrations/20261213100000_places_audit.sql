-- Places audit: fill opening hours and correct locations from Google, one reviewed batch at a time (/api/places-audit).
-- Hours go where the app already reads them (private.place_details, shown on cards); a changed location is saved on the
-- place itself. Every row is copied to private.places_audit_backup before it changes, so any change can be undone.
-- Server-only: the functions need the server key (private.need_server), so nothing here is callable from a browser.
create table if not exists private.places_audit_backup (
  id bigserial primary key,
  at timestamptz not null default now(),
  place_id bigint not null,
  old_lat double precision, old_lon double precision,
  old_hours text, had_details boolean not null default false,
  google_place_id text
);
revoke all on private.places_audit_backup from public, anon, authenticated;

-- Places with no opening hours saved yet, and not looked at before. Names and spots only; nothing private.
create or replace function public.places_audit_next(k text, n int default 5) returns table (id bigint, city_id text, name text, name_key text, lat double precision, lon double precision)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need_server(k);
  return query
    select p.id, p.city_id, p.name, p.name_key, p.lat, p.lon from public.places p
    where not exists (select 1 from private.place_details d where d.city_id = p.city_id and d.name_key = p.name_key and d.hours <> '')
      and not exists (select 1 from private.places_audit_backup b where b.place_id = p.id)
    order by p.id limit greatest(1, least(coalesce(n, 5), 20));
end $$;

-- Save one place's checked result. Hours are re-validated here whatever the server sends. A location is only moved
-- when it is within 2 km of the old one (a larger jump is a different place, so it is left for a person to look at).
create or replace function public.places_audit_apply(k text, p bigint, h text, la double precision, lo double precision, gid text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare r public.places%rowtype; oh text; had boolean; d double precision;
begin
  perform private.need_server(k);
  select * into r from public.places where id = p;
  if not found then return; end if;
  if h is not null and (char_length(h) > 300 or h ~ '[<>]' or h = '') then h := null; end if;
  select x.hours into oh from private.place_details x where x.city_id = r.city_id and x.name_key = r.name_key;
  had := found;
  insert into private.places_audit_backup (place_id, old_lat, old_lon, old_hours, had_details, google_place_id) values (p, r.lat, r.lon, oh, had, left(gid, 200));
  if h is not null then
    insert into private.place_details as x (city_id, name_key, hours, website, phone) values (r.city_id, r.name_key, h, '', '')
      on conflict on constraint place_details_pkey do update set hours = excluded.hours, at = now();
  end if;
  if la between -90 and 90 and lo between -180 and 180 then
    d := 111000 * sqrt(power(la - r.lat, 2) + power(cos(radians(r.lat)) * (lo - r.lon), 2));
    if d between 100 and 2000 then update public.places set lat = la, lon = lo where id = p; end if;
  end if;
end $$;

-- Undo everything the audit saved (newest first), then forget the backup.
create or replace function public.places_audit_undo(k text) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare b private.places_audit_backup%rowtype; r public.places%rowtype; n int := 0;
begin
  perform private.need_server(k);
  for b in select * from private.places_audit_backup order by id desc loop
    select * into r from public.places where id = b.place_id;
    if found then
      update public.places set lat = b.old_lat, lon = b.old_lon where id = b.place_id;
      if b.had_details then update private.place_details set hours = coalesce(b.old_hours, '') where city_id = r.city_id and name_key = r.name_key;
      else delete from private.place_details where city_id = r.city_id and name_key = r.name_key; end if;
      n := n + 1;
    end if;
  end loop;
  delete from private.places_audit_backup;
  return n;
end $$;
revoke execute on function public.places_audit_next(text, int), public.places_audit_apply(text, bigint, text, double precision, double precision, text), public.places_audit_undo(text) from public;
grant execute on function public.places_audit_next(text, int), public.places_audit_apply(text, bigint, text, double precision, double precision, text), public.places_audit_undo(text) to anon, authenticated;
