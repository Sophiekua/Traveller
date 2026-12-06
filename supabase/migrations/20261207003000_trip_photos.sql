-- Group members' photos of itinerary stops. The organiser's photos stay in the trip; everyone else's go here.
-- Private photos are only for their owner; the rest are seen by everyone on the trip.
create table public.trip_photos (
  id bigint generated always as identity primary key,
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  item_id text not null check (item_id ~ '^[A-Za-z0-9_-]{1,80}$'),
  path text not null unique check (path ~ '^[0-9a-f-]{36}/(public|private|everyone)/[A-Za-z0-9._-]{1,80}$'),
  created_at timestamptz not null default now()
);
create index trip_photos_trip on public.trip_photos (trip_id);
create index trip_photos_user on public.trip_photos (user_id);
alter table public.trip_photos enable row level security;
create policy "own photos, or shared photos on trips you are in" on public.trip_photos for select to authenticated
  using (user_id = (select auth.uid()) or (split_part(path, '/', 2) <> 'private' and private.is_trip_member(trip_id, (select auth.uid()))));
create policy "members add photos once the trip has started" on public.trip_photos for insert to authenticated
  with check (user_id = (select auth.uid()) and split_part(path, '/', 1) = (select auth.uid())::text
    and private.is_trip_member(trip_id, (select auth.uid()))
    and exists (select 1 from public.trips x where x.id = trip_id and x.start_date <= current_date + 1)
    and (select count(*) from public.trip_photos p where p.trip_id = trip_photos.trip_id and p.user_id = (select auth.uid())) < 120);
create policy "change own photos" on public.trip_photos for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and split_part(path, '/', 1) = (select auth.uid())::text);
create policy "delete own photos" on public.trip_photos for delete to authenticated using (user_id = (select auth.uid()));

-- Trip members can open each other's shared trip photos.
create or replace function private.can_see_trip_photo(p text, u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select split_part(p, '/', 2) <> 'private' and exists (select 1 from public.trip_photos t where t.path = p and private.is_trip_member(t.trip_id, u));
$$;
revoke execute on function private.can_see_trip_photo(text, uuid) from public, anon;
grant execute on function private.can_see_trip_photo(text, uuid) to authenticated;
create policy "trip members read shared trip photos" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and private.can_see_trip_photo(name, (select auth.uid())));
