-- Live group updates. When a trip, its members, votes, added places, removal requests, stays or attendance change,
-- the database sends a bare 'changed' ping (with who made the change) on the private Realtime channel 'trip:<id>'.
-- Only members of that trip can join the channel, and nobody can send on it from the browser.
-- Tables are not added to the supabase_realtime publication: that would let anyone hear deletes from every trip.
create or replace function private.ping_trip() returns trigger language plpgsql security definer set search_path = '' as $$
declare r jsonb := to_jsonb(coalesce(new, old)); t text := coalesce(r->>'trip_id', r->>'id');
begin
  if t is not null then
    perform realtime.send(jsonb_build_object('by', auth.uid()), 'changed', 'trip:' || t, true);
  end if;
  return null;
end $$;
revoke execute on function private.ping_trip() from public, anon, authenticated;

do $$ declare tbl text; begin
  foreach tbl in array array['trips', 'trip_members', 'votes', 'member_options', 'removal_requests', 'trip_stays', 'attendance'] loop
    execute format('drop trigger if exists ping_trip on public.%I', tbl);
    execute format('create trigger ping_trip after insert or update or delete on public.%I for each row execute function private.ping_trip()', tbl);
  end loop;
end $$;

drop policy if exists "Trip members hear their trip" on realtime.messages;
create policy "Trip members hear their trip" on realtime.messages for select to authenticated
  using (realtime.messages.extension = 'broadcast' and case when realtime.topic() ~ '^trip:[0-9a-f-]{36}$'
    then private.is_trip_member(substr(realtime.topic(), 6)::uuid, (select auth.uid())) else false end);
