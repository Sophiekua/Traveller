-- Move policy helpers into a private schema so they are not exposed through the API.
create schema if not exists private;
grant usage on schema private to authenticated;
create or replace function private.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.friendships f
    where f.status = 'accepted' and ((f.requester = a and f.addressee = b) or (f.requester = b and f.addressee = a)));
$$;
create or replace function private.is_trip_member(t uuid, u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trips where id = t and owner = u)
      or exists (select 1 from public.trip_members where trip_id = t and user_id = u);
$$;
revoke execute on function private.are_friends(uuid, uuid), private.is_trip_member(uuid, uuid) from public, anon;
grant execute on function private.are_friends(uuid, uuid), private.is_trip_member(uuid, uuid) to authenticated;
alter policy "own or friends profile" on public.profiles
  using (id = (select auth.uid()) or private.are_friends((select auth.uid()), id));
alter policy "read own, member or friends past trips" on public.trips
  using (owner = (select auth.uid()) or private.is_trip_member(id, (select auth.uid()))
         or (start_date < current_date and private.are_friends((select auth.uid()), owner)));
alter policy "see trip members" on public.trip_members using (private.is_trip_member(trip_id, (select auth.uid())));
alter policy "owner invites friends" on public.trip_members
  with check (exists (select 1 from public.trips t where t.id = trip_id and t.owner = (select auth.uid()))
              and private.are_friends((select auth.uid()), user_id));
alter policy "members see votes" on public.votes using (private.is_trip_member(trip_id, (select auth.uid())));
alter policy "members vote" on public.votes
  with check (user_id = (select auth.uid()) and private.is_trip_member(trip_id, (select auth.uid())));
alter policy "read own or friends shared photos" on storage.objects
  using (bucket_id = 'photos' and ((storage.foldername(name))[1] = (select auth.uid())::text
    or ((storage.foldername(name))[2] in ('public','avatar') and private.are_friends((select auth.uid()), ((storage.foldername(name))[1])::uuid))));
revoke execute on function public.are_friends(uuid, uuid), public.is_trip_member(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.handle_new_user(), public.touch_updated_at() from public, anon, authenticated;
