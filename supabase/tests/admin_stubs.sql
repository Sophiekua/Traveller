-- Stand-ins for Supabase's auth and the tables the admin functions count, for a scratch Postgres 16.
-- psql -f supabase/tests/admin_stubs.sql, then migrations/20261207110000_admin.sql, then admin.sql.
create role anon; create role authenticated;
create schema extensions; create extension pgcrypto schema extensions;
create schema auth; create schema private;
create table auth.cur(u uuid); insert into auth.cur values (null);
create function auth.uid() returns uuid language sql as $$ select u from auth.cur $$;
create table auth.users(id uuid primary key default gen_random_uuid(), email text, email_confirmed_at timestamptz, last_sign_in_at timestamptz, created_at timestamptz default now());
create table public.profiles(id uuid primary key references auth.users(id), username text, display_name text, created_at timestamptz default now());
create table public.trips(id uuid primary key default gen_random_uuid(), owner uuid, city_id text, start_date date default current_date, saved bool default false);
create table public.trip_members(trip_id uuid, user_id uuid, primary key (trip_id, user_id));
create table public.friendships(id serial, requester uuid, addressee uuid, status text);
create table public.places(id bigserial primary key);
create table public.place_photos(id bigserial primary key);
create table public.trip_photos(id bigserial primary key);
create table private.server_keys (name text primary key, hash bytea not null);
