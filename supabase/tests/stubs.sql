-- Stand-ins for Supabase's auth, realtime and the tables these tests touch, for a scratch Postgres 16.
-- psql -f supabase/tests/stubs.sql, then each migration under test, then the test file.
create role anon; create role authenticated;
create schema extensions; create extension pgcrypto schema extensions;
create schema auth; create schema private; create schema realtime;
create table auth.cur(u uuid); insert into auth.cur values (null);
create function auth.uid() returns uuid language sql as $$ select u from auth.cur $$;
create table realtime.messages(id serial, topic text, extension text, payload jsonb, event text, private bool);
create function realtime.topic() returns text language sql as $$ select current_setting('rt.topic', true) $$;
create function realtime.send(payload jsonb, event text, topic text, private boolean) returns void language sql as $$ insert into realtime.messages(topic, extension, payload, event, private) values (topic, 'broadcast', payload, event, private) $$;
alter table realtime.messages enable row level security;
create table public.trips(id uuid primary key default gen_random_uuid(), owner uuid);
create table public.trip_members(trip_id uuid, user_id uuid, primary key (trip_id, user_id));
create table public.votes(trip_id uuid, option_id text, user_id uuid, primary key (trip_id, option_id, user_id));
create table public.member_options(trip_id uuid, id text, primary key(trip_id,id));
create table public.removal_requests(trip_id uuid, item_id text);
create table public.trip_stays(trip_id uuid, user_id uuid);
create table public.attendance(trip_id uuid, item_id text, user_id uuid);
create function private.is_trip_member(t uuid, u uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trips where id = t and owner = u) or exists (select 1 from public.trip_members where trip_id = t and user_id = u); $$;
create table public.places(id bigserial primary key, city_id text, name text, name_key text, kind text, lat float8, lon float8, added_by uuid, url text, cost text, note text, area text, listed bool default false, source text, created_at timestamptz default now(), unique(city_id, name_key));
create function public.save_places(rows jsonb) returns int language sql as $$ select 0 $$;
create or replace function private.place_rows(rows jsonb)
returns table (city_id text, name text, name_key text, kind text, lat float8, lon float8, url text, cost text, note text, area text)
language sql immutable set search_path = '' as $$
  select distinct on (r.city_id, r.name_key) r.city_id, left(btrim(r.name), 80), r.name_key,
         case when r.kind in ('food','sight','nature','activity','workshop','shopping','beauty') then r.kind else 'activity' end, r.lat, r.lon,
         case when r.url ~ '^https://[^\s<>"'']+$' and char_length(r.url) <= 298 then r.url end, nullif(left(r.cost, 30), ''), nullif(left(r.note, 120), ''), nullif(left(r.area, 60), '')
  from (select * from jsonb_to_recordset(case when jsonb_typeof(rows) = 'array' then rows else '[]'::jsonb end)
          as x(city_id text, name text, name_key text, kind text, lat float8, lon float8, url text, cost text, note text, area text) limit 60) r
  where r.city_id ~ '^[a-z]{2,20}$' and r.name_key ~ '^[a-z0-9]{1,80}$' and char_length(btrim(coalesce(r.name, ''))) between 1 and 80
    and r.lat between -90 and 90 and r.lon between -180 and 180;
$$;
