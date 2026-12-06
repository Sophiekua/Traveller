-- Each person in a group trip says where they're staying in each city. Only people in the trip can see it.
create table public.trip_stays (
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  stop_id text not null check (stop_id ~ '^[a-z]{2,20}$'),
  text text not null check (char_length(text) between 1 and 120),
  lat double precision check (lat between -90 and 90),
  lon double precision check (lon between -180 and 180),
  label text check (char_length(label) <= 120),
  updated_at timestamptz not null default now(),
  primary key (trip_id, user_id, stop_id),
  check ((lat is null) = (lon is null))
);
create index trip_stays_user on public.trip_stays (user_id);
alter table public.trip_stays enable row level security;
create policy "members see stays" on public.trip_stays for select to authenticated
  using (private.is_trip_member(trip_id, (select auth.uid())));
create policy "members add own stay" on public.trip_stays for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_trip_member(trip_id, (select auth.uid())));
create policy "members change own stay" on public.trip_stays for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and private.is_trip_member(trip_id, (select auth.uid())));
create policy "members clear own stay" on public.trip_stays for delete to authenticated
  using (user_id = (select auth.uid()));

-- Any member can move stops around (between days or within a day), but not add or remove any.
-- 'ids' is the new order as a list of days, each a list of item ids. The server rebuilds the days from the saved items,
-- so a member can't change what a stop is, only where it sits.
create or replace function public.member_move_days(t uuid, ids jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare old jsonb; result jsonb;
begin
  if not private.is_trip_member(t, auth.uid()) or (
     not exists (select 1 from public.trips x where x.id = t and x.owner = auth.uid())
     and not exists (select 1 from public.trip_members m where m.trip_id = t and m.user_id = auth.uid() and m.status = 'joined')) then
    raise exception 'Only people in this trip can move stops';
  end if;
  select days into old from public.trips where id = t for update;
  if old is null or jsonb_typeof(old) <> 'array' then raise exception 'This trip has no itinerary yet'; end if;
  if ids is null or jsonb_typeof(ids) <> 'array' or jsonb_array_length(ids) <> jsonb_array_length(old)
     or exists (select 1 from jsonb_array_elements(ids) d where jsonb_typeof(d) <> 'array') then
    raise exception 'The itinerary has changed. Reload to see the latest.';
  end if;
  if (select coalesce(jsonb_agg(v order by v), '[]'::jsonb) from (select e->>'id' v from jsonb_array_elements(old) d, jsonb_array_elements(d) e) a)
     is distinct from
     (select coalesce(jsonb_agg(v order by v), '[]'::jsonb) from (select x #>> '{}' v from jsonb_array_elements(ids) d, jsonb_array_elements(d) x) b) then
    raise exception 'Stops can only be moved. Ask the organiser to add or remove one.';
  end if;
  select coalesce(jsonb_agg(coalesce((
      select jsonb_agg((select e from jsonb_array_elements(old) od, jsonb_array_elements(od) e where e->>'id' = i.v #>> '{}' limit 1) order by i.n)
      from jsonb_array_elements(q.day) with ordinality i(v, n)), '[]'::jsonb) order by q.dn), '[]'::jsonb)
    into result from jsonb_array_elements(ids) with ordinality q(day, dn);
  update public.trips set days = result, updated_at = now() where id = t;
  return result;
end $$;
revoke execute on function public.member_move_days(uuid, jsonb) from public, anon;
grant execute on function public.member_move_days(uuid, jsonb) to authenticated;
