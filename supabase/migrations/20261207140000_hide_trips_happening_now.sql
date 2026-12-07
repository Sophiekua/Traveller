-- Privacy fix: a trip happening now is only for the people on it.
-- Friends could read a friend's trip as soon as it had started (start_date < current_date), so a trip in progress
-- showed up as "happening now" for people who were not in the group. Friends now see a trip only once it has ended
-- (the day after its last day, matching the app's own "past"), and the same for check-ins, which say where the group is.
create or replace function private.trip_ended(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trips where id = t and start_date + nights < current_date);
$$;
revoke execute on function private.trip_ended(uuid) from public, anon;
grant execute on function private.trip_ended(uuid) to authenticated;

drop policy if exists "read own, member or friends past trips" on public.trips;
create policy "read own, member or friends past trips" on public.trips for select to authenticated
  using (owner = (select auth.uid()) or private.is_trip_member(id, (select auth.uid()))
         or (start_date + nights < current_date and private.are_friends((select auth.uid()), owner)));

drop policy if exists "own, friends or trip members read check-ins" on public.trip_checkins;
create policy "own, friends or trip members read check-ins" on public.trip_checkins for select to authenticated
  using (user_id = (select auth.uid()) or private.is_trip_member(trip_id, (select auth.uid()))
         or (private.are_friends((select auth.uid()), user_id) and private.trip_ended(trip_id)));
