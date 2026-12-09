-- Stand-ins for Supabase's auth and the tables that earn coins, for a scratch Postgres 16, with a little history to back-fill.
-- psql -f coins_stubs.sql, then migrations/20261209010000_coins_and_shop.sql, then coins.sql.
do $$ begin create role anon; exception when duplicate_object then null; end $$; do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create schema auth; create schema private;
create table auth.cur(u uuid); insert into auth.cur values (null);
create function auth.uid() returns uuid language sql as $$ select u from auth.cur $$;
create table auth.users(id uuid primary key default gen_random_uuid(), email text);
create table public.friendships(id serial, requester uuid, addressee uuid, status text);
create function private.are_friends(a uuid, b uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.friendships f where f.status = 'accepted' and ((f.requester = a and f.addressee = b) or (f.requester = b and f.addressee = a))) $$;
create table public.places(id bigserial primary key, city_id text, name_key text, added_by uuid, source text not null default 'traveller', listed boolean not null default false, created_at timestamptz not null default now());
create table public.place_ratings(place_id bigint, user_id uuid default auth.uid(), rating smallint, paid_gbp smallint, updated_at timestamptz not null default now(), primary key (place_id, user_id));
create table public.place_photos(id bigserial primary key, place_id bigint, user_id uuid default auth.uid(), path text, created_at timestamptz not null default now());
create table public.trip_checkins(trip_id uuid, user_id uuid default auth.uid(), day smallint, created_at timestamptz not null default now(), primary key (trip_id, user_id, day));
grant usage on schema auth to authenticated; grant select, update on auth.cur to authenticated;
grant select, insert, update, delete on public.places, public.place_ratings, public.place_photos, public.trip_checkins, public.friendships to authenticated;
grant usage on all sequences in schema public to authenticated;
-- History from before coins existed: pal added a place last year and rated it.
insert into auth.users(id, email) values ('00000000-0000-0000-0000-00000000000a', 'pal@example.com'), ('00000000-0000-0000-0000-00000000000b', 'eve@example.com');
insert into public.places(city_id, name_key, added_by, source, listed, created_at) values ('rome', 'old', '00000000-0000-0000-0000-00000000000a', 'traveller', true, now() - interval '1 year');
insert into public.place_ratings(place_id, user_id, rating, updated_at) values (1, '00000000-0000-0000-0000-00000000000a', 4, now() - interval '1 year');
