-- Alerts only once: while someone still has an unread alert from the same person, about the same trip and the same
-- kind of change, a repeat moves that alert to the top with the new time instead of adding another row.
-- (Rebuilding an itinerary for each changed pick used to stack up one alert per rebuild.)
create or replace function private.notice_once() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- The insert policy has already checked that the actor may notify this person about this trip.
  update public.notices set created_at = now()
    where user_id = new.user_id and actor = new.actor and trip_id = new.trip_id and kind = new.kind and read_at is null;
  if found then return null; end if;
  return new;
end $$;
revoke all on function private.notice_once() from public, anon, authenticated;

-- Tidy up: keep only the newest unread alert of each person, trip and kind.
delete from public.notices n using public.notices m
  where n.read_at is null and m.read_at is null and n.user_id = m.user_id and n.actor = m.actor and n.trip_id = m.trip_id and n.kind = m.kind
    and (n.created_at, n.id) < (m.created_at, m.id);

drop trigger if exists notices_once on public.notices;
create trigger notices_once before insert on public.notices for each row execute function private.notice_once();

-- Helps the lookup above and "Clear all".
create index if not exists notices_unread on public.notices (user_id, trip_id, actor, kind) where read_at is null;
