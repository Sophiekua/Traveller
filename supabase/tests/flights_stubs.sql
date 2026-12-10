-- Extra stand-in for the flights test (after push_stubs.sql): who counts as being in a trip.
create function private.is_trip_member(t uuid, u uuid) returns boolean language sql stable security definer as $$
  select exists (select 1 from public.trips x where x.id = t and x.owner = u) or exists (select 1 from public.trip_members m where m.trip_id = t and m.user_id = u and m.status = 'joined') $$;
grant usage on schema private to authenticated;
