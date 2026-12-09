-- Stand-ins for Supabase's auth and the tables push alerts read, for a scratch Postgres 16.
-- psql -f supabase/tests/push_stubs.sql, then migrations/20261209100000_push_alerts.sql, then push.sql.
create role anon; create role authenticated;
create schema extensions; create extension pgcrypto schema extensions;
create schema auth; create schema private;
create table auth.cur(u uuid); insert into auth.cur values (null);
create function auth.uid() returns uuid language sql as $$ select u from auth.cur $$;
create table public.profiles(id uuid primary key, display_name text);
create table public.trips(id uuid primary key default gen_random_uuid(), owner uuid, city_id text default 'paris', start_date date default current_date + 30);
create table public.trip_members(trip_id uuid, user_id uuid, status text default 'invited', primary key (trip_id, user_id));
create table public.friendships(id serial, requester uuid, addressee uuid, status text default 'pending', created_at timestamptz default now());
create table public.notices(id bigserial primary key, user_id uuid, actor uuid, trip_id uuid, kind text, created_at timestamptz default now(), read_at timestamptz);
create table private.server_keys (name text primary key, hash bytea not null);
create function private.need_server(k text) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if k is null or not exists (select 1 from private.server_keys s where s.name = 'places' and s.hash = extensions.digest(k, 'sha256')) then
    raise exception 'Only the Traveller server can do this' using errcode = '42501';
  end if;
end $$;
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select, update on auth.cur to authenticated; grant usage on schema auth to authenticated;
